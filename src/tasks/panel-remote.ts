import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { SandboxRuntime } from '../runtime.js'
import type { TaskAction, TaskListResult, TaskOutputFrame, TaskResult } from './types.js'
import { taskService } from './wire.js'

/** Check the Gateway grant and the selected generation even while an idle stream awaits new output. */
export class TaskController extends TypertRemoteService {
  private readonly lifetime = new AbortController()

  constructor(ctx: Context, private readonly runtime: Pick<SandboxRuntime, 'panel' | 'tasks'>) {
    super(ctx, taskService)
    ctx.effect(() => () => this.lifetime.abort(), 'E2B background task subscriptions')
  }

  private access(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal, stream = false) {
    const owner = new AbortController()
    const allowed = () => {
      const sandbox = this.runtime.panel.snapshot(sessionId).sandbox
      return sandbox?.sandboxId === sandboxId && sandbox.selectionId === selectionId && sandbox.state === 'running'
        && this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    }
    const lifetime = AbortSignal.any([signal, owner.signal, this.lifetime.signal, AbortSignal.timeout(stream ? 60_000 : 40_000)])
    if (!allowed()) throw new Error('Background task access denied or selection changed')
    const timer = setInterval(() => { if (!allowed()) owner.abort() }, 250).unref()
    const close = () => { clearInterval(timer); owner.abort() }
    lifetime.addEventListener('abort', () => clearInterval(timer), { once: true })
    return { lifetime, allowed, close }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async list(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<TaskListResult> {
    const access = this.access(sessionId, sandboxId, selectionId, signal)
    try {
      return await this.runtime.tasks.list(sessionId, access.lifetime, access.allowed)
    } finally { access.close() }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async manage(
    sessionId: SessionId, sandboxId: string, selectionId: string, taskRef: string, action: TaskAction,
    input: string, waitTimeoutMs: number, signal: AbortSignal,
  ): Promise<TaskResult> {
    const access = this.access(sessionId, sandboxId, selectionId, signal)
    try {
      return await this.runtime.tasks.manage(sessionId, taskRef, action, input, waitTimeoutMs, access.lifetime, access.allowed)
    } finally { access.close() }
  }

  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *watch(
    sessionId: SessionId, sandboxId: string, selectionId: string, taskRef: string, signal: AbortSignal,
  ): AsyncIterable<TaskOutputFrame> {
    const access = this.access(sessionId, sandboxId, selectionId, signal, true)
    try {
      for await (const frame of this.runtime.tasks.watch(sessionId, taskRef, access.lifetime, access.allowed)) {
        if (access.lifetime.aborted || !access.allowed()) return
        yield frame
      }
    } finally { access.close() }
  }
}
