/** Session-authorized, in-memory updates. No panel state enters the session log. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { PanelSnapshot, PanelState } from './panel.js'
import { panelDescriptors, panelService, type PanelAction, type PanelResult } from './panel-wire.js'
import type { SandboxRuntime } from './runtime.js'
import type { CommandSnapshot } from './command-output.js'
import type { CommandStore } from './commands.js'
import type { BackgroundTaskView } from './background-tasks.js'
import { PLUGIN_ID } from './plugin-id.js'

/** Keep only the latest full snapshot when a slow subscriber falls behind. */
export async function* panelStream(panel: PanelState, sessionId: string, signal: AbortSignal): AsyncGenerator<PanelSnapshot> {
  if (signal.aborted) return
  let dirty = true
  let wake: (() => void) | undefined
  const notify = () => {
    dirty = true
    wake?.()
  }
  const unsubscribe = panel.subscribe(sessionId, notify)
  signal.addEventListener('abort', notify, { once: true })
  try {
    while (!signal.aborted) {
      if (!dirty) await new Promise<void>(resolve => { wake = resolve })
      wake = undefined
      if (signal.aborted) return
      dirty = false
      yield panel.snapshot(sessionId)
    }
  } finally {
    signal.removeEventListener('abort', notify)
    unsubscribe()
  }
}

/** Coalesce bursts without queuing frames. Recheck idle viewers for revoked access. */
async function* outputStream(store: CommandStore, signal: AbortSignal, allowed: () => boolean) {
  let dirty = true
  let wake: (() => void) | undefined
  let timer: NodeJS.Timeout | undefined
  const notify = () => {
    dirty = true
    wake?.()
  }
  const unsubscribe = store.subscribe(notify)
  signal.addEventListener('abort', notify, { once: true })
  try {
    while (!signal.aborted && !store.closed && allowed()) {
      if (dirty) {
        dirty = false
        yield store.snapshot()
        if (signal.aborted || store.closed) break
        await new Promise<void>(resolve => { timer = setTimeout(resolve, 80) })
      } else {
        await new Promise<void>(resolve => {
          wake = resolve
          timer = setTimeout(resolve, 1000)
        })
        wake = undefined
        clearTimeout(timer)
      }
    }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', notify)
    unsubscribe()
  }
}

type PanelRuntime = Pick<SandboxRuntime, 'panel' | 'manage' | 'commandSelection' | 'backgroundSelection' | 'backgroundTasks' | 'sendBackgroundInput' | 'stopBackground'>

/** The Gateway checks session access for each method before dispatch. */
class PanelController extends TypertRemoteService {
  private readonly lifetime = new AbortController()

  constructor(ctx: Context, private readonly runtime: PanelRuntime) {
    super(ctx, panelService)
    ctx.effect(() => () => this.lifetime.abort(), 'E2B panel streams')
  }

  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *watch(sessionId: SessionId, signal: AbortSignal): AsyncIterable<PanelSnapshot> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    for await (const frame of panelStream(this.runtime.panel, sessionId, lifetime)) {
      // A grant may have been revoked since the Gateway opened the stream.
      if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return
      yield frame
    }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async manage(sessionId: SessionId, sandboxId: string, selectionId: string, action: PanelAction, signal: AbortSignal): Promise<PanelResult> {
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(30_000)])
    return this.runtime.manage(sessionId, sandboxId, selectionId, action, lifetime, allowed)
  }

  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *output(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal): AsyncIterable<CommandSnapshot> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    const target = await this.runtime.commandSelection(sessionId, sandboxId, selectionId, lifetime)
    if (!target) return
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    for await (const commands of outputStream(target.commands, lifetime, allowed)) {
      if (lifetime.aborted || target.commands.closed || !allowed()) return
      yield { sessionId, sandboxId, selectionId, commands }
    }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async stop(sessionId: SessionId, sandboxId: string, selectionId: string, id: string, signal: AbortSignal): Promise<PanelResult> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(15_000)])
    const target = await this.runtime.commandSelection(sessionId, sandboxId, selectionId, lifetime)
    if (!target || !this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return 'stale'
    return target.commands.stop(id, target.sandbox, lifetime)
  }

  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *tasks(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal): AsyncIterable<BackgroundTaskView[]> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    const target = await this.runtime.backgroundSelection(sessionId, sandboxId, selectionId, lifetime)
    if (!target) return
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    for await (const tasks of this.runtime.backgroundTasks.watch(target, lifetime)) {
      if (lifetime.aborted || !allowed() || !target.isCurrent()) return
      yield tasks
    }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async input(sessionId: SessionId, sandboxId: string, selectionId: string, id: string, value: string, signal: AbortSignal): Promise<PanelResult> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return 'stale'
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(15_000)])
    return this.runtime.sendBackgroundInput(id, value, sessionId, sandboxId, selectionId, lifetime)
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async stopTask(sessionId: SessionId, sandboxId: string, selectionId: string, id: string, signal: AbortSignal): Promise<PanelResult> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return 'stale'
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(15_000)])
    return this.runtime.stopBackground(id, sessionId, sandboxId, selectionId, lifetime)
  }
}

/** Register the explicit descriptor even on packaged Hosts with source discovery disabled. */
export function servePanel(ctx: Context, runtime: PanelRuntime): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PanelController(scope, runtime)
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: panelDescriptors,
      model: { services: [], events: [], objects: [] },
    })
  })
}
