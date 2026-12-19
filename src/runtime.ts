/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
import { randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Sandbox } from 'e2b'
import type { ResolvedConfig } from './config.js'
import { PanelState, type PanelSandbox } from './panel.js'
import type { PanelAction, PanelResult } from './panel-wire.js'
import { PLUGIN_ID } from './plugin-id.js'
import { CommandOutputStore } from './commands/output-store.js'
import type { CommandTarget, CommandSnapshot } from './commands/types.js'
import { CommandManager } from './runtime/commands.js'
import { resolveDeployment } from './runtime/deployment.js'
import { isMissingSandbox, timestamp, view, type SandboxView } from './runtime/metadata.js'
import { SandboxSelections, type SessionSandbox } from './runtime/selection-store.js'

export type { SandboxView } from './runtime/metadata.js'

/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
export class SandboxRuntime extends Service {
  readonly panel = new PanelState()
  readonly commandOutput = new CommandOutputStore()
  private readonly commands = new CommandManager(this.commandOutput)
  private readonly selections = new SandboxSelections(this.panel, (...args) => this.getInfo(...args))
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  /** Serialize panel lifecycle actions per remote sandbox. */
  private readonly management = new Set<string>()
  private disposed = false

  constructor(ctx: Context, private readonly config: () => ResolvedConfig) {
    super(ctx, 'e2bSandbox')
    this.panel.setCommandSnapshotProvider((id, selectionId) => this.commandOutput.summaries(id, selectionId))
    this.commandOutput.onChange(id => this.panel.refresh(id))
    ctx.on('session/disposed', session => {
      const id = String(session.id)
      this.selections.forget(id)
      this.stopSessionCommands(id)
      this.commandOutput.clearSession(id)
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
      if (selected === this.selections.get(id) && selected.connection !== connection) {
        this.selections.forget(id)
        this.stopSessionCommands(id)
        this.commandOutput.clearSession(id)
      }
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
    agent: Agent, sandbox: Sandbox, connection: string, signal: AbortSignal, previous?: Sandbox,
  ) {
    this.assertActive(signal)
    // A resume can finish after another session has already changed the shared resource.
    const beforeResume = previous && new Map(Array.from(this.selections.snapshot(), ([id, selected]) => [id, selected.info]))
    const raw = await sandbox.getInfo({ signal })
    const result = view(raw)
    const metadata = { ...result, startedAt: timestamp(raw.startedAt) }
    this.assertActive(signal)
    const id = String(agent.session.id)
    if (this.disposedSessions.has(agent.session)) {
      throw new Error(`${PLUGIN_ID}: session was disposed while connecting to the sandbox`)
    }
    if (result.sandboxId !== sandbox.sandboxId) throw new Error(`${PLUGIN_ID}: unexpected sandbox ID`)
    if (result.state !== 'running' && result.state !== 'paused') {
      throw new Error(PLUGIN_ID + ': sandbox is unavailable')
    }
    const active = await this.deployment(signal)
    if (active.connection !== connection || this.disposedSessions.has(agent.session)) {
      throw new Error(PLUGIN_ID + ': connection changed or session was disposed')
    }
    if (beforeResume) {
      const current = this.selections.get(id)
      if (current && current.sandbox === previous && current.info === beforeResume.get(id)) {
        this.selections.replaceHandle(id, current, sandbox)
      }
      this.selections.refresh(connection, result.sandboxId, metadata, beforeResume)
      return result
    }
    const { provider = 'custom', domain } = active.settings
    const info: PanelSandbox = {
      ...metadata, provider, selectionId: randomUUID(),
      ...(provider === 'aliyun' ? { region: domain.split('.')[0] } : {}),
    }
    this.stopSessionCommands(id)
    this.commandOutput.clearSession(id)
    this.selections.select(id, { sandbox, connection, info })
    this.selections.refresh(connection, result.sandboxId, metadata)
    return result
  }

  /** Clean up a partially initialized sandbox using an independent timeout after cancellation. */
  async create(agent: Agent, template: string | undefined, signal: AbortSignal): Promise<SandboxView> {
    const { client, settings, connection, redact } = await this.deployment(signal)
    let sandbox: Sandbox
    try {
      sandbox = await client.Sandbox.create(template ?? settings.template, { timeoutMs: settings.timeoutMs, signal })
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
    const { client, connection, redact } = await this.deployment(signal)
    try {
      const sandbox = await client.Sandbox.connect(sandboxId, { signal })
      return await this.select(agent, sandbox, connection, signal)
    } catch (error) {
      throw redact(error)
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
      if (!signal.aborted && this.selections.get(id) === selected) {
        this.selections.forget(id)
        this.stopSessionCommands(id)
        this.commandOutput.clearSession(id)
      }
      throw error
    })
    if (this.selections.get(id) !== selected || active.connection !== selected.connection) {
      if (this.selections.get(id) === selected) {
        this.selections.forget(id)
        this.stopSessionCommands(id)
        this.commandOutput.clearSession(id)
      }
      throw new Error(`${PLUGIN_ID}: connection changed; create or connect a sandbox again`)
    }
    return { ...selected, client: active.client, redact: active.redact }
  }

  async selected(agent: Agent, signal: AbortSignal): Promise<Sandbox> {
    return (await this.selection(agent, signal)).sandbox
  }

  async getInfo(sandboxId: string, signal: AbortSignal, expectedConnection?: string): Promise<SandboxView> {
    const previous = new Map(Array.from(this.selections.snapshot(), ([id, selected]) => [id, selected.info]))
    const { client, connection, redact } = await this.deployment(signal)
    if (expectedConnection && expectedConnection !== connection) {
      this.selections.refresh(expectedConnection, sandboxId, null, previous)
      throw new Error(PLUGIN_ID + ': deployment changed during expiry check')
    }
    try {
      const raw = await client.Sandbox.getInfo(sandboxId, { signal })
      const result = view(raw)
      this.assertActive(signal)
      if (result.sandboxId !== sandboxId) throw new Error(PLUGIN_ID + ': unexpected sandbox ID')
      if (result.state === 'expired' || result.state === 'deleted') {
        this.selections.refresh(connection, sandboxId, null, previous)
        return result
      }
      if (result.state !== 'running' && result.state !== 'paused') throw new Error(PLUGIN_ID + ': unrecognized sandbox state')
      this.selections.refresh(connection, sandboxId, { ...result, startedAt: timestamp(raw.startedAt) }, previous)
      return result
    } catch (error) {
      if (isMissingSandbox(error)) this.selections.refresh(connection, sandboxId, null, previous)
      throw redact(error)
    }
  }

  /** A lost lifecycle response gives no assurance about the remote resource. */
  private lifecycleFailure(error: unknown, signal: AbortSignal, connection: string, id: string): void {
    if (isMissingSandbox(error)) this.selections.refresh(connection, id, null)
    else if (signal.aborted || error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')) {
      this.selections.refresh(connection, id, { state: 'unknown' })
    }
  }

  async pause(agent: Agent, signal: AbortSignal): Promise<boolean> {
    const selected = await this.selection(agent, signal)
    return this.changeState(selected, 'pause', signal)
  }

  private async changeState(
    { sandbox, connection, redact }: SessionSandbox & { redact: (error: unknown) => Error },
    action: PanelAction, signal: AbortSignal,
  ): Promise<boolean> {
    try {
      if (action === 'pause') {
        const paused = await sandbox.pause({ keepMemory: true, signal })
        // A false SDK result means the sandbox was already paused at an unknown time.
        this.selections.refresh(connection, sandbox.sandboxId, { state: 'paused', pausedAt: paused ? new Date().toISOString() : undefined })
        return paused
      }
      const destroyed = await sandbox.kill({ signal })
      this.selections.refresh(connection, sandbox.sandboxId, null)
      return destroyed
    } catch (error) {
      this.lifecycleFailure(error, signal, connection, sandbox.sandboxId)
      throw redact(error)
    }
  }

  /** Connecting a paused sandbox refreshes its data-plane credentials. */
  async resume(agent: Agent, signal: AbortSignal): Promise<SandboxView> {
    const { sandbox, client, connection, redact } = await this.selection(agent, signal)
    try {
      const resumed = await client.Sandbox.connect(sandbox.sandboxId, { signal })
      return await this.select(agent, resumed, connection, signal, sandbox)
    } catch (error) {
      this.lifecycleFailure(error, signal, connection, sandbox.sandboxId)
      throw redact(error)
    }
  }

  /** Forget every local selection referring to a deleted resource. */
  async destroy(agent: Agent, signal: AbortSignal): Promise<boolean> {
    const selected = await this.selection(agent, signal)
    return this.changeState(selected, 'destroy', signal)
  }

  /** Perform a panel lifecycle action only against the exact session selection shown to the user. */
  async manage(
    sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, signal: AbortSignal,
    allowed: () => boolean,
  ): Promise<PanelResult> {
    if (!allowed()) return 'stale'
    const selected = this.selections.get(sessionId)
    if (!selected || selected.info.sandboxId !== sandboxId || selected.info.selectionId !== selectionId) return 'stale'
    const lock = selected.connection + ':' + sandboxId
    if (this.management.has(lock)) return 'busy'
    this.management.add(lock)
    try {
      const target = await this.resolveSelection(sessionId, signal)
      if (this.selections.get(sessionId) !== selected || !allowed()) return 'stale'
      if (selected.info.state === 'unknown' || (action === 'pause' && selected.info.state !== 'running')) return 'stale'
      signal.throwIfAborted()
      const changed = await this.changeState(target, action, signal)
      return action === 'destroy' && !changed ? 'stale' : 'ok'
    } catch {
      return this.selections.get(sessionId) === selected ? 'failed' : 'stale'
    } finally {
      this.management.delete(lock)
    }
  }

  /** Run one independently stoppable process and publish bounded output while it runs. */
  async run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal, commandId: string = randomUUID()) {
    const sessionId = String(agent.session.id)
    const selected = this.selections.get(sessionId)
    if (!selected) {
      const resolved = await this.selection(agent, signal)
      const target: CommandTarget = { sessionId, sandboxId: resolved.sandbox.sandboxId, selectionId: resolved.info.selectionId!, commandId }
      return this.commands.run(resolved.sandbox, target, command, cwd, signal,
        () => this.isTargetSelected(target), resolved.redact)
    }
    const target: CommandTarget = { sessionId, sandboxId: selected.sandbox.sandboxId, selectionId: selected.info.selectionId!, commandId }
    let redact = (error: unknown) => error instanceof Error ? error : new Error(String(error))
    const sandbox = this.selection(agent, signal).then(resolved => {
      redact = resolved.redact
      return resolved.sandbox
    })
    return this.commands.run(sandbox, target, command, cwd, signal,
      () => this.isTargetSelected(target), error => redact(error))
  }

  async stopCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal, allowed: () => boolean): Promise<'ok' | 'pending' | 'finished' | 'stale' | 'failed'> {
    const target = { sessionId, sandboxId, selectionId, commandId }
    return this.commands.stop(target, signal, allowed, () => this.isTargetSelected(target))
  }

  watchCommand(target: CommandTarget, signal: AbortSignal, allowed: () => boolean): AsyncIterable<CommandSnapshot> {
    return this.commands.watch(target, signal, allowed, () => this.isTargetSelected(target))
  }

  isTargetSelected(target: CommandTarget): boolean {
    const selected = this.selections.get(target.sessionId)
    return !!selected && selected.sandbox.sandboxId === target.sandboxId
      && selected.info.selectionId === target.selectionId
  }

  private stopSessionCommands(sessionId: string): void {
    this.commands.stopSession(sessionId)
  }

  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): void {
    this.disposed = true
    this.commands.dispose()
    for (const sessionId of this.selections.snapshot().keys()) this.commandOutput.clearSession(sessionId)
    this.selections.dispose()
    this.management.clear()
    this.panel.dispose()
  }
}
