/** Session, sandbox and PTY-authorized Remote methods for the terminal page. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { PtyControlLease, PtyRuntime, PtySnapshot, PtyTarget } from './pty-runtime.js'
import { encodeFrame, decodeBytes, type PtyOpenOptions, ptyDescriptors, ptyService, type PtyFrameWire, type PtyResult } from './pty-wire.js'
import type { SandboxRuntime } from './runtime.js'
import { PLUGIN_ID } from './plugin-id.js'

type PtyFacade = Pick<PtyRuntime, 'list' | 'create' | 'reconnect' | 'watch' | 'sendInput' | 'resize' | 'requestControl' | 'releaseControl' | 'disconnect' | 'close'>
type HostRuntime = Pick<SandboxRuntime, 'ptySelection'>
type Selection = { pty: PtyFacade; sandbox: unknown }
const target = (sessionId: string, sandboxId: string, ptyId: string): PtyTarget => ({ sessionId, sandboxId, ptyId })
const baseRemote = (Remote as any)({ resources: {
  session: (...args: unknown[]) => args[0],
  sandbox: (...args: unknown[]) => args[1],
} })
const ptyRemote = (Remote as any)({ resources: {
  session: (...args: unknown[]) => args[0],
  sandbox: (...args: unknown[]) => args[1],
  pty: (...args: unknown[]) => args[3],
} })
const ptyWatchRemote = (Remote as any)({ mode: 'stream', resources: {
  session: (...args: unknown[]) => args[0],
  sandbox: (...args: unknown[]) => args[1],
  pty: (...args: unknown[]) => args[3],
} })

class PtyController extends TypertRemoteService {
  private readonly lifetime = new AbortController()
  private readonly owners = new Map<string, string>()
  constructor(ctx: Context, private readonly runtime: HostRuntime) {
    super(ctx, ptyService)
    ctx.effect(() => () => this.lifetime.abort(), PLUGIN_ID + ': PTY streams')
  }
  private lifetimeOf(signal: AbortSignal): AbortSignal {
    const peer = this.ctx.invocation?.peer.signal
    return peer ? AbortSignal.any([signal, peer, this.lifetime.signal]) : AbortSignal.any([signal, this.lifetime.signal])
  }
  private allowed(sessionId: SessionId | string, sandboxId: string, ptyId?: string): boolean {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId as SessionId })) return false
    if (!this.ctx.remoteAccess.allows({ kind: 'sandbox', id: sandboxId })) return false
    return !ptyId || this.ctx.remoteAccess.allows({ kind: 'pty', id: ptyId })
  }
  private async selection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<Selection | undefined> {
    return this.runtime.ptySelection(sessionId, sandboxId, selectionId, this.lifetimeOf(signal)) as Promise<Selection | undefined>
  }

  @baseRemote
  async list(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<PtySnapshot[]> {
    if (!this.allowed(sessionId, sandboxId)) return []
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    return selected?.pty.list(sessionId, sandboxId) ?? []
  }
  @baseRemote
  async open(sessionId: SessionId, sandboxId: string, selectionId: string, options: PtyOpenOptions, signal: AbortSignal): Promise<PtySnapshot | undefined> {
    if (!this.allowed(sessionId, sandboxId)) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    return selected?.pty.create({ sessionId, sandboxId, ptyId: options.ptyId }, { ...options, signal })
  }
  @ptyRemote
  async reconnect(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<PtySnapshot | undefined> {
    if (!this.allowed(sessionId, sandboxId, ptyId)) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    return selected?.pty.reconnect(target(sessionId, sandboxId, ptyId), { signal })
  }
  @ptyWatchRemote
  async *watch(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): AsyncIterable<PtyFrameWire> {
    if (!this.allowed(sessionId, sandboxId, ptyId)) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    if (!selected) return
    const lifetime = this.lifetimeOf(signal)
    for await (const frame of selected.pty.watch(target(sessionId, sandboxId, ptyId), lifetime)) {
      if (lifetime.aborted || !this.allowed(sessionId, sandboxId, ptyId)) return
      yield encodeFrame(frame)
    }
  }
  @ptyRemote
  async input(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, control: PtyControlLease, data: string, signal: AbortSignal): Promise<PtyResult> {
    if (!this.allowed(sessionId, sandboxId, ptyId)) return 'denied'
    if (control.sessionId !== sessionId || control.sandboxId !== sandboxId || control.ptyId !== ptyId
      || this.owners.get(control.token) !== String(this.ctx.invocation?.peer.id ?? '')) return 'denied'
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    if (!selected) return 'stale'
    try { await selected.pty.sendInput(target(sessionId, sandboxId, ptyId), control, decodeBytes(data), this.lifetimeOf(signal)); return 'ok' } catch { return 'stale' }
  }
  @ptyRemote
  async resize(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, cols: number, rows: number, signal: AbortSignal): Promise<PtySnapshot | undefined> {
    if (!this.allowed(sessionId, sandboxId, ptyId)) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    try { return selected && await selected.pty.resize(target(sessionId, sandboxId, ptyId), cols, rows, this.lifetimeOf(signal)) } catch { return }
  }
  @ptyRemote
  async requestControl(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, source: 'agent' | 'user', signal: AbortSignal): Promise<PtyControlLease | undefined> {
    if (!this.allowed(sessionId, sandboxId, ptyId) || !['agent', 'user'].includes(source)) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    try {
      if (!selected) return
      const lease = selected.pty.requestControl(target(sessionId, sandboxId, ptyId), source)
      this.owners.set(lease.token, String(this.ctx.invocation?.peer.id ?? ''))
      return lease
    } catch { return }
  }
  @ptyRemote
  async releaseControl(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, control: PtyControlLease, signal: AbortSignal): Promise<PtyResult> {
    if (!this.allowed(sessionId, sandboxId, ptyId) || control.sessionId !== sessionId || control.sandboxId !== sandboxId || control.ptyId !== ptyId
      || this.owners.get(control.token) !== String(this.ctx.invocation?.peer.id ?? '')) return 'denied'
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    try { selected?.pty.releaseControl(target(sessionId, sandboxId, ptyId), control); this.owners.delete(control.token); return selected ? 'ok' : 'stale' } catch { return 'stale' }
  }
  @ptyRemote
  async disconnect(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<PtySnapshot | undefined> {
    if (!this.allowed(sessionId, sandboxId, ptyId)) return
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    return selected?.pty.disconnect(target(sessionId, sandboxId, ptyId))
  }
  @ptyRemote
  async close(sessionId: SessionId, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<PtyResult> {
    if (!this.allowed(sessionId, sandboxId, ptyId)) return 'denied'
    const selected = await this.selection(sessionId, sandboxId, selectionId, signal)
    try { if (!selected) return 'stale'; await selected.pty.close(target(sessionId, sandboxId, ptyId), this.lifetimeOf(signal)); return 'ok' } catch { return 'failed' }
  }
}

export function servePty(ctx: Context, runtime: HostRuntime): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PtyController(scope, runtime)
    scope.typert.register({ package: PLUGIN_ID, face: 'host', schemas: [], invocations: ptyDescriptors, model: { services: [], events: [], objects: [] } })
  })
}

