/** Authorized, live code execution state for the DSH Client and tool cards. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { CodeInterpreterService } from './service.js'
import { codeDescriptors } from './wire.js'
import { PLUGIN_ID } from '../plugin-id.js'
import type { CodeAction } from './types.js'

class CodeController extends TypertRemoteService {
  private readonly lifetime = new AbortController()
  constructor(ctx: Context, private readonly service: CodeInterpreterService) {
    super(ctx, 'e2bCodeInterpreter')
    ctx.effect(() => () => this.lifetime.abort(), PLUGIN_ID + ': code interpreter streams')
  }

  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *watch(sessionId: SessionId, signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    const push = () => this.service.snapshot(String(sessionId), lifetime).catch(() => this.service.state.snapshot(String(sessionId), null))
    let changed = true
    let wake: (() => void) | undefined
    const notify = () => { changed = true; wake?.() }
    const unsubscribe = this.service.state.subscribe(String(sessionId), notify)
    lifetime.addEventListener('abort', notify, { once: true })
    let previousVersion = -1
    let previousTarget = ''
    try {
      while (!lifetime.aborted && allowed()) {
        if (!changed) await new Promise<void>(resolve => {
          const timer = setTimeout(() => { wake = undefined; resolve() }, 1000)
          wake = () => { clearTimeout(timer); resolve() }
        })
        wake = undefined
        if (lifetime.aborted || !allowed()) return
        changed = false
        const frame = await push()
        if (!frame) continue
        const target = frame.target ? frame.target.sandboxId + ':' + frame.target.selectionId : ''
        if (frame.version <= previousVersion && target === previousTarget) continue
        previousVersion = frame.version
        previousTarget = target
        yield frame
      }
    } finally {
      lifetime.removeEventListener('abort', notify)
      unsubscribe()
    }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async manage(sessionId: SessionId, sandboxId: string, selectionId: string, action: CodeAction, contextId: string | undefined, name: string | undefined, language: string | undefined, signal: AbortSignal) {
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    return this.service.manage(String(sessionId), { action, sandboxId, selectionId, contextId, name, language }, signal, allowed)
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async run(sessionId: SessionId, sandboxId: string, selectionId: string, contextId: string, code: string, executionId: string, artifacts: string[], signal: AbortSignal) {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) throw new Error('Session access denied.')
    return this.service.run(String(sessionId), { sandboxId, selectionId }, contextId, code, executionId, artifacts, signal)
  }
}

export function serveCode(ctx: Context, service: CodeInterpreterService): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new CodeController(scope, service)
    scope.typert.register({ package: PLUGIN_ID, face: 'host', schemas: [], invocations: [...codeDescriptors], model: { services: [], events: [], objects: [] } })
  })
}
