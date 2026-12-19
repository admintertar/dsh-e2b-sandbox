/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
import { createHash, randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { E2B, SandboxError, SandboxNotFoundError, type Sandbox, type SandboxInfo } from 'e2b'
import { CommandStore } from './commands.js'
import { validateConfig, type ResolvedConfig } from './index.js'
import { PanelState, type PanelSandbox } from './panel.js'
import type { PanelAction, PanelResult } from './panel-wire.js'
import { PLUGIN_ID } from './plugin-id.js'

interface SessionSandbox {
  commands: CommandStore
  sandbox: Sandbox
  info: PanelSandbox
  timer?: NodeJS.Timeout
  retryDelay?: number
  /** Identifies the endpoint and credential that authorized this SDK handle. */
  connection: string
}

/**
 * Return an error that cannot expose the API key captured by the SDK client.
 * E2B normally omits authentication headers from error messages, but custom
 * compatible services may echo request details in an error response.
 */
function sanitizeError(error: unknown, secret: string): Error {
  const text = (value: unknown) => String(value).split(secret).join('[redacted]')
  if (error instanceof Error) {
    const safe = new Error(text(error.message))
    safe.name = text(error.name)
    if (error.stack) safe.stack = text(error.stack)
    return safe
  }
  return new Error(text(error))
}

/** The only sandbox metadata projected into Agent results. */
export interface SandboxView {
  sandboxId: string
  templateId: string
  state: string
  endAt: string
}

function view(info: SandboxInfo): SandboxView {
  return {
    sandboxId: info.sandboxId,
    templateId: info.templateId,
    state: info.state,
    endAt: timestamp(info.endAt) ?? '',
  }
}

function timestamp(date: Date): string | undefined {
  return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : undefined
}

function isMissingSandbox(error: unknown): boolean {
  return error instanceof SandboxNotFoundError
    || (error instanceof SandboxError && (error.statusCode === 404 || error.statusCode === 410))
}

/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
export class SandboxRuntime extends Service {
  readonly panel = new PanelState()
  private readonly sessions = new Map<string, SessionSandbox>()
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  /** Serialize panel lifecycle actions per remote sandbox. */
  private readonly management = new Set<string>()
  private disposed = false

  constructor(ctx: Context, private readonly config: () => ResolvedConfig) {
    super(ctx, 'e2bSandbox')
    ctx.on('session/disposed', session => {
      const id = String(session.id)
      this.forget(id)
      this.disposedSessions.add(session)
    })
    ctx.on('credentials/reference-updated', () => { void this.revalidate() })
    ctx.on('settings/document-updated', ns => {
      if (String(ns) === PLUGIN_ID) void this.revalidate()
    })
  }

  private forget(id: string): void {
    this.sessions.get(id)?.commands.close()
    clearTimeout(this.sessions.get(id)?.timer)
    this.sessions.delete(id)
    this.panel.clear(id)
  }

  private async revalidate(): Promise<void> {
    if (!this.sessions.size) return
    const previous = new Map(this.sessions)
    let connection: string | undefined
    try { connection = (await this.deployment(new AbortController().signal)).connection }
    catch { /* Missing credentials and invalid settings both invalidate the handle. */ }
    for (const [id, selected] of previous) {
      if (selected === this.sessions.get(id) && selected.connection !== connection) this.forget(id)
    }
  }

  /** Use the lease deadline for the first check and back off on failures or stale deadlines. */
  private publish(id: string, selected: SessionSandbox, info: PanelSandbox): void {
    clearTimeout(selected.timer)
    const remaining = Date.parse(info.endAt) - Date.now()
    const expired = info.state === 'running' && remaining <= 0
    if (info.state === 'unknown') {
      const previous = selected.info
      const lastState = previous.state === 'unknown' ? previous.lastState : previous.state
      info = { ...info, state: 'unknown', lastState: lastState === 'paused' ? 'paused' : 'running' }
    } else if (!expired) {
      selected.retryDelay = undefined
    }
    selected.info = info
    this.panel.select(id, info)
    if (info.state === 'paused') return
    const delay = expired || info.state === 'unknown' ? selected.retryDelay ?? 0 : Math.min(remaining, 2_147_483_647)
    if (!Number.isFinite(delay)) return
    selected.timer = setTimeout(() => {
      if (this.sessions.get(id) !== selected || selected.info !== info) return
      if (info.state === 'running' && !expired) {
        if (Date.parse(info.endAt) > Date.now()) return this.publish(id, selected, info)
        selected.info = { ...info, state: 'unknown', lastState: 'running' }
        this.panel.select(id, selected.info)
      }
      const checking = selected.info
      selected.retryDelay = Math.min(30_000, (selected.retryDelay ?? 500) * 2)
      void this.getInfo(info.sandboxId, AbortSignal.timeout(10_000), selected.connection).catch(() => {
        if (this.sessions.get(id) === selected && selected.info === checking) {
          this.publish(id, selected, { ...checking, state: 'unknown' })
        }
      })
    }, delay).unref()
  }

  /** A late lookup cannot overwrite a newer selection or lifecycle change. */
  private refresh(
    connection: string, sandboxId: string, update: Partial<PanelSandbox> | null, previous?: Map<string, PanelSandbox>,
  ): void {
    for (const [id, selected] of this.sessions) {
      if (selected.connection !== connection || selected.sandbox.sandboxId !== sandboxId) continue
      if (previous && previous.get(id) !== selected.info) continue
      if (!update) this.forget(id)
      else this.publish(id, selected, {
        ...selected.info, ...update, lastState: undefined,
        pausedAt: update.state === 'running' ? undefined : update.pausedAt ?? selected.info.pausedAt,
      })
    }
  }

  private assertActive(signal: AbortSignal): void {
    signal.throwIfAborted()
    if (this.disposed) throw new Error(`${PLUGIN_ID}: plugin runtime has been disposed`)
  }

  /** Resolve credentials on every call so changing or clearing a key also invalidates cached handles. */
  private async deployment(signal: AbortSignal) {
    this.assertActive(signal)
    const settings = validateConfig(this.config())
    const { apiUrl, domain, legacyApiKeyRef } = settings
    let apiKeyRef = settings.apiKeyRef
    let key = await this.ctx.credentials.resolve(credentialRef(apiKeyRef))
    if (!key?.value && legacyApiKeyRef) {
      this.assertActive(signal)
      apiKeyRef = legacyApiKeyRef
      key = await this.ctx.credentials.resolve(credentialRef(apiKeyRef))
    }
    this.assertActive(signal)
    if (!key?.value) throw new Error(`${PLUGIN_ID}: configure the API key in DSH settings`)
    const connection = createHash('sha256').update(JSON.stringify([apiUrl, domain, apiKeyRef, key.value])).digest('hex')
    return {
      connection,
      settings,
      client: new E2B({ apiKey: key.value, apiUrl, domain }),
      redact: (error: unknown) => {
        signal.throwIfAborted()
        return sanitizeError(error, key.value)
      },
    }
  }

  /** Commit the new selection only after the service confirms its public metadata. */
  private async select(
    agent: Agent, sandbox: Sandbox, connection: string, signal: AbortSignal, previous?: Sandbox,
  ) {
    this.assertActive(signal)
    // A resume can finish after another session has already changed the shared resource.
    const beforeResume = previous && new Map(Array.from(this.sessions, ([id, selected]) => [id, selected.info]))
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
      const current = this.sessions.get(id)
      if (current && current.sandbox === previous && current.info === beforeResume.get(id)) {
        this.sessions.set(id, { ...current, sandbox })
      }
      this.refresh(connection, result.sandboxId, metadata, beforeResume)
      return result
    }
    const { provider = 'custom', domain } = active.settings
    const info: PanelSandbox = {
      ...metadata, provider, selectionId: randomUUID(),
      ...(provider === 'aliyun' ? { region: domain.split('.')[0] } : {}),
    }
    clearTimeout(this.sessions.get(id)?.timer)
    this.sessions.get(id)?.commands.close()
    this.sessions.set(id, { sandbox, connection, info, commands: new CommandStore() })
    this.refresh(connection, result.sandboxId, metadata)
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
    const selected = this.sessions.get(id)
    if (!selected) throw new Error(`${PLUGIN_ID}: no sandbox is selected; create or connect one first`)
    const active = await this.deployment(signal).catch(error => {
      // A credential can disappear before DSH emits its change notification.
      if (!signal.aborted && this.sessions.get(id) === selected) this.forget(id)
      throw error
    })
    if (this.sessions.get(id) !== selected || active.connection !== selected.connection) {
      if (this.sessions.get(id) === selected) this.forget(id)
      throw new Error(`${PLUGIN_ID}: connection changed; create or connect a sandbox again`)
    }
    return { ...selected, client: active.client, redact: active.redact }
  }

  async selected(agent: Agent, signal: AbortSignal): Promise<Sandbox> {
    return (await this.selection(agent, signal)).sandbox
  }

  async getInfo(sandboxId: string, signal: AbortSignal, expectedConnection?: string): Promise<SandboxView> {
    const previous = new Map(Array.from(this.sessions, ([id, selected]) => [id, selected.info]))
    const { client, connection, redact } = await this.deployment(signal)
    if (expectedConnection && expectedConnection !== connection) {
      this.refresh(expectedConnection, sandboxId, null, previous)
      throw new Error(PLUGIN_ID + ': deployment changed during expiry check')
    }
    try {
      const raw = await client.Sandbox.getInfo(sandboxId, { signal })
      const result = view(raw)
      this.assertActive(signal)
      if (result.sandboxId !== sandboxId) throw new Error(PLUGIN_ID + ': unexpected sandbox ID')
      if (result.state === 'expired' || result.state === 'deleted') {
        this.refresh(connection, sandboxId, null, previous)
        return result
      }
      if (result.state !== 'running' && result.state !== 'paused') throw new Error(PLUGIN_ID + ': unrecognized sandbox state')
      this.refresh(connection, sandboxId, { ...result, startedAt: timestamp(raw.startedAt) }, previous)
      return result
    } catch (error) {
      if (isMissingSandbox(error)) this.refresh(connection, sandboxId, null, previous)
      throw redact(error)
    }
  }

  /** A lost lifecycle response gives no assurance about the remote resource. */
  private lifecycleFailure(error: unknown, signal: AbortSignal, connection: string, id: string): void {
    if (isMissingSandbox(error)) this.refresh(connection, id, null)
    else if (signal.aborted || error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')) {
      this.refresh(connection, id, { state: 'unknown' })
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
        this.refresh(connection, sandbox.sandboxId, { state: 'paused', pausedAt: paused ? new Date().toISOString() : undefined })
        return paused
      }
      const destroyed = await sandbox.kill({ signal })
      this.refresh(connection, sandbox.sandboxId, null)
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
    const selected = this.sessions.get(sessionId)
    if (!selected || selected.info.sandboxId !== sandboxId || selected.info.selectionId !== selectionId) return 'stale'
    const lock = selected.connection + ':' + sandboxId
    if (this.management.has(lock)) return 'busy'
    this.management.add(lock)
    try {
      const target = await this.resolveSelection(sessionId, signal)
      if (this.sessions.get(sessionId) !== selected || !allowed()) return 'stale'
      if (selected.info.state === 'unknown' || (action === 'pause' && selected.info.state !== 'running')) return 'stale'
      signal.throwIfAborted()
      const changed = await this.changeState(target, action, signal)
      return action === 'destroy' && !changed ? 'stale' : 'ok'
    } catch {
      return this.sessions.get(sessionId) === selected ? 'failed' : 'stale'
    } finally {
      this.management.delete(lock)
    }
  }

  async commandSelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal) {
    const selected = this.sessions.get(sessionId)
    if (selected?.info.selectionId !== selectionId || selected.info.sandboxId !== sandboxId) return
    const target = await this.resolveSelection(sessionId, signal).catch(() => undefined)
    if (target && !signal.aborted && this.sessions.get(sessionId) === selected) {
      return { commands: target.commands, sandbox: target.sandbox }
    }
  }

  async run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal, callId: string = randomUUID(), preview?: string) {
    const { sandbox, commands, redact } = await this.selection(agent, signal)
    try {
      return await commands.run(sandbox, callId, command, cwd, signal, preview)
    } catch (error) {
      throw redact(error)
    }
  }

  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): void {
    this.disposed = true
    for (const selected of this.sessions.values()) {
      clearTimeout(selected.timer)
      selected.commands.close()
    }
    this.sessions.clear()
    this.management.clear()
    this.panel.dispose()
  }
}
