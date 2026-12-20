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
import { SandboxProvisioning, type SandboxListFilter } from './runtime/provisioning.js'
import { SandboxNetworkPolicy, type NetworkPolicyDiff } from './runtime/network-policy.js'
import { serviceFailure } from './runtime/service-errors.js'
import { resolvePresetEnvironment } from './runtime/environment.js'
import { AliyunVolumeAdapter, VolumeMountError } from './volumes/aliyun.js'
import { VolumeMountStateStore } from './volumes/state.js'
import type { VolumeMountPreset, VolumeMountState } from './volumes/types.js'
import { validateVolumeMount } from './volumes/validation.js'
import { verifyVolumeAccess } from './volumes/verification.js'

type ActiveDeployment = Awaited<ReturnType<typeof resolveDeployment>>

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
  private readonly provisioning = new SandboxProvisioning({
    deployment: signal => this.deployment(signal),
    resolveEnvironment: (settings, signal) => resolvePresetEnvironment(this.ctx.credentials, settings.environment, signal),
    select: (...args) => this.select(...args),
    assertActive: signal => this.assertActive(signal),
    warnCleanup: sandboxId => this.ctx.logger.warn(`${PLUGIN_ID}: check cleanup of %s after incomplete creation`, sandboxId),
  })
  private readonly networkPolicy = new SandboxNetworkPolicy((agent, signal) => this.selection(agent, signal))
  private readonly volumeStates = new VolumeMountStateStore()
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

  async mountVolume(agent: Agent, mount: VolumeMountPreset, signal: AbortSignal, confirmed = false, confirmationId?: string): Promise<VolumeMountState> {
    const id = String(agent.session.id)
    const selected = await this.selection(agent, signal)
    return this.mountVolumeForSession(id, selected.sandbox.sandboxId, selected.info.selectionId ?? '', mount, signal,
      () => !this.disposedSessions.has(agent.session), confirmed, confirmationId)
  }

  async mountVolumeForSession(sessionId: string, sandboxId: string, selectionId: string, mount: VolumeMountPreset,
    signal: AbortSignal, allowed: () => boolean, confirmed = false, confirmationId?: string): Promise<VolumeMountState> {
    const selected = this.selections.get(sessionId)
    if (!selected || selected.sandbox.sandboxId !== sandboxId || selected.info.selectionId !== selectionId || !allowed()) {
      return { status: 'failed', reason: 'sandbox selection changed or session access was revoked', updatedAt: Date.now() }
    }
    let deployment: ActiveDeployment
    try { deployment = await this.deployment(signal) }
    catch (error) { return { status: 'failed', reason: error instanceof Error ? error.message : 'deployment is unavailable', updatedAt: Date.now() } }
    if (deployment.settings.provider !== 'aliyun' || deployment.connection !== selected.connection) {
      return { status: 'failed', reason: 'Alibaba volume mounting is unavailable for the active deployment', updatedAt: Date.now() }
    }
    const key = sessionId + ':' + sandboxId
    const previous = this.volumeStates.get(key)
    const mountRecord = { name: mount.name, path: mount.path, accessMode: mount.accessMode }
    if (previous?.requestApplied && previous.mount?.name === mount.name && previous.mount.path === mount.path) {
      if (!this.volumeStates.begin(key)) {
        return { status: 'failed', reason: 'another volume verification is already in progress for this sandbox', updatedAt: Date.now() }
      }
      try {
        const refreshed = await this.getInfo(sandboxId, signal, selected.connection)
        if (!refreshed.volumeMounts?.some(item => item.name === mount.name && item.path === mount.path)) {
          return this.volumeStates.failed(key, 'mount request succeeded but the service did not report the requested mount', true, mountRecord)
        }
      } catch (error) {
        return this.volumeStates.failed(key, 'mount request succeeded but mount metadata could not be verified: ' + deployment.redact(error).message, true, mountRecord)
      }
      return await this.verifyVolumeMount(selected.sandbox, mount, signal, key, true, deployment.redact)
    }
    let nonEmpty = false
    try {
      if (await selected.sandbox.files.exists(mount.path, { signal })) {
        nonEmpty = (await selected.sandbox.files.list(mount.path, { signal })).length > 0
      }
    } catch (error) {
      return this.volumeStates.failed(key, 'cannot inspect mount path: ' + deployment.redact(error).message)
    }
    const conflict = validateVolumeMount(mount, selected.info.volumeMounts ?? [], nonEmpty,
      confirmed && previous?.conflict?.confirmationId === confirmationId)
    if (conflict) return this.volumeStates.check(key, conflict)
    if (!this.volumeStates.begin(key)) {
      return { status: 'failed', reason: 'another volume mount is already in progress for this sandbox', updatedAt: Date.now() }
    }
    try {
      if (!allowed()) return this.volumeStates.failed(key, 'sandbox session access was revoked before mounting')
      const adapter = new AliyunVolumeAdapter({ request: async input => deployment.volumeRequest(input.path, input.body, input.signal) })
      await adapter.append(sandboxId, mount, signal)
      try {
        const refreshed = await this.getInfo(sandboxId, signal, selected.connection)
        if (!refreshed.volumeMounts?.some(item => item.name === mount.name && item.path === mount.path)) {
          return this.volumeStates.failed(key, 'mount request succeeded but the service did not report the requested mount', true, mountRecord)
        }
      }
      catch (error) {
        return this.volumeStates.failed(key, 'mount request succeeded but mount metadata could not be verified: ' + deployment.redact(error).message, true, mountRecord)
      }
      return await this.verifyVolumeMount(selected.sandbox, mount, signal, key, true, deployment.redact, mountRecord)
    } catch (error) {
      return this.volumeStates.failed(key, error instanceof VolumeMountError ? error.message : deployment.redact(error).message)
    }
  }

  private async verifyVolumeMount(sandbox: Sandbox, mount: VolumeMountPreset, signal: AbortSignal, key: string,
    requestApplied: boolean, redact: (error: unknown) => Error,
    record = { name: mount.name, path: mount.path, accessMode: mount.accessMode }): Promise<VolumeMountState> {
    try {
      await verifyVolumeAccess(sandbox, mount.path, mount.accessMode, mount.readProbePath, signal)
      return this.volumeStates.mounted(key, record, requestApplied)
    } catch (error) {
      return this.volumeStates.failed(key, 'mount request succeeded but access verification failed: ' + redact(error).message, requestApplied, record)
    }
  }

  async connect(agent: Agent, sandboxId: string, signal: AbortSignal): Promise<SandboxView> {
    return this.connectForSession(String(agent.session.id), sandboxId, signal, agent)
  }

  async connectForSession(sessionId: string, sandboxId: string, signal: AbortSignal, agent?: Agent,
    allowed: () => boolean = () => true): Promise<SandboxView> {
    const initial = await this.deployment(signal)
    const { connection } = initial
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
    this.networkPolicy.clear()
    this.selections.dispose()
    this.lifecycle.dispose()
    this.panel.dispose()
  }
}
