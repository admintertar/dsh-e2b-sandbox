/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
import { randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { CommandExitError, type Sandbox } from 'e2b'
import type { ResolvedConfig } from './config.js'
import { PanelState, type PanelSandbox } from './panel.js'
import type { PanelAction, PanelResult } from './panel-wire.js'
import { PLUGIN_ID } from './plugin-id.js'
import { resolveDeployment } from './runtime/deployment.js'
import { isMissingSandbox, timestamp, view, type SandboxView } from './runtime/metadata.js'
import { SandboxSelections } from './runtime/selection-store.js'
import { SandboxLifecycle, type AuthorizedSelection } from './runtime/lifecycle.js'

export type { SandboxView } from './runtime/metadata.js'

/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
export class SandboxRuntime extends Service {
  readonly panel = new PanelState()
  private readonly selections = new SandboxSelections(this.panel, (...args) => this.getInfo(...args))
  /** Monotonic request tickets preserve start order even when deployment is delayed. */
  private readonly selectionTickets = new Map<string, number>()
  /** Reject late connect/create responses after a newer effective request for the same session starts. */
  private readonly selectionGenerations = new Map<string, number>()
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  private readonly lifecycle = new SandboxLifecycle(this.selections, {
    resolve: (id, signal) => this.resolveSelection(id, signal),
    info: (id, signal, connection, allowDuringLifecycle) => this.getInfo(id, signal, connection, allowDuringLifecycle),
    select: (...args) => this.select(...args),
  })
  private disposed = false

  constructor(ctx: Context, private readonly config: () => ResolvedConfig) {
    super(ctx, 'e2bSandbox')
    ctx.on('session/disposed', session => {
      const id = String(session.id)
      this.selections.forget(id)
      this.selectionTickets.delete(id)
      this.selectionGenerations.delete(id)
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

  private beginSelection(id: string): number {
    const ticket = (this.selectionTickets.get(id) ?? 0) + 1
    this.selectionTickets.set(id, ticket)
    return ticket
  }

  /** Make a request eligible to supersede older requests after its resource is available. */
  private activateSelection(id: string, ticket: number): void {
    const current = this.selectionGenerations.get(id) ?? 0
    if (ticket > current) this.selectionGenerations.set(id, ticket)
  }

  private assertCurrentSelection(id: string, generation: number): void {
    if (this.selectionGenerations.get(id) !== generation) {
      throw new Error(`${PLUGIN_ID}: sandbox selection superseded by a newer request`)
    }
  }

  /** Commit the new selection only after the service confirms its public metadata. */
  private async select(
    agent: Agent | undefined, sandbox: Sandbox, connection: string, signal: AbortSignal,
    previousInfo?: Map<string, PanelSandbox>, sessionId?: string, generation?: number,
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
    if (generation !== undefined) this.assertCurrentSelection(id, generation)
    if (result.sandboxId !== sandbox.sandboxId) throw new Error(`${PLUGIN_ID}: unexpected sandbox ID`)
    if (result.state !== 'running' && result.state !== 'paused') {
      throw new Error(PLUGIN_ID + ': sandbox is unavailable')
    }
    const active = await this.deployment(signal)
    if (active.connection !== connection || (agent && this.disposedSessions.has(agent.session))) {
      throw new Error(PLUGIN_ID + ': connection changed or session was disposed')
    }
    if (previousInfo) {
      if (generation !== undefined) this.assertCurrentSelection(id, generation)
      this.selections.refresh(connection, result.sandboxId, metadata, previousInfo)
      return result
    }
    if (generation !== undefined) this.assertCurrentSelection(id, generation)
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
    const id = String(agent.session.id)
    const generation = this.beginSelection(id)
    this.activateSelection(id, generation)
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
    const creation = this.selections.trackCreation(connection, sandbox.sandboxId)
    try {
      return await this.select(agent, sandbox, connection, signal, undefined, id, generation)
    } catch (error) {
      const release = await this.lifecycle.acquireWhenAvailable(connection, sandbox.sandboxId)
      try {
        if (!this.selections.isSelected(connection, sandbox.sandboxId) && !this.selections.wasAdopted(creation)) {
          await sandbox.kill({ requestTimeoutMs: 10_000 })
        }
      } catch {
        this.ctx.logger.warn(`${PLUGIN_ID}: check cleanup of %s after incomplete creation`, sandbox.sandboxId)
      } finally {
        release()
      }
      throw redact(error)
    } finally {
      this.selections.finishCreation(creation)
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
    const id = String(agent.session.id)
    const generation = this.beginSelection(id)
    const initial = await this.deployment(signal)
    const { connection } = initial
    const release = this.lifecycle.acquire(connection, sandboxId)
    if (!release) throw new Error(`${PLUGIN_ID}: another lifecycle operation is in progress; retry later`)
    this.activateSelection(id, generation)
    let redact = initial.redact
    try {
      const active = await this.deployment(signal)
      redact = active.redact
      if (active.connection !== connection || this.disposedSessions.has(agent.session)) {
        throw new Error(`${PLUGIN_ID}: connection changed or session was disposed`)
      }
      const before = this.selections.snapshot()
      const sandbox = await active.client.Sandbox.connect(sandboxId, { signal })
      const result = await this.select(agent, sandbox, connection, signal, undefined, id, generation)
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
    this.selectionTickets.clear()
    this.selectionGenerations.clear()
    this.selections.dispose()
    this.lifecycle.dispose()
    this.panel.dispose()
  }
}
