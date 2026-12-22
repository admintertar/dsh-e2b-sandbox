/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
import { randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { CommandExitError, type Sandbox, type SnapshotInfo } from 'e2b'
import type { ResolvedConfig } from './config.js'
import { PanelState, type PanelSandbox } from './panel.js'
import type { PanelAction, PanelResult } from './panel-wire.js'
import { PLUGIN_ID } from './plugin-id.js'
import { resolveDeployment } from './runtime/deployment.js'
import { isMissingSandbox, timestamp, view, type SandboxView } from './runtime/metadata.js'
import { SandboxSelections } from './runtime/selection-store.js'
import { SandboxLifecycle, type AuthorizedSelection } from './runtime/lifecycle.js'
import { SandboxProvisioning, type SandboxListFilter } from './runtime/provisioning.js'
import { SandboxNetworkPolicy, type NetworkPolicyDiff } from './runtime/network-policy.js'
import { serviceFailure } from './runtime/service-errors.js'
import { resolvePresetEnvironment } from './runtime/environment.js'
import { BackgroundTaskManager } from './tasks/manager.js'
import { findSnapshotById, readSnapshots, saveSnapshot } from './runtime/snapshots.js'
import { createSnapshotCopies as runSnapshotCopies } from './runtime/snapshot-copies.js'

export type { SandboxView } from './runtime/metadata.js'

/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
export class SandboxRuntime extends Service {
  readonly panel = new PanelState()
  private taskAuthorization = 0
  readonly tasks = new BackgroundTaskManager(async (id, signal) => {
    const authorization = this.taskAuthorization
    const selected = await this.resolveSelection(id, signal)
    const { selectionId, endAt, state } = selected.info
    if (!selectionId || state !== 'running') throw new Error('Select a running sandbox to manage background tasks')
    return {
      sandbox: selected.sandbox, connection: selected.connection, selectionId, endAt, redact: selected.redact,
      isCurrent: () => !this.disposed && authorization === this.taskAuthorization && this.selections.get(id) === selected.selection
        && selected.selection.info.state === 'running' && selected.selection.sandbox === selected.sandbox
        && !this.selections.isLifecycleActive(selected.connection, selected.sandbox.sandboxId),
    }
  })
  private readonly selections = new SandboxSelections(this.panel, (...args) => this.getInfo(...args), id => this.tasks.releaseSession(id))
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  private readonly lifecycle = new SandboxLifecycle(this.selections, {
    resolve: (id, signal) => this.resolveSelection(id, signal),
    info: (id, signal, connection, allowDuringLifecycle) => this.getInfo(id, signal, connection, allowDuringLifecycle),
    select: (...args) => this.select(...args),
  })
  private readonly provisioning = new SandboxProvisioning({
    deployment: signal => this.deployment(signal),
    resolveEnvironment: (settings, signal) => resolvePresetEnvironment(this.ctx.credentials, settings.environment, signal),
    select: (...args) => this.select(...args),
    assertActive: signal => this.assertActive(signal),
    warnCleanup: sandboxId => this.ctx.logger.warn(`${PLUGIN_ID}: check cleanup of %s after incomplete creation`, sandboxId),
  })
  private readonly networkPolicy = new SandboxNetworkPolicy((agent, signal) => this.selection(agent, signal))
  private readonly snapshotCopies = new Map<string, Map<string, string>>()
  private disposed = false

  constructor(ctx: Context, private readonly config: () => ResolvedConfig) {
    super(ctx, 'e2bSandbox')
    ctx.on('session/disposed', session => {
      const id = String(session.id)
      this.selections.forget(id)
      this.snapshotCopies.delete(id)
      this.disposedSessions.add(session)
    })
    ctx.on('credentials/reference-updated', () => {
      this.taskAuthorization++
      this.tasks.releaseAll()
      void this.revalidate()
    })
    ctx.on('settings/document-updated', ns => {
      if (String(ns) === PLUGIN_ID) {
        this.taskAuthorization++
        this.tasks.releaseAll()
        void this.revalidate()
      }
    })
  }

  private async revalidate(): Promise<void> {
    if (!this.selections.size) return
    const previous = this.selections.snapshot()
    let connection: string | undefined
    try { connection = (await this.deployment(new AbortController().signal)).connection }
    catch { /* Missing credentials and invalid settings both invalidate the handle. */ }
    for (const [id, selected] of previous) {
      if (selected === this.selections.get(id) && selected.connection !== connection) this.selections.forget(id)
    }
  }

  private assertActive(signal: AbortSignal): void {
    signal.throwIfAborted()
    if (this.disposed) throw new Error(`${PLUGIN_ID}: plugin runtime has been disposed`)
  }

  private deployment(signal: AbortSignal) {
    return resolveDeployment(this.ctx, this.config, signal, () => this.assertActive(signal))
  }

  /** Commit the new selection only after the service confirms its public metadata. */
  private async select(
    agent: Agent | undefined, sandbox: Sandbox, connection: string, signal: AbortSignal,
    previousInfo?: Map<string, PanelSandbox>, sessionId?: string, allowed: () => boolean = () => true,
  ) {
    this.assertActive(signal)
    const raw = await sandbox.getInfo({ signal })
    const result = view(raw)
    const metadata = { ...result, startedAt: timestamp(raw.startedAt) }
    this.assertActive(signal)
    const id = sessionId ?? (agent && String(agent.session.id))
    if (!id) throw new Error(`${PLUGIN_ID}: missing session while selecting a sandbox`)
    if (agent && this.disposedSessions.has(agent.session)) {
      throw new Error(`${PLUGIN_ID}: session was disposed while connecting to the sandbox`)
    }
    if (result.sandboxId !== sandbox.sandboxId) throw new Error(`${PLUGIN_ID}: unexpected sandbox ID`)
    if (result.state !== 'running' && result.state !== 'paused') {
      throw new Error(PLUGIN_ID + ': sandbox is unavailable')
    }
    const active = await this.deployment(signal)
    if (active.connection !== connection || !allowed() || (agent && this.disposedSessions.has(agent.session))) {
      throw new Error(PLUGIN_ID + ': connection changed or session was disposed')
    }
    if (previousInfo) {
      this.selections.refresh(connection, result.sandboxId, metadata, previousInfo)
      return result
    }
    const { provider = 'custom', domain } = active.settings
    const info: PanelSandbox = {
      ...metadata, provider, selectionId: randomUUID(),
      ...(provider === 'aliyun' ? { region: domain.split('.')[0] } : {}),
    }
    this.selections.select(id, { sandbox, connection, info })
    this.selections.refresh(connection, result.sandboxId, metadata)
    return result
  }

  async create(agent: Agent, template: string | undefined, signal: AbortSignal): Promise<SandboxView> {
    return this.provisioning.create(agent, template, signal)
  }

  createForSession(sessionId: string, signal: AbortSignal, allowed?: () => boolean): Promise<SandboxView> {
    return this.provisioning.create(undefined, undefined, signal, sessionId, allowed)
  }

  /** Return one bounded page of running and paused sandboxes. */
  async list(signal: AbortSignal): Promise<SandboxView[]> {
    return (await this.provisioning.list(signal)).items
  }

  listPage(signal: AbortSignal, filter: SandboxListFilter) {
    return this.provisioning.list(signal, filter)
  }

  prepareNetworkUpdate(agent: Agent, allowOut: string, denyOut: string, signal: AbortSignal): Promise<NetworkPolicyDiff> {
    return this.networkPolicy.prepare(agent, { allowOut, denyOut }, signal)
  }

  applyNetworkUpdate(agent: Agent, confirmationId: string, confirmed: boolean, signal: AbortSignal): Promise<boolean> {
    return this.networkPolicy.apply(agent, confirmationId, confirmed, signal)
  }

  async connect(agent: Agent, sandboxId: string, signal: AbortSignal): Promise<SandboxView> {
    return this.connectForSession(String(agent.session.id), sandboxId, signal, agent)
  }
  async connectForSession(sessionId: string, sandboxId: string, signal: AbortSignal, agent?: Agent,
    allowed: () => boolean = () => true, expectedConnection?: string): Promise<SandboxView> {
    const initial = await this.deployment(signal)
    const { connection } = initial
    if (expectedConnection && connection !== expectedConnection) throw new Error(PLUGIN_ID + ": connection changed")
    const release = this.lifecycle.acquire(connection, sandboxId)
    if (!release) throw new Error(`${PLUGIN_ID}: another lifecycle operation is in progress; retry later`)
    let redact = initial.redact
    try {
      const active = await this.deployment(signal)
      redact = active.redact
      if (active.connection !== connection || (agent && this.disposedSessions.has(agent.session))) {
        throw new Error(`${PLUGIN_ID}: connection changed or session was disposed`)
      }
      const before = this.selections.snapshot()
      const sandbox = await active.client.Sandbox.connect(sandboxId, { signal })
      const result = await this.select(agent, sandbox, connection, signal, undefined, sessionId, allowed)
      this.selections.replaceHandles(connection, sandboxId, before, sandbox)
      return result
    } catch (error) {
      throw serviceFailure(error, redact, 'connecting to a sandbox')
    } finally {
      release()
    }
  }
  /** A selection cannot migrate between endpoints, even if both services use the same sandbox ID. */
  private async selection(agent: Agent, signal: AbortSignal) {
    return this.resolveSelection(String(agent.session.id), signal)
  }

  private async resolveSelection(id: string, signal: AbortSignal) {
    const selected = this.selections.get(id)
    if (!selected) throw new Error(`${PLUGIN_ID}: no sandbox is selected; create or connect one first`)
    const active = await this.deployment(signal).catch(error => {
      // A credential can disappear before DSH emits its change notification.
      if (!signal.aborted && this.selections.get(id) === selected) this.selections.forget(id)
      throw error
    })
    if (this.selections.get(id) !== selected || active.connection !== selected.connection) {
      if (this.selections.get(id) === selected) this.selections.forget(id)
      throw new Error(`${PLUGIN_ID}: connection changed; create or connect a sandbox again`)
    }
    return { ...selected, selection: selected, client: active.client, redact: active.redact }
  }
  async selected(agent: Agent, signal: AbortSignal): Promise<Sandbox> {
    return (await this.selection(agent, signal)).sandbox
  }

  private async snapshotSelection<T>(
    sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal,
    action: (selected: AuthorizedSelection) => Promise<T>,
  ): Promise<T> {
    const before = this.selections.get(sessionId)
    if (!before || before.info.sandboxId !== sandboxId || before.info.selectionId !== selectionId) {
      throw new Error(`${PLUGIN_ID}: sandbox selection changed; retry`)
    }
    const release = this.lifecycle.acquire(before.connection, sandboxId)
    if (!release) throw new Error(`${PLUGIN_ID}: another lifecycle operation is in progress; retry later`)
    try {
      const selected = await this.resolveSelection(sessionId, signal)
      if (selected.selection !== before) throw new Error(`${PLUGIN_ID}: sandbox selection changed; retry`)
      try {
        return await action(selected)
      } catch (error) { throw selected.redact(error) }
    } finally { release() }
  }
  async listSnapshots(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<SnapshotInfo[]> {
    return this.snapshotSelection(sessionId, sandboxId, selectionId, signal, async selected => {
      return readSnapshots(selected.sandbox.listSnapshots({ limit: 100 }), signal)
    })
  }
  async createSnapshot(
    sessionId: string, sandboxId: string, selectionId: string, name: string, signal: AbortSignal,
    allowed: () => boolean = () => true,
  ): Promise<SnapshotInfo> {
    return this.snapshotSelection(sessionId, sandboxId, selectionId, signal, async selected => {
      const info = await this.getInfo(sandboxId, signal, selected.connection, true)
      if (info.state !== 'running') throw new Error(PLUGIN_ID + ': snapshots require a running sandbox')
      const current = () => !this.disposed && this.selections.get(sessionId) === selected.selection && allowed()
      const snapshot = await saveSnapshot(selected.sandbox, name, signal, current)
      this.assertActive(signal)
      // A subsequent metadata refresh failure cannot undo a confirmed snapshot.
      await this.getInfo(sandboxId, signal, selected.connection, true).catch(() => undefined)
      this.assertActive(signal)
      return snapshot
    })
  }
  async deleteSnapshot(
    sessionId: string, sandboxId: string, selectionId: string, snapshotId: string, name: string, signal: AbortSignal,
    allowed: () => boolean = () => true,
  ): Promise<boolean> {
    return this.snapshotSelection(sessionId, sandboxId, selectionId, signal, async selected => {
      // The Aliyun endpoint can return an empty page when snapshotId is sent as
      // the name filter. Page the source sandbox and match the exact ID locally.
      const item = await findSnapshotById(selected.sandbox, snapshotId, signal)
      if (!item) return false
      if (!(item.names.length ? item.names.includes(name) : name === snapshotId)) throw new Error('Snapshot name changed')
      if (this.selections.get(sessionId) !== selected.selection || !allowed()) throw new Error('Sandbox selection changed')
      return selected.client.Sandbox.deleteSnapshot(snapshotId, { requestTimeoutMs: 300_000, signal })
    })
  }
  async createSnapshotCopies(sessionId: string, snapshotId: string, signal: AbortSignal): Promise<Array<{
    sandboxId?: string
    error?: string
  }>> {
    const { client, connection, redact } = await this.deployment(signal)
    const results = await runSnapshotCopies(
      async () => {
        const sandbox = await client.Sandbox.create(snapshotId, { requestTimeoutMs: 300_000, signal })
        signal.throwIfAborted()
        return sandbox
      },
      redact,
    )
    const copies = this.snapshotCopies.get(sessionId) ?? new Map<string, string>()
    for (const result of results) if (result.sandboxId) copies.set(result.sandboxId, connection)
    this.snapshotCopies.set(sessionId, copies)
    return results
  }

  async selectSnapshotCopy(sessionId: string, sandboxId: string, signal: AbortSignal, allowed: () => boolean): Promise<SandboxView> {
    const connection = this.snapshotCopies.get(sessionId)?.get(sandboxId)
    const active = await this.deployment(signal)
    if (!connection || active.connection !== connection) throw new Error(PLUGIN_ID + ': sandbox copy is not available to this session')
    const result = await this.connectForSession(sessionId, sandboxId, signal, undefined, allowed, connection)
    this.snapshotCopies.get(sessionId)?.delete(sandboxId)
    return result
  }

  private async afterRequest<T>(
    id: string, selected: AuthorizedSelection, signal: AbortSignal,
    request: () => Promise<T>,
  ): Promise<T> {
    const waking = selected.info.state === 'paused' || (selected.info.state === 'unknown' && selected.info.lastState === 'paused')
    try {
      return await request()
    } finally {
      if (waking) await this.lifecycle.checkWake(id, selected, signal)
    }
  }

  /** Recheck the public state after requests that can wake a paused selection. */
  async withSelected<T>(agent: Agent, signal: AbortSignal, request: (sandbox: Sandbox) => Promise<T>): Promise<T> {
    const selected = await this.selection(agent, signal)
    return this.afterRequest(String(agent.session.id), selected, signal, () => request(selected.sandbox))
  }

  async getInfo(
    sandboxId: string, signal: AbortSignal, expectedConnection?: string, allowDuringLifecycle = false,
  ): Promise<SandboxView> {
    const previous = this.selections.infoSnapshot()
    const { client, connection, redact } = await this.deployment(signal)
    if (expectedConnection && expectedConnection !== connection) {
      this.selections.refresh(expectedConnection, sandboxId, null, previous)
      throw new Error(PLUGIN_ID + ': deployment changed during expiry check')
    }
    const lifecycleAtRequest = this.selections.isLifecycleActive(connection, sandboxId)
    try {
      const raw = await client.Sandbox.getInfo(sandboxId, { signal })
      const result = view(raw)
      this.assertActive(signal)
      if (result.sandboxId !== sandboxId) throw new Error(PLUGIN_ID + ': unexpected sandbox ID')
      if (result.state === 'expired' || result.state === 'deleted') {
        if (allowDuringLifecycle || (!lifecycleAtRequest && !this.selections.isLifecycleActive(connection, sandboxId))) {
          this.selections.refresh(connection, sandboxId, null, previous)
        }
        return result
      }
      if (result.state !== 'running' && result.state !== 'paused') throw new Error(PLUGIN_ID + ': unrecognized sandbox state')
      if (allowDuringLifecycle || (!lifecycleAtRequest && !this.selections.isLifecycleActive(connection, sandboxId))) {
        this.selections.refresh(connection, sandboxId, { ...result, startedAt: timestamp(raw.startedAt) }, previous)
      }
      return result
    } catch (error) {
      if (isMissingSandbox(error)
        && (allowDuringLifecycle || (!lifecycleAtRequest && !this.selections.isLifecycleActive(connection, sandboxId)))) {
        this.selections.refresh(connection, sandboxId, null, previous)
      }
      throw redact(error)
    }
  }

  pause(agent: Agent, signal: AbortSignal): Promise<boolean> {
    return this.lifecycle.pause(agent, signal)
  }

  resume(agent: Agent, signal: AbortSignal): Promise<SandboxView> {
    return this.lifecycle.resume(agent, signal)
  }

  renew(agent: Agent, timeoutMs: number, signal: AbortSignal): Promise<SandboxView> {
    return this.lifecycle.renew(agent, timeoutMs, signal)
  }

  destroy(agent: Agent, signal: AbortSignal): Promise<boolean> {
    return this.lifecycle.destroy(agent, signal)
  }

  /** Keep existing direct callers compatible with the original no-duration actions. */
  manage(
    sessionId: string, sandboxId: string, selectionId: string, action: PanelAction,
    timeoutOrSignal: number | AbortSignal, signalOrAllowed: AbortSignal | (() => boolean), maybeAllowed?: () => boolean,
  ): Promise<PanelResult> {
    const timeoutMs = typeof timeoutOrSignal === 'number' ? timeoutOrSignal : 0
    const signal = typeof timeoutOrSignal === 'number' ? signalOrAllowed as AbortSignal : timeoutOrSignal
    const allowed = typeof timeoutOrSignal === 'number' ? maybeAllowed! : signalOrAllowed as () => boolean
    return this.lifecycle.manage(sessionId, sandboxId, selectionId, action, timeoutMs, signal, allowed)
  }

  /** The SDK throws on non-zero process exits. Preserve exit status and both output streams. */
  async run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal) {
    const selected = await this.selection(agent, signal)
    const { sandbox, redact } = selected
    return this.afterRequest(String(agent.session.id), selected, signal, async () => {
      try {
        return await sandbox.commands.run(command, { cwd, signal, timeoutMs: 115_000 })
      } catch (error) {
        if (error instanceof CommandExitError) return error
        throw redact(error)
      }
    })
  }

  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): void {
    this.disposed = true
    this.snapshotCopies.clear()
    this.networkPolicy.clear()
    this.tasks.dispose()
    this.selections.dispose()
    this.lifecycle.dispose()
    this.panel.dispose()
  }
}
