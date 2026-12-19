/** Session, sandbox and PTY-authorized Remote methods for the terminal page. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Principal, RemoteAccessResource } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { PtyControlLease, PtyRuntime, PtySnapshot, PtyTarget } from './pty-runtime.js'
import { decodeBytes, encodeFrame, ptyDescriptors, ptyService, type PtyOpenOptions, type PtyRemoteLease, type PtyResult } from './pty-wire.js'
import type { SandboxRuntime } from './runtime.js'
import { PLUGIN_ID } from './plugin-id.js'

type PtyFacade = Pick<PtyRuntime, 'list' | 'create' | 'reconnect' | 'watch' | 'sendInput' | 'resize' | 'requestControl' | 'releaseControl' | 'releaseUserControlToAgent' | 'revokeControl' | 'disconnect' | 'close'>
type HostRuntime = Pick<SandboxRuntime, 'ptySelection'>
type Selection = { pty: PtyFacade; check: () => boolean; signal: AbortSignal }
interface ControlBinding {
  readonly key: string
  readonly target: PtyTarget
  readonly selectionId: string
  readonly peerId: string
  readonly peerSignal: AbortSignal
  readonly principal: Principal
  readonly selection: Selection
  readonly signal: AbortSignal
  readonly lease: PtyControlLease
  readonly abort: () => void
  timer?: NodeJS.Timeout
  active: boolean
}
const target = (sessionId: string, sandboxId: string, ptyId: string): PtyTarget => ({ sessionId, sandboxId, ptyId })
const publicSnapshot = (snapshot: PtySnapshot) => {
  const { pid: _pid, ...view } = snapshot
  return view
}
const baseRemote = (Remote as any)({ resources: {
  session: (sessionId: SessionId) => sessionId,
  sandbox: (_sessionId: SessionId, sandboxId: string) => sandboxId,
} })
const ptyRemote = (Remote as any)({ resources: {
  session: (sessionId: SessionId) => sessionId,
  sandbox: (_sessionId: SessionId, sandboxId: string) => sandboxId,
  pty: (_sessionId: SessionId, _sandboxId: string, _selectionId: string, ptyId: string) => ptyId,
} })
const ptyWatchRemote = (Remote as any)({ mode: 'stream', resources: {
  session: (sessionId: SessionId) => sessionId,
  sandbox: (_sessionId: SessionId, sandboxId: string) => sandboxId,
  pty: (_sessionId: SessionId, _sandboxId: string, _selectionId: string, ptyId: string) => ptyId,
} })

class PtyController extends TypertRemoteService {
  private readonly lifetime = new AbortController()
  private readonly controls = new Map<string, ControlBinding>()
  private readonly targets = new Map<string, ControlBinding>()

  constructor(ctx: Context, private readonly runtime: HostRuntime) {
    super(ctx, ptyService)
    ctx.effect(() => () => {
      this.lifetime.abort()
      for (const binding of this.controls.values()) this.retire(binding)
    }, PLUGIN_ID + ': PTY streams')
  }

  private invocation() {
    const invocation = this.ctx.invocation
    if (!invocation || invocation.peer.signal.aborted) throw new Error('PTY Peer is unavailable')
    return invocation
  }

  private lifetimeOf(signal: AbortSignal, selection?: Selection): AbortSignal {
    const signals = [signal, this.invocation().peer.signal, this.lifetime.signal]
    if (selection) signals.push(selection.signal)
    return AbortSignal.any(signals)
  }

  private resources(sessionId: string, sandboxId: string, ptyId?: string): RemoteAccessResource[] {
    const resources: RemoteAccessResource[] = [
      { kind: 'session', id: sessionId as SessionId },
      { kind: 'sandbox', id: sandboxId },
    ]
    if (ptyId) resources.push({ kind: 'pty', id: ptyId })
    return resources
  }

  private allowed(sessionId: string, sandboxId: string, ptyId: string | undefined, action: string): boolean {
    const invocation = this.ctx.invocation
    return !!invocation && !invocation.peer.signal.aborted
      && this.allowedFor(invocation.peer.principal, sessionId, sandboxId, ptyId, action)
  }

  private allowedFor(principal: Principal, sessionId: string, sandboxId: string, ptyId: string | undefined, action: string): boolean {
    return this.resources(sessionId, sandboxId, ptyId).every(resource => this.ctx.remoteAccess.decide({
      principal, action: `${ptyService}/${action}`, resources: [resource],
    }).kind === 'allow')
  }

  private valid(selection: Selection, signal: AbortSignal): boolean {
    return !signal.aborted && !selection.signal.aborted && selection.check()
  }

  private async selection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<Selection | undefined> {
    const lifetime = this.lifetimeOf(signal)
    const selected = await this.runtime.ptySelection(sessionId, sandboxId, selectionId, lifetime).catch(() => undefined)
    return selected && this.valid(selected, lifetime) ? selected : undefined
  }

  private retirePeerSelection(peerId: string, sessionId: string, sandboxId: string, selectionId: string): void {
    for (const binding of this.controls.values()) {
      if (binding.peerId === peerId && (binding.target.sessionId !== sessionId
        || binding.target.sandboxId !== sandboxId || binding.selectionId !== selectionId)) this.retire(binding)
    }
  }

  private current(binding: ControlBinding): boolean {
    if (!binding.active || !this.valid(binding.selection, binding.signal)
      || !this.allowedFor(binding.principal, binding.target.sessionId, binding.target.sandboxId, binding.target.ptyId, 'input')) return false
    return binding.selection.pty.list(binding.target.sessionId, binding.target.sandboxId)
      .some(item => item.ptyId === binding.target.ptyId && item.state === 'running')
  }

  private schedule(binding: ControlBinding): void {
    if (!binding.active) return
    binding.timer = setTimeout(() => {
      if (!this.current(binding)) this.retire(binding)
      else this.schedule(binding)
    }, 250).unref()
  }

  private bind(selection: Selection, lease: PtyControlLease, selectionId: string): PtyRemoteLease | undefined {
    const invocation = this.invocation()
    const peerId = String(invocation.peer.id)
    const signal = AbortSignal.any([invocation.peer.signal, selection.signal, this.lifetime.signal])
    const binding: ControlBinding = {
      key: JSON.stringify([peerId, lease.sessionId, lease.sandboxId, lease.ptyId]),
      target: target(lease.sessionId, lease.sandboxId, lease.ptyId),
      selectionId, peerId, peerSignal: invocation.peer.signal, principal: invocation.peer.principal,
      selection, signal, lease: { ...lease }, active: true, abort: () => this.retire(binding),
    }
    const old = this.targets.get(binding.key)
    if (old) this.retire(old)
    this.controls.set(lease.token, binding)
    this.targets.set(binding.key, binding)
    signal.addEventListener('abort', binding.abort, { once: true })
    if (signal.aborted) {
      this.retire(binding)
      return
    }
    this.schedule(binding)
    return { ...lease, source: 'user', selectionId }
  }

  private binding(control: PtyRemoteLease, sessionId: string, sandboxId: string, selectionId: string, ptyId: string): ControlBinding | undefined {
    const invocation = this.invocation()
    if (control.source !== 'user' || control.sessionId !== sessionId || control.sandboxId !== sandboxId || control.ptyId !== ptyId
      || control.selectionId !== selectionId || control.token.length === 0) return
    const binding = this.controls.get(control.token)
    if (!binding || !binding.active || binding.peerId !== String(invocation.peer.id) || binding.peerSignal !== invocation.peer.signal
      || binding.selectionId !== selectionId || binding.lease.generation !== control.generation || binding.lease.source !== control.source) return
    return binding
  }

  private retire(binding: ControlBinding, revoke = true): void {
    if (!binding.active) return
    binding.active = false
    clearTimeout(binding.timer)
    binding.signal.removeEventListener('abort', binding.abort)
    if (this.controls.get(binding.lease.token) === binding) this.controls.delete(binding.lease.token)
    if (this.targets.get(binding.key) === binding) this.targets.delete(binding.key)
    if (revoke) binding.selection.pty.revokeControl(binding.target, binding.lease)
  }

  private async authorizeTarget(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal, action: string): Promise<Selection | undefined> {
    this.retirePeerSelection(String(this.invocation().peer.id), sessionId, sandboxId, selectionId)
    if (!this.allowed(sessionId, sandboxId, ptyId, action)) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    if (!selected || !this.valid(selected, signal) || !this.allowed(sessionId, sandboxId, ptyId, action)) return
    return selected.pty.list(sessionId, sandboxId).some(item => item.ptyId === ptyId) ? selected : undefined
  }

  @baseRemote
  async list(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<ReturnType<typeof publicSnapshot>[]> {
    this.retirePeerSelection(String(this.invocation().peer.id), sessionId, sandboxId, selectionId)
    if (!this.allowed(sessionId, sandboxId, undefined, 'list')) return []
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    if (!selected) return []
    return selected.pty.list(sessionId, sandboxId).filter(item => this.allowed(sessionId, sandboxId, item.ptyId, 'list')).map(publicSnapshot)
  }

  @baseRemote
  async open(sessionId: SessionId, sandboxId: string, selectionId: string, options: PtyOpenOptions, signal: AbortSignal): Promise<ReturnType<typeof publicSnapshot> | undefined> {
    this.retirePeerSelection(String(this.invocation().peer.id), sessionId, sandboxId, selectionId)
    if (!this.allowed(sessionId, sandboxId, options.ptyId, 'open')) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    if (!selected || !this.allowed(sessionId, sandboxId, options.ptyId, 'open')) return
    const lifetime = this.lifetimeOf(signal, selected)
    try {
      const snapshot = await selected.pty.create({ sessionId, sandboxId, ...(options.ptyId ? { ptyId: options.ptyId } : {}) }, { ...options, signal: lifetime })
      if (this.valid(selected, lifetime) && this.allowed(sessionId, sandboxId, snapshot.ptyId, 'open')) return publicSnapshot(snapshot)
      await selected.pty.disconnect(target(sessionId, sandboxId, snapshot.ptyId)).catch(() => undefined)
    } catch { return }
  }

  @ptyRemote
  async reconnect(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<ReturnType<typeof publicSnapshot> | undefined> {
    const selected = await this.authorizeTarget(sessionId, sandboxId, selectionId, ptyId, signal, 'reconnect')
    if (!selected) return
    const lifetime = this.lifetimeOf(signal, selected)
    try {
      const snapshot = await selected.pty.reconnect(target(sessionId, sandboxId, ptyId), { signal: lifetime })
      if (this.valid(selected, lifetime) && this.allowed(sessionId, sandboxId, ptyId, 'reconnect')) return publicSnapshot(snapshot)
      await selected.pty.disconnect(target(sessionId, sandboxId, ptyId)).catch(() => undefined)
    } catch { return }
  }

  @ptyWatchRemote
  async *watch(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): AsyncIterable<ReturnType<typeof encodeFrame>> {
    const selected = await this.authorizeTarget(sessionId, sandboxId, selectionId, ptyId, signal, 'watch')
    if (!selected) return
    const invocation = this.invocation()
    const principal = invocation.peer.principal
    const authorization = new AbortController()
    const lifetime = AbortSignal.any([this.lifetimeOf(signal, selected), authorization.signal])
    const check = () => this.valid(selected, lifetime)
      && this.allowedFor(principal, sessionId, sandboxId, ptyId, 'watch')
      && selected.pty.list(sessionId, sandboxId).some(item => item.ptyId === ptyId)
    const guard = setInterval(() => { if (!check()) authorization.abort() }, 100).unref()
    try {
      for await (const frame of selected.pty.watch(target(sessionId, sandboxId, ptyId), lifetime)) {
        if (!check()) return
        yield encodeFrame(frame)
      }
    } catch {
      return
    } finally {
      clearInterval(guard)
    }
  }

  @ptyRemote
  async input(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, data: string, signal: AbortSignal): Promise<PtyResult> {
    const binding = this.binding(control, sessionId, sandboxId, selectionId, ptyId)
    if (!binding) return 'denied'
    if (!this.allowed(sessionId, sandboxId, ptyId, 'input')) { this.retire(binding); return 'denied' }
    const selected = await this.authorizeTarget(sessionId, sandboxId, selectionId, ptyId, signal, 'input')
    if (!selected || selected.pty !== binding.selection.pty || !this.current(binding)) { this.retire(binding); return 'stale' }
    const lifetime = this.lifetimeOf(signal, selected)
    try {
      await selected.pty.sendInput(binding.target, binding.lease, decodeBytes(data), lifetime)
      if (this.valid(selected, lifetime) && this.current(binding)) return 'ok'
    } catch { /* The same lease is retired before reporting a failed input. */ }
    this.retire(binding)
    return 'stale'
  }

  @ptyRemote
  async resize(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, cols: number, rows: number, signal: AbortSignal): Promise<ReturnType<typeof publicSnapshot> | undefined> {
    const binding = this.binding(control, sessionId, sandboxId, selectionId, ptyId)
    if (!binding) return
    if (!this.allowed(sessionId, sandboxId, ptyId, 'resize')) { this.retire(binding); return }
    const selected = await this.authorizeTarget(sessionId, sandboxId, selectionId, ptyId, signal, 'resize')
    if (!selected || selected.pty !== binding.selection.pty || !this.current(binding)) { this.retire(binding); return }
    const lifetime = this.lifetimeOf(signal, selected)
    try {
      const snapshot = await selected.pty.resize(binding.target, cols, rows, lifetime, binding.lease)
      if (this.valid(selected, lifetime) && this.current(binding) && this.allowed(sessionId, sandboxId, ptyId, 'resize')) return publicSnapshot(snapshot)
    } catch { return }
  }

  @ptyRemote
  async requestControl(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, source: 'user', signal: AbortSignal): Promise<PtyRemoteLease | undefined> {
    if (source !== 'user') return
    const selected = await this.authorizeTarget(sessionId, sandboxId, selectionId, ptyId, signal, 'requestControl')
    if (!selected || !this.allowed(sessionId, sandboxId, ptyId, 'input')) return
    try { return this.bind(selected, selected.pty.requestControl(target(sessionId, sandboxId, ptyId), 'user'), selectionId) }
    catch { return }
  }

  @ptyRemote
  async releaseControl(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, signal: AbortSignal): Promise<PtyResult> {
    const binding = this.binding(control, sessionId, sandboxId, selectionId, ptyId)
    if (!binding) return 'denied'
    if (!this.allowed(sessionId, sandboxId, ptyId, 'releaseControl')) { this.retire(binding); return 'denied' }
    let released = false
    try {
      const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
      if (!selected || selected.pty !== binding.selection.pty || !this.valid(selected, signal)
        || !this.allowed(sessionId, sandboxId, ptyId, 'releaseControl')) return 'stale'
      selected.pty.releaseControl(binding.target, binding.lease)
      released = true
      return 'ok'
    } catch {
      return 'stale'
    } finally {
      this.retire(binding, !released)
    }
  }

  @ptyRemote
  async returnControl(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, signal: AbortSignal): Promise<PtyResult> {
    const binding = this.binding(control, sessionId, sandboxId, selectionId, ptyId)
    if (!binding) return 'denied'
    if (!this.allowed(sessionId, sandboxId, ptyId, 'returnControl')) { this.retire(binding); return 'denied' }
    let returned = false
    try {
      const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
      if (!selected || selected.pty !== binding.selection.pty || !this.valid(selected, signal)
        || !this.allowed(sessionId, sandboxId, ptyId, 'returnControl')) return 'stale'
      selected.pty.releaseUserControlToAgent(binding.target, binding.lease)
      returned = true
      return 'ok'
    } catch {
      return 'stale'
    } finally {
      this.retire(binding, !returned)
    }
  }

  @ptyRemote
  async disconnect(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<ReturnType<typeof publicSnapshot> | undefined> {
    const selected = await this.authorizeTarget(sessionId, sandboxId, selectionId, ptyId, signal, 'disconnect')
    if (!selected) return
    this.revokeTarget(sessionId, sandboxId, ptyId)
    try {
      const snapshot = await selected.pty.disconnect(target(sessionId, sandboxId, ptyId))
      if (this.allowed(sessionId, sandboxId, ptyId, 'disconnect')) return publicSnapshot(snapshot)
    } catch { return }
  }

  @ptyRemote
  async close(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<PtyResult> {
    const selected = await this.authorizeTarget(sessionId, sandboxId, selectionId, ptyId, signal, 'close')
    if (!selected) return 'stale'
    this.revokeTarget(sessionId, sandboxId, ptyId)
    const lifetime = this.lifetimeOf(signal, selected)
    try {
      await selected.pty.close(target(sessionId, sandboxId, ptyId), lifetime)
      return this.valid(selected, lifetime) && this.allowed(sessionId, sandboxId, ptyId, 'close') ? 'ok' : 'stale'
    } catch { return 'failed' }
  }

  private revokeTarget(sessionId: string, sandboxId: string, ptyId: string): void {
    for (const binding of this.controls.values()) {
      if (binding.target.sessionId === sessionId && binding.target.sandboxId === sandboxId && binding.target.ptyId === ptyId) this.retire(binding)
    }
  }
}

export function servePty(ctx: Context, runtime: HostRuntime): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PtyController(scope, runtime)
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: ptyDescriptors,
      model: { services: [], events: [], objects: [] },
    })
  })
}
