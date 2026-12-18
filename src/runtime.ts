/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
import { createHash } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { CommandExitError, E2B, type Sandbox, type SandboxInfo } from 'e2b'
import { validateConfig, type ResolvedConfig } from './index.js'
import { PLUGIN_ID } from './plugin-id.js'

interface SessionSandbox {
  sandbox: Sandbox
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
  private readonly sessions = new Map<string, SessionSandbox>()
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  private disposed = false

  constructor(ctx: Context, private readonly config: () => ResolvedConfig) {
    super(ctx, 'e2bSandbox')
    ctx.on('session/disposed', session => {
      const id = String(session.id)
      this.sessions.delete(id)
      this.disposedSessions.add(session)
    })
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
    agent: Agent, sandbox: Sandbox, connection: string, signal: AbortSignal,
  ) {
    this.assertActive(signal)
    const result = view(await sandbox.getInfo({ signal }))
    this.assertActive(signal)
    const id = String(agent.session.id)
    if (this.disposedSessions.has(agent.session)) {
      throw new Error(`${PLUGIN_ID}: session was disposed while connecting to the sandbox`)
    }
    if (result.sandboxId !== sandbox.sandboxId) throw new Error(`${PLUGIN_ID}: unexpected sandbox ID`)
    this.sessions.set(id, { sandbox, connection })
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
    const active = await this.deployment(signal)
    if (this.sessions.get(id) !== selected || active.connection !== selected.connection) {
      if (this.sessions.get(id) === selected) this.sessions.delete(id)
      throw new Error(`${PLUGIN_ID}: connection changed; create or connect a sandbox again`)
    }
    return { ...selected, client: active.client, redact: active.redact }
  }

  async selected(agent: Agent, signal: AbortSignal): Promise<Sandbox> {
    return (await this.selection(agent, signal)).sandbox
  }

  async getInfo(sandboxId: string, signal: AbortSignal): Promise<SandboxView> {
    const { client, redact } = await this.deployment(signal)
    try {
      return view(await client.Sandbox.getInfo(sandboxId, { signal }))
    } catch (error) {
      throw redact(error)
    }
  }

  async pause(agent: Agent, signal: AbortSignal): Promise<boolean> {
    const { sandbox, redact } = await this.selection(agent, signal)
    try {
      return await sandbox.pause({ keepMemory: true, signal })
    } catch (error) {
      throw redact(error)
    }
  }

  /** Connecting a paused sandbox refreshes its data-plane credentials. */
  async resume(agent: Agent, signal: AbortSignal): Promise<SandboxView> {
    const { sandbox, client, connection, redact } = await this.selection(agent, signal)
    try {
      const resumed = await client.Sandbox.connect(sandbox.sandboxId, { signal })
      return await this.select(agent, resumed, connection, signal)
    } catch (error) {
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
      throw redact(error)
    }
    for (const [id, selected] of this.sessions) {
      if (selected.connection === connection && selected.sandbox.sandboxId === sandbox.sandboxId) this.sessions.delete(id)
    }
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
    this.sessions.clear()
  }
}
