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
import { createSnapshotCopies as runSnapshotCopies } from './runtime/snapshot-copies.js'

export type { SandboxView } from './runtime/metadata.js'

/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
export class SandboxRuntime extends Service {
  readonly panel = new PanelState()
  private readonly selections = new SandboxSelections(this.panel, (...args) => this.getInfo(...args))
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  private readonly lifecycle = new SandboxLifecycle(this.selections, {
    resolve: (id, signal) => this.resolveSelection(id, signal),
    info: (id, signal, connection, allowDuringLifecycle) => this.getInfo(id, signal, connection, allowDuringLifecycle),
    select: (...args) => this.select(...args),
  })
  private readonly snapshotCopies = new Map<string, Map<string, string>>()
  private disposed = false

  constructor(ctx: Context, private readonly config: () => ResolvedConfig) {
    super(ctx, 'e2bSandbox')
    ctx.on('session/disposed', session => {
      const id = String(session.id)
      this.selections.forget(id)
      this.disposedSessions.add(session)
    })
    ctx.on('credentials/reference-updated', () => { void this.revalidate() })
    ctx.on('settings/document-updated', ns => {
      if (String(ns) === PLUGIN_ID) void this.revalidate()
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
    previousInfo?: Map<string, PanelSandbox>, sessionId?: string,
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
    if (active.connection !== connection || (agent && this.disposedSessions.has(agent.session))) {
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

  /** Clean up a partially initialized sandbox using an independent timeout after cancellation. */
  async create(agent: Agent, template: string | undefined, signal: AbortSignal): Promise<SandboxView> {
    const { client, settings, connection, redact } = await this.deployment(signal)
    let sandbox: Sandbox
    try {
      const lifecycle = settings.timeoutAction === 'pause'
        ? { onTimeout: { action: 'pause' as const, keepMemory: true }, autoResume: settings.autoResume ?? false }
        : undefined
      sandbox = await client.Sandbox.create(template ?? settings.template, {
        timeoutMs: settings.timeoutMs, ...(lifecycle ? { lifecycle } : {}), signal,
      })
    } catch (error) {
      throw redact(error)
    }
    try {
      return await this.select(agent, sandbox, connection, signal)
    } catch (error) {
      try {
        await sandbox.kill({ requestTimeoutMs: 10_000 })
      } catch {
        this.ctx.logger.warn(`${PLUGIN_ID}: check cleanup of %s after incomplete creation`, sandbox.sandboxId)
      }
      throw redact(error)
    }
  }

  /** Return one bounded page of running and paused sandboxes. */
  async list(signal: AbortSignal): Promise<SandboxView[]> {
    const { client, redact } = await this.deployment(signal)
    try {
      const paginator = client.Sandbox.list({ limit: 50, requestTimeoutMs: 25_000 })
      const items = paginator.hasNext ? await paginator.nextItems({ signal }) : []
      this.assertActive(signal)
      return items.map(view)
    } catch (error) {
      throw redact(error)
    }
  }

  async connect(agent: Agent, sandboxId: string, signal: AbortSignal): Promise<SandboxView> {
    const initial = await this.deployment(signal)
    const { connection } = initial
    const release = this.lifecycle.acquire(connection, sandboxId)
    if (!release) throw new Error(`${PLUGIN_ID}: another lifecycle operation is in progress; retry later`)
    let redact = initial.redact
    try {
      const active = await this.deployment(signal)
      redact = active.redact
      if (active.connection !== connection || this.disposedSessions.has(agent.session)) {
        throw new Error(`${PLUGIN_ID}: connection changed or session was disposed`)
      }
      const before = this.selections.snapshot()
      const sandbox = await active.client.Sandbox.connect(sandboxId, { signal })
      const result = await this.select(agent, sandbox, connection, signal)
      this.selections.replaceHandles(connection, sandboxId, before, sandbox)
      return result
    } catch (error) {
      throw redact(error)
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
      return await action(selected)
    } finally { release() }
  }

  async listSnapshots(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<SnapshotInfo[]> {
    return this.snapshotSelection(sessionId, sandboxId, selectionId, signal, async selected => {
      const pages = selected.sandbox.listSnapshots({ limit: 100 })
      const snapshots: SnapshotInfo[] = []
      while (pages.hasNext) snapshots.push(...await pages.nextItems({ signal }))
      this.assertActive(signal)
      return snapshots
    })
  }

  async createSnapshot(
    sessionId: string, sandboxId: string, selectionId: string, name: string, signal: AbortSignal,
  ): Promise<SnapshotInfo> {
    return this.snapshotSelection(sessionId, sandboxId, selectionId, signal, async selected => {
      const info = await this.getInfo(sandboxId, signal, selected.connection, true)
      if (info.state !== 'running') throw new Error(`${PLUGIN_ID}: snapshots require a running sandbox`)
      const existing = selected.sandbox.listSnapshots({ name, limit: 100 })
      while (existing.hasNext) {
        const page = await existing.nextItems({ signal })
        if (page.some(item => item.names.includes(name) || item.snapshotId === name)) {
          throw new Error(`${PLUGIN_ID}: snapshot name already exists`)
        }
      }
      try {
        const snapshot = await selected.sandbox.createSnapshot({ name, requestTimeoutMs: 300_000, signal })
        signal.throwIfAborted()
        const after = await this.getInfo(sandboxId, signal, selected.connection, true)
        if (after.state === 'running' || after.state === 'paused') {
          this.selections.refresh(selected.connection, sandboxId, { ...after, startedAt: selected.info.startedAt })
        }
        return snapshot
      } catch (error) {
        if (error instanceof Error && /timeout|timed out/iu.test(error.message)) {
          try {
            const verification = selected.sandbox.listSnapshots({ name, limit: 100 })
            while (verification.hasNext) {
              const page = await verification.nextItems({ signal })
              const found = page.find(item => item.names.includes(name) || item.snapshotId === name)
              if (found) return found
            }
          } catch { /* Preserve an explicit uncertain result when the service cannot verify the timed-out request. */ }
          throw new Error(`${PLUGIN_ID}: snapshot result unknown after timeout; refresh snapshots before retrying`)
        }
        throw selected.redact(error)
      }
    })
  }

  async deleteSnapshot(snapshotId: string, signal: AbortSignal): Promise<boolean> {
    const { client, redact } = await this.deployment(signal)
    try {
      return await client.Sandbox.deleteSnapshot(snapshotId, { requestTimeoutMs: 300_000, signal })
    } catch (error) { throw redact(error) }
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

  async selectSnapshotCopy(sessionId: string, sandboxId: string, signal: AbortSignal): Promise<SandboxView> {
    const connection = this.snapshotCopies.get(sessionId)?.get(sandboxId)
    const active = await this.deployment(signal)
    if (!connection || active.connection !== connection) throw new Error(`${PLUGIN_ID}: sandbox copy is not available to this session`)
    const release = this.lifecycle.acquire(connection, sandboxId)
    if (!release) throw new Error(`${PLUGIN_ID}: another lifecycle operation is in progress; retry later`)
    try {
      const before = this.selections.snapshot()
      const sandbox = await active.client.Sandbox.connect(sandboxId, { signal })
      const result = await this.select(undefined, sandbox, connection, signal, undefined, sessionId)
      this.selections.replaceHandles(connection, sandboxId, before, sandbox)
      this.snapshotCopies.get(sessionId)?.delete(sandboxId)
      return result
    } catch (error) { throw active.redact(error) }
    finally { release() }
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
    this.selections.dispose()
    this.lifecycle.dispose()
    this.panel.dispose()
  }
}
