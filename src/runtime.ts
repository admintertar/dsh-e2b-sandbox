/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
import { createHash, randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { AuthenticationError, E2B, SandboxError, SandboxNotFoundError, type Sandbox, type SandboxInfo } from 'e2b'
import { CommandStore } from './commands.js'
import { validateConfig, type ResolvedConfig } from './index.js'
import { PanelState, type PanelSandbox } from './panel.js'
import { validMinutes, type PanelAction, type PanelResult, type Renewal } from './panel-wire.js'
import { BackgroundTaskStore, type BackgroundContext, type BackgroundTaskView, type StartBackgroundOptions } from './background-tasks.js'
import { PLUGIN_ID } from './plugin-id.js'
import { PtyRuntime } from './pty-runtime.js'
import { SandboxPtyProvider } from './pty-provider.js'

interface SessionSandbox {
  commands: CommandStore
  sandbox: Sandbox
  info: PanelSandbox
  timer?: NodeJS.Timeout
  retryDelay?: number
  /** Identifies the endpoint and credential that authorized this SDK handle. */
  connection: string
  pty: PtyRuntime
  ptyLifetime: AbortController
}

interface PtyPool {
  readonly sessionId: string
  readonly connection: string
  readonly sandboxId: string
  readonly runtime: PtyRuntime
  readonly provider: SandboxPtyProvider
}

function ptyPoolKey(sessionId: string, connection: string, sandboxId: string): string {
  return JSON.stringify([sessionId, connection, sandboxId])
}

class SafeSdkError extends Error {
  constructor(message: string, readonly statusCode?: number) { super(message) }
}

/**
 * Return an error that cannot expose the API key captured by the SDK client.
 * E2B normally omits authentication headers from error messages, but custom
 * compatible services may echo request details in an error response.
 */
function sanitizeError(error: unknown, secret: string): Error {
  const text = (value: unknown) => String(value).split(secret).join('[redacted]')
  if (error instanceof Error) {
    const status = error instanceof SandboxError ? error.statusCode : error instanceof AuthenticationError ? 401 : undefined
    const safe = new SafeSdkError(text(error.message), status)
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

class LeaseCheckError extends Error {}

function isNetworkFailure(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TypeError' || error.name === 'TimeoutError')
}

/** Only send a bounded category to the panel, never provider error text. */
function lifecycleError(error: unknown, duration: boolean): PanelResult {
  if (error instanceof LeaseCheckError) return 'unverified'
  if (isNetworkFailure(error)) return 'network'
  if (error instanceof AuthenticationError) return 'denied'
  if (!(error instanceof SandboxError || error instanceof SafeSdkError)) return 'failed'
  const status = error.statusCode
  if (status === 501 || status === 405 || /not enabled|not supported|unsupported|未开通|不支持/iu.test(error.message)) return 'unsupported'
  if (duration && /timeout|duration|lifetime|时长/iu.test(error.message)) return 'limit'
  if (status === 401 || status === 403) return 'denied'
  return 'failed'
}

/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
export class SandboxRuntime extends Service {
  readonly panel = new PanelState()
  readonly backgroundTasks = new BackgroundTaskStore()
  private readonly sessions = new Map<string, SessionSandbox>()
  /** Retain remote PTYs across panel refreshes and selection changes. */
  private readonly ptyPools = new Map<string, PtyPool>()
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions = new WeakSet<Agent['session']>()
  /** Serialize panel lifecycle actions per remote sandbox. */
  private readonly management = new Set<string>()
  private readonly changing = new WeakSet<PanelSandbox>()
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
    const selected = this.sessions.get(id)
    if (!selected) return
    selected.ptyLifetime.abort()
    selected.pty.revoke(id)
    for (const snapshot of selected.pty.list(id, selected.sandbox.sandboxId)) {
      if (snapshot.connected || snapshot.state === 'connecting') void selected.pty.disconnect(snapshot).catch(() => undefined)
    }
    clearTimeout(selected.timer)
    this.sessions.delete(id)
    this.panel.clear(id)
    const background = this.backgroundContext(id, selected)
    void this.backgroundTasks.closeContext(background, AbortSignal.timeout(15_000)).finally(() => selected.commands.close())
    void this.disposePtyPools(id)
  }

  private async disposePtyPools(sessionId: string): Promise<void> {
    const owned = Array.from(this.ptyPools, ([key, pool]) => ({ key, pool }))
      .filter(({ pool }) => pool.sessionId === sessionId)
    for (const { key, pool } of owned) {
      if (this.ptyPools.get(key) === pool) this.ptyPools.delete(key)
    }
    await Promise.allSettled(owned.map(({ pool }) => pool.runtime.dispose()))
  }

  private async releaseSelection(sessionId: string, selected: SessionSandbox): Promise<void> {
    selected.ptyLifetime.abort()
    selected.pty.revoke(sessionId, selected.sandbox.sandboxId)
    for (const snapshot of selected.pty.list(sessionId, selected.sandbox.sandboxId)) {
      if (snapshot.connected || snapshot.state === 'connecting') void selected.pty.disconnect(snapshot).catch(() => undefined)
    }
    await this.backgroundTasks.closeContext(this.backgroundContext(sessionId, selected), AbortSignal.timeout(15_000)).catch(() => {})
    selected.commands.close()
  }

  private backgroundContext(sessionId: string, selected: SessionSandbox): BackgroundContext {
    const selectionId = selected.info.selectionId ?? ''
    // Keep the persisted process owner stable across a Host restart or an
    // explicit reconnect. `selectionId` is a panel-generation token and is
    // still checked by `isCurrent` and the panel remotes. A clean selection
    // replacement marks the old records closed before a new generation can
    // control them.
    const selectionOwner = createHash('sha256').update(JSON.stringify([
      sessionId, selected.connection, selected.info.sandboxId,
    ])).digest('hex')
    return {
      sessionId, connection: selected.connection, sandboxId: selected.info.sandboxId,
      selectionId, selectionOwner, sandboxEndAt: Date.parse(selected.info.endAt),
      sandbox: selected.sandbox, commands: selected.commands,
      isCurrent: () => this.sessions.get(sessionId) === selected
        && selected.info.selectionId === selectionId && selected.info.sandboxId === selected.sandbox.sandboxId,
    }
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
    handle?: Sandbox,
  ): void {
    if (!update && !previous) {
      for (const [key, pool] of this.ptyPools) {
        if (pool.connection !== connection || pool.sandboxId !== sandboxId) continue
        this.ptyPools.delete(key)
        void pool.runtime.dispose()
      }
    }
    for (const [id, selected] of this.sessions) {
      if (selected.connection !== connection || selected.sandbox.sandboxId !== sandboxId) continue
      if (previous && previous.get(id) !== selected.info) continue
      if (!update) {
        this.forget(id)
        continue
      }
      if (update.state === 'paused' || update.state === 'unknown') {
        selected.ptyLifetime.abort()
        selected.pty.revoke(id, sandboxId)
        for (const snapshot of selected.pty.list(id, sandboxId)) {
          if (snapshot.connected || snapshot.state === 'connecting') {
            void selected.pty.disconnect(snapshot).catch(() => undefined)
          }
        }
      }
      if (update.state === 'running' && selected.ptyLifetime.signal.aborted) selected.ptyLifetime = new AbortController()
      if (handle) selected.sandbox = handle
      this.ptyPools.get(ptyPoolKey(id, connection, sandboxId))?.provider.setSandbox(selected.sandbox)
      this.publish(id, selected, {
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
    agent: Agent, sandbox: Sandbox, connection: string, signal: AbortSignal,
  ) {
    this.assertActive(signal)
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
    const { provider = 'custom', apiUrl, domain } = active.settings
    const info: PanelSandbox = {
      ...metadata, provider, apiUrl, domain, selectionId: randomUUID(),
      ...(provider === 'aliyun' ? { region: domain.split('.')[0] } : {}),
    }
    const previous = this.sessions.get(id)
    if (previous) {
      clearTimeout(previous.timer)
      await this.releaseSelection(id, previous)
      if (this.sessions.get(id) !== previous || this.disposedSessions.has(agent.session)) {
        throw new Error(PLUGIN_ID + ': sandbox selection changed during connection')
      }
    } else if (this.disposedSessions.has(agent.session)) {
      throw new Error(PLUGIN_ID + ': session was disposed while connecting to the sandbox')
    }
    const poolKey = ptyPoolKey(id, connection, sandbox.sandboxId)
    const oldPool = this.ptyPools.get(poolKey)
    const ptyProvider = oldPool?.provider ?? new SandboxPtyProvider(sandbox)
    ptyProvider.setSandbox(sandbox)
    const pty = oldPool?.runtime ?? new PtyRuntime(ptyProvider)
    this.ptyPools.set(poolKey, { sessionId: id, connection, sandboxId: sandbox.sandboxId, runtime: pty, provider: ptyProvider })
    this.sessions.set(id, { sandbox, connection, info, commands: new CommandStore(), pty, ptyLifetime: new AbortController() })
    this.refresh(connection, result.sandboxId, metadata, undefined, sandbox)
    return result
  }

  /** Clean up a partially initialized sandbox using an independent timeout after cancellation. */
  async create(agent: Agent, template: string | undefined, signal: AbortSignal): Promise<SandboxView> {
    const { client, settings, connection, redact } = await this.deployment(signal)
    let sandbox: Sandbox
    try {
      sandbox = await client.Sandbox.create(template ?? settings.template, {
        timeoutMs: settings.timeoutMs, signal,
        lifecycle: settings.onTimeout === 'pause' ? { onTimeout: 'pause', autoResume: settings.autoResume } : undefined,
      })
    } catch (error) {
      const safe = redact(error)
      switch (lifecycleError(error, true)) {
        case 'unsupported': throw new Error('Check service support and enable the requested features for this template. ' + safe.message)
        case 'denied': throw new Error('Check API key permissions for this template and lifecycle policy. ' + safe.message)
        case 'limit': throw new Error('Check the template, lifecycle options and provider timeout limits. ' + safe.message)
        case 'network': throw new Error('Network error during creation. Check the sandbox list before retrying. ' + safe.message)
      }
      throw safe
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
    const previous = new Map<string, PanelSandbox>()
    for (const [id, selected] of this.sessions) {
      if (!this.changing.has(selected.info)) previous.set(id, selected.info)
    }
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
        this.expire(connection, sandboxId, previous)
        return result
      }
      if (result.state !== 'running' && result.state !== 'paused') throw new Error(PLUGIN_ID + ': unrecognized sandbox state')
      if (expectedConnection && result.state === 'running' && !result.endAt) throw new Error(PLUGIN_ID + ': missing sandbox deadline')
      this.refresh(connection, sandboxId, { ...result, startedAt: timestamp(raw.startedAt) }, previous)
      return result
    } catch (error) {
      if (isMissingSandbox(error)) this.expire(connection, sandboxId, previous)
      throw redact(error)
    }
  }

  /** Retain safe expired metadata in the panel while dropping every live handle. */
  private expire(connection: string, sandboxId: string, previous?: Map<string, PanelSandbox>): void {
    for (const [id, selected] of this.sessions) {
      if (selected.connection !== connection || selected.sandbox.sandboxId !== sandboxId) continue
      if (previous && previous.get(id) !== selected.info) continue
      clearTimeout(selected.timer)
      const background = this.backgroundContext(id, selected)
      void this.backgroundTasks.closeContext(background, AbortSignal.timeout(15_000))
        .catch(() => {})
        .finally(() => selected.commands.close())
      this.sessions.delete(id)
      this.panel.clearActivities(id)
      this.panel.select(id, { ...selected.info, state: 'expired', lastState: undefined, pausedAt: undefined, selectionId: undefined })
    }
  }

  /** A lost lifecycle response gives no assurance about the remote resource. */
  private lifecycleFailure(error: unknown, signal: AbortSignal, connection: string, id: string): void {
    if (isMissingSandbox(error)) this.refresh(connection, id, null)
    else if (signal.aborted || isNetworkFailure(error)) {
      this.refresh(connection, id, { state: 'unknown' })
    }
  }

  async pause(agent: Agent, signal: AbortSignal): Promise<boolean> {
    const selected = await this.selection(agent, signal)
    return this.changeState(selected, 'pause', signal)
  }

  private async changeState(
    { sandbox, connection, redact }: SessionSandbox & { redact: (error: unknown) => Error },
    action: 'pause' | 'destroy', signal: AbortSignal,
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

  async resume(agent: Agent, signal: AbortSignal): Promise<SandboxView> {
    const target = await this.selection(agent, signal)
    try {
      return await this.updateLease(target, signal)
    } catch (error) {
      throw target.redact(error)
    }
  }

  /** Retire old timer and query generations before writing, including in other sessions. */
  private beginChange(connection: string, sandboxId: string) {
    const previous = new Map<string, PanelSandbox>()
    for (const [id, selected] of this.sessions) {
      if (selected.connection !== connection || selected.info.sandboxId !== sandboxId) continue
      clearTimeout(selected.timer)
      selected.info = { ...selected.info }
      this.changing.add(selected.info)
      previous.set(id, selected.info)
    }
    return previous
  }

  /** A connect rotates the data-plane handle. Both operations must re-read the server lease. */
  private async updateLease(
    { sandbox, client, connection }: SessionSandbox & { client: E2B }, signal: AbortSignal, timeoutMs?: number,
  ): Promise<SandboxView> {
    const id = sandbox.sandboxId
    const previous = this.beginChange(connection, id)
    let resumed: Sandbox | undefined
    let written = false
    try {
      if (timeoutMs === undefined) {
        resumed = await client.Sandbox.connect(id, { signal })
        if (resumed.sandboxId !== id) throw new Error(PLUGIN_ID + ': unexpected sandbox ID')
      } else {
        await sandbox.setTimeout(timeoutMs, { signal })
      }
      written = true
      const raw = await (resumed ?? sandbox).getInfo({ signal })
      const result = view(raw)
      if (result.sandboxId !== id) throw new Error(PLUGIN_ID + ': unexpected sandbox ID')
      if ((await this.deployment(signal)).connection !== connection) {
        this.refresh(connection, id, null, previous)
        throw new Error(PLUGIN_ID + ': connection changed during lease update')
      }
      if (result.state === 'expired' || result.state === 'deleted') {
        this.refresh(connection, id, null, previous)
      } else if (result.state === 'paused' || (result.state === 'running' && Date.parse(result.endAt) > Date.now())) {
        this.refresh(connection, id, { ...result, startedAt: timestamp(raw.startedAt) }, previous, resumed)
      } else {
        throw new Error(PLUGIN_ID + ': unable to verify sandbox deadline')
      }
      return result
    } catch (error) {
      if (isMissingSandbox(error)) this.refresh(connection, id, null, previous)
      else if (written || signal.aborted || isNetworkFailure(error)) {
        // Keep the new handle for retries when only the verification request failed.
        this.refresh(connection, id, { state: 'unknown' }, previous, written ? resumed : undefined)
      } else {
        this.refresh(connection, id, {}, previous)
      }
      if (written && lifecycleError(error, false) === 'failed') {
        throw new LeaseCheckError('Could not verify the new sandbox state. Check sandbox info before retrying.')
      }
      throw error
    }
  }

  private async renew(
    sessionId: string, selected: SessionSandbox, action: Renewal, signal: AbortSignal, allowed: () => boolean,
  ): Promise<PanelResult> {
    if (!validMinutes(action.minutes)) return 'limit'
    const { sandboxId } = selected.info
    const latest = await this.getInfo(sandboxId, signal, selected.connection)
    const target = await this.resolveSelection(sessionId, signal)
    if (!allowed() || this.sessions.get(sessionId) !== selected || selected.info.state !== 'running'
      || latest.state !== 'running' || selected.info.endAt !== latest.endAt) return 'stale'
    const deadline = Date.parse(latest.endAt)
    if (!Number.isFinite(deadline)) return 'unverified'
    const timeoutMs = action.minutes * 60_000
    if (deadline > Date.now() + timeoutMs && action.shortenFrom !== latest.endAt) return 'shorten'
    signal.throwIfAborted()
    const verified = await this.updateLease(target, signal, timeoutMs)
    if (!allowed() || this.sessions.get(sessionId) !== selected || selected.info.endAt !== verified.endAt) return 'stale'
    return verified.state === 'running' && selected.info.state === 'running' && verified.endAt !== latest.endAt ? 'ok' : 'unverified'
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
      if (typeof action === 'object') {
        if (selected.info.state !== 'running' || action.kind !== 'renew') return 'stale'
        return await this.renew(sessionId, selected, action, signal, allowed)
      }
      if (action === 'resume') {
        if (selected.info.state !== 'paused') return 'stale'
        const result = await this.updateLease(target, signal)
        if (!allowed() || this.sessions.get(sessionId) !== selected) return 'stale'
        return result.state === 'running' && selected.sandbox !== target.sandbox ? 'ok' : 'failed'
      }
      if (action !== 'pause' && action !== 'destroy') return 'stale'
      const changed = await this.changeState(target, action, signal)
      return action === 'destroy' && !changed ? 'stale' : 'ok'
    } catch (error) {
      if (this.sessions.get(sessionId) !== selected || !allowed()) return 'stale'
      return signal.aborted ? 'network' : lifecycleError(error, typeof action === 'object')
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

  /** Authorize PTY access against the exact running panel selection. */
  async ptySelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal) {
    const selected = this.sessions.get(sessionId)
    if (!selected || selected.info.selectionId !== selectionId || selected.info.sandboxId !== sandboxId
      || selected.info.state !== 'running') return
    const lifetime = selected.ptyLifetime
    const target = await this.resolveSelection(sessionId, signal).catch(() => undefined)
    const check = () => !this.disposed && this.sessions.get(sessionId) === selected
      && selected.ptyLifetime === lifetime && !lifetime.signal.aborted
      && selected.info.selectionId === selectionId && selected.info.sandboxId === sandboxId && selected.info.state === 'running'
    if (!target || signal.aborted || !check()) return
    this.ptyPools.get(ptyPoolKey(sessionId, target.connection, sandboxId))?.provider.setSandbox(target.sandbox)
    return { pty: selected.pty, sandbox: target.sandbox, check, signal: lifetime.signal, redact: target.redact }
  }

  async ptyForAgent(agent: Agent, signal: AbortSignal) {
    const sessionId = String(agent.session.id)
    const selected = this.sessions.get(sessionId)
    if (!selected) throw new Error(PLUGIN_ID + ': no sandbox is selected; create or connect one first')
    const resolved = await this.selection(agent, signal)
    const sandboxId = selected.sandbox.sandboxId
    const selectionId = selected.info.selectionId!
    const state = await this.getInfo(sandboxId, signal, selected.connection)
    if (state.state !== 'running') throw new Error(PLUGIN_ID + ': sandbox must be running for PTY access')
    const current = this.sessions.get(sessionId)
    if (current !== selected) throw new Error(PLUGIN_ID + ': sandbox selection has changed')
    const lifetime = selected.ptyLifetime
    const check = () => !this.disposed && !signal.aborted && !lifetime.signal.aborted
      && this.sessions.get(sessionId) === selected && selected.ptyLifetime === lifetime
      && selected.info.selectionId === selectionId && selected.info.sandboxId === sandboxId && selected.info.state === 'running'
    if (!check()) throw new Error(PLUGIN_ID + ': sandbox selection has changed')
    this.ptyPools.get(ptyPoolKey(sessionId, resolved.connection, sandboxId))?.provider.setSandbox(selected.sandbox)
    return { sessionId, sandboxId, selectionId, pty: selected.pty, check, redact: resolved.redact,
      signal: AbortSignal.any([signal, lifetime.signal]) }
  }

  async backgroundSelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<BackgroundContext | undefined> {
    const selected = this.sessions.get(sessionId)
    if (selected?.info.selectionId !== selectionId || selected.info.sandboxId !== sandboxId) return
    const target = await this.resolveSelection(sessionId, signal).catch(() => undefined)
    if (!target || signal.aborted || this.sessions.get(sessionId) !== selected) return
    return this.backgroundContext(sessionId, selected)
  }

  async selectionForBackground(agent: Agent, signal: AbortSignal): Promise<BackgroundContext> {
    const selected = await this.selection(agent, signal)
    return this.backgroundContext(String(agent.session.id), selected)
  }

  async startBackground(
    agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal,
    callId: string, preview: string | undefined, options: StartBackgroundOptions,
  ): Promise<BackgroundTaskView> {
    const selected = await this.selection(agent, signal)
    const context = this.backgroundContext(String(agent.session.id), this.sessions.get(String(agent.session.id))!)
    try {
      return await this.backgroundTasks.start(context, callId, command, cwd, preview, options, signal)
    } catch (error) {
      throw selected.redact(error)
    }
  }

  async listBackground(agent: Agent, signal: AbortSignal): Promise<BackgroundTaskView[]> {
    const selected = await this.selection(agent, signal)
    const context = this.backgroundContext(String(agent.session.id), this.sessions.get(String(agent.session.id))!)
    try { return await this.backgroundTasks.list(context, signal) }
    catch (error) { throw selected.redact(error) }
  }

  async runBackgroundTool(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal,
    callId: string, preview: string | undefined, options: StartBackgroundOptions): Promise<BackgroundTaskView> {
    const selected = await this.selection(agent, signal)
    const context = this.backgroundContext(String(agent.session.id), this.sessions.get(String(agent.session.id))!)
    try { return await this.backgroundTasks.start(context, callId, command, cwd, preview, options, signal) }
    catch (error) { throw selected.redact(error) }
  }

  async sendBackgroundInput(id: string, input: unknown, sessionId: string, sandboxId: string, selectionId: string,
    signal: AbortSignal): Promise<PanelResult> {
    const context = await this.backgroundSelection(sessionId, sandboxId, selectionId, signal)
    if (!context) return 'stale'
    try { return await this.backgroundTasks.input(id, input, context, signal) }
    catch { return signal.aborted ? 'stale' : 'failed' }
  }

  async stopBackground(id: string, sessionId: string, sandboxId: string, selectionId: string,
    signal: AbortSignal): Promise<PanelResult> {
    const context = await this.backgroundSelection(sessionId, sandboxId, selectionId, signal)
    if (!context) return 'stale'
    return this.backgroundTasks.stop(id, context, signal).catch(() => signal.aborted ? 'stale' : 'failed')
  }

  /** Bind file work to the exact SDK handle, connection and running selection. */
  async fileSelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal) {
    const selected = this.sessions.get(sessionId)
    if (!selected || selected.info.selectionId !== selectionId || selected.info.sandboxId !== sandboxId
      || selected.info.state !== 'running') return
    const target = await this.resolveSelection(sessionId, signal).catch(() => undefined)
    if (!target || signal.aborted || this.sessions.get(sessionId) !== selected) return
    return {
      sandbox: target.sandbox,
      check: () => {
        signal.throwIfAborted()
        const current = this.sessions.get(sessionId)
        if (this.disposed || current !== selected || current.sandbox !== target.sandbox
          || current.info.selectionId !== selectionId || current.info.state !== 'running') {
          throw new Error('Sandbox selection changed. Refresh files.')
        }
      },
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
  async dispose(): Promise<void> {
    this.disposed = true
    for (const [sessionId, selected] of this.sessions) {
      clearTimeout(selected.timer)
      selected.ptyLifetime.abort()
      selected.pty.revoke(sessionId, selected.sandbox.sandboxId)
      for (const snapshot of selected.pty.list(sessionId, selected.sandbox.sandboxId)) {
        if (snapshot.connected || snapshot.state === 'connecting') void selected.pty.disconnect(snapshot).catch(() => undefined)
      }
    }
    await this.backgroundTasks.close(AbortSignal.timeout(30_000)).catch(() => {})
    for (const selected of this.sessions.values()) selected.commands.close()
    await Promise.allSettled(Array.from(this.ptyPools.values(), pool => pool.runtime.dispose()))
    this.ptyPools.clear()
    this.sessions.clear()
    this.management.clear()
    this.panel.dispose()
  }
}
