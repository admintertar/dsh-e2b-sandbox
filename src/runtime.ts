/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
import { createHash } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { CommandExitError, E2B, SandboxNotFoundError, type Sandbox, type SandboxInfo } from 'e2b'
import { validateConfig, type ResolvedConfig } from './index.js'
import { PanelState, type PanelSandbox } from './panel.js'
import { PLUGIN_ID } from './plugin-id.js'

interface SessionSandbox {
  sandbox: Sandbox
  info: PanelSandbox
  timer?: NodeJS.Timeout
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
    endAt: info.endAt.toISOString(),
  }
}

/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
export class SandboxRuntime extends Service {
  readonly panel = new PanelState()
  private readonly sessions = new Map<string, SessionSandbox>()
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  private disposed = false

  constructor(ctx: Context, private readonly config: () => ResolvedConfig) {
    super(ctx, 'e2bSandbox')
    ctx.on('session/disposed', session => {
      const id = String(session.id)
      this.forget(id)
      this.panel.clear(id)
      this.disposedSessions.add(session)
    })
    ctx.on('credentials/reference-updated', () => { void this.revalidate() })
    ctx.on('settings/document-updated', ns => {
      if (String(ns) === PLUGIN_ID) void this.revalidate()
    })
  }

  private forget(id: string): void {
    clearTimeout(this.sessions.get(id)?.timer)
    if (this.sessions.delete(id)) this.panel.select(id, null)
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

  /** Check the service once at expiry. Stale replies cannot replace a newer selection. */
  private publish(id: string, selected: SessionSandbox, info: PanelSandbox): void {
    clearTimeout(selected.timer)
    selected.info = info
    this.panel.select(id, info)
    if (info.state !== 'running') return
    const delay = Date.parse(info.endAt) - Date.now()
    if (delay <= 0) {
      selected.info = { ...info, state: 'unknown' }
      this.panel.select(id, selected.info)
      return
    }
    selected.timer = setTimeout(() => {
      if (this.sessions.get(id) !== selected || selected.info !== info) return
      if (Date.parse(info.endAt) > Date.now()) return this.publish(id, selected, info)
      this.publish(id, selected, { ...info, state: 'unknown' })
      void this.getInfo(info.sandboxId, AbortSignal.timeout(10_000), selected.connection).catch(() => {
        // The status remains unknown until the next successful query.
      })
    }, Math.min(delay, 2_147_483_647)).unref()
  }

  /** Refresh only sessions selecting this deployment and sandbox. */
  private refresh(connection: string, sandboxId: string, update: Partial<SandboxView> | null, previous?: Map<string, PanelSandbox>): void {
    for (const [id, selected] of this.sessions) {
      if (selected.connection !== connection || selected.sandbox.sandboxId !== sandboxId) continue
      if (previous && previous.get(id) !== selected.info) continue
      if (!update) this.forget(id)
      else this.publish(id, selected, { ...selected.info, ...update })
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
    const { apiKeyRef, apiUrl, domain } = settings
    const key = await this.ctx.credentials.resolve(credentialRef(apiKeyRef))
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
    const result = view(await sandbox.getInfo({ signal }))
    this.assertActive(signal)
    const id = String(agent.session.id)
    if (this.disposedSessions.has(agent.session)) {
      throw new Error(`${PLUGIN_ID}: session was disposed while connecting to the sandbox`)
    }
    if (result.sandboxId !== sandbox.sandboxId) throw new Error(`${PLUGIN_ID}: unexpected sandbox ID`)
    const active = await this.deployment(signal)
    if (active.connection !== connection || this.disposedSessions.has(agent.session)) {
      throw new Error(PLUGIN_ID + ': connection changed or session was disposed')
    }
    if (beforeResume) {
      const current = this.sessions.get(id)
      if (current && current.sandbox === previous && current.info === beforeResume.get(id)) {
        this.sessions.set(id, { ...current, sandbox })
      }
      this.refresh(connection, result.sandboxId, result, beforeResume)
      return result
    }
    const { provider = 'custom', domain } = active.settings
    const info: PanelSandbox = {
      ...result, provider, ...(provider === 'aliyun' ? { region: domain.split('.')[0] } : {}),
    }
    clearTimeout(this.sessions.get(id)?.timer)
    this.sessions.set(id, { sandbox, connection, info })
    this.refresh(connection, result.sandboxId, result)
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
    const id = String(agent.session.id)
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
      const result = view(await client.Sandbox.getInfo(sandboxId, { signal }))
      this.assertActive(signal)
      if (result.sandboxId !== sandboxId) throw new Error(PLUGIN_ID + ': unexpected sandbox ID')
      this.refresh(connection, sandboxId, result, previous)
      return result
    } catch (error) {
      if (error instanceof SandboxNotFoundError) this.refresh(connection, sandboxId, null, previous)
      throw redact(error)
    }
  }

  /** A lost lifecycle response gives no assurance about the remote resource. */
  private lifecycleFailure(error: unknown, signal: AbortSignal, connection: string, id: string): void {
    if (error instanceof SandboxNotFoundError) this.refresh(connection, id, null)
    else if (signal.aborted || error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')) {
      this.refresh(connection, id, { state: 'unknown' })
    }
  }

  async pause(agent: Agent, signal: AbortSignal): Promise<boolean> {
    const { sandbox, connection, redact } = await this.selection(agent, signal)
    try {
      const paused = await sandbox.pause({ keepMemory: true, signal })
      if (paused) this.refresh(connection, sandbox.sandboxId, { state: 'paused' })
      return paused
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
    const { sandbox, connection, redact } = await this.selection(agent, signal)
    let destroyed: boolean
    try {
      destroyed = await sandbox.kill({ signal })
    } catch (error) {
      this.lifecycleFailure(error, signal, connection, sandbox.sandboxId)
      throw redact(error)
    }
    this.refresh(connection, sandbox.sandboxId, null)
    return destroyed
  }

  /** The SDK throws on non-zero process exits. Preserve exit status and both output streams. */
  async run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal) {
    const { sandbox, redact } = await this.selection(agent, signal)
    try {
      return await sandbox.commands.run(command, { cwd, signal, timeoutMs: 115_000 })
    } catch (error) {
      if (error instanceof CommandExitError) return error
      throw redact(error)
    }
  }

  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): void {
    this.disposed = true
    for (const selected of this.sessions.values()) clearTimeout(selected.timer)
    this.sessions.clear()
    this.panel.dispose()
  }
}
