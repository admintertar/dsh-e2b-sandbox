/** Session-gated Remote service for PTY metadata, bytes and input leases. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import { ptyDescriptors, ptyService, type PtyDescriptor, type PtyFrame, type PtyLease, type PtyLeaseOwner, type PtyResult } from './pty-wire.js'
import { PLUGIN_ID } from './plugin-id.js'

export interface PtyRuntimeRemote {
  list(sessionId: string, signal: AbortSignal): Promise<readonly PtyDescriptor[]>
  create(sessionId: string, sandboxId: string, selectionId: string, cwd: string | undefined, cols: number, rows: number, signal: AbortSignal): Promise<PtyDescriptor>
  connect(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyDescriptor>
  watch(sessionId: string, ptyId: string, afterSequence: number, signal: AbortSignal): AsyncIterable<PtyFrame>
  acquireInput(sessionId: string, ptyId: string, owner: PtyLeaseOwner, takeover: boolean, signal: AbortSignal): Promise<PtyLease>
  releaseInput(sessionId: string, ptyId: string, token: string, signal: AbortSignal): Promise<PtyResult>
  sendInput(sessionId: string, ptyId: string, token: string, data: string, signal: AbortSignal): Promise<PtyResult>
  resize(sessionId: string, ptyId: string, cols: number, rows: number, signal: AbortSignal): Promise<PtyResult>
  kill(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyResult>
}

class PtyController extends TypertRemoteService {
  private readonly lifetime = new AbortController()
  constructor(ctx: Context, private readonly runtime: PtyRuntimeRemote) {
    super(ctx, ptyService)
    ctx.effect(() => () => this.lifetime.abort(), PLUGIN_ID + ': PTY streams')
  }
  private scope(sessionId: string, signal: AbortSignal): AbortSignal {
    return AbortSignal.any([signal, this.lifetime.signal])
  }
  private allowed(sessionId: SessionId): boolean {
    return this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async list(sessionId: SessionId, signal: AbortSignal): Promise<readonly PtyDescriptor[]> {
    return this.runtime.list(sessionId, this.scope(sessionId, signal))
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async create(sessionId: SessionId, sandboxId: string, selectionId: string, cwd: string | undefined, cols: number, rows: number, signal: AbortSignal): Promise<PtyDescriptor> {
    return this.runtime.create(sessionId, sandboxId, selectionId, cwd, cols, rows, this.scope(sessionId, signal))
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async connect(sessionId: SessionId, ptyId: string, signal: AbortSignal): Promise<PtyDescriptor> {
    return this.runtime.connect(sessionId, ptyId, this.scope(sessionId, signal))
  }
  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *watch(sessionId: SessionId, ptyId: string, afterSequence: number, signal: AbortSignal): AsyncIterable<PtyFrame> {
    const lifetime = this.scope(sessionId, signal)
    for await (const frame of this.runtime.watch(sessionId, ptyId, afterSequence, lifetime)) {
      if (lifetime.aborted || !this.allowed(sessionId)) return
      yield frame
    }
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async acquireInput(sessionId: SessionId, ptyId: string, owner: PtyLeaseOwner, takeover: boolean, signal: AbortSignal): Promise<PtyLease> {
    return this.runtime.acquireInput(sessionId, ptyId, owner, takeover, this.scope(sessionId, signal))
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async releaseInput(sessionId: SessionId, ptyId: string, token: string, signal: AbortSignal): Promise<PtyResult> {
    return this.runtime.releaseInput(sessionId, ptyId, token, this.scope(sessionId, signal))
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async sendInput(sessionId: SessionId, ptyId: string, token: string, data: string, signal: AbortSignal): Promise<PtyResult> {
    return this.runtime.sendInput(sessionId, ptyId, token, data, this.scope(sessionId, signal))
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async resize(sessionId: SessionId, ptyId: string, cols: number, rows: number, signal: AbortSignal): Promise<PtyResult> {
    return this.runtime.resize(sessionId, ptyId, cols, rows, this.scope(sessionId, signal))
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async kill(sessionId: SessionId, ptyId: string, signal: AbortSignal): Promise<PtyResult> {
    return this.runtime.kill(sessionId, ptyId, this.scope(sessionId, signal))
  }
}

export function servePty(
  ctx: Context, runtime: PtyRuntimeRemote, options: { readonly registerInvocations?: boolean } = {},
): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PtyController(scope, runtime)
    if (options.registerInvocations === false) return
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: ptyDescriptors,
      model: { services: [], events: [], objects: [] },
    })
  })
}
