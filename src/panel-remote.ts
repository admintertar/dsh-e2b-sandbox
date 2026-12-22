/** Session-authorized, in-memory updates. No panel state enters the session log. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { PanelSnapshot, PanelState } from './panel.js'
import { panelDescriptors, panelService, type PanelAction, type PanelResult } from './panel-wire.js'
import type { SandboxListFilter } from './runtime/provisioning.js'
import type { SandboxView } from './runtime/metadata.js'
import type { VolumeMountPreset } from './volumes/types.js'
import type { SandboxRuntime } from './runtime.js'
import { PLUGIN_ID } from './plugin-id.js'
import { TaskController } from './tasks/panel-remote.js'
import { taskDescriptors } from './tasks/wire.js'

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

/** The Gateway checks session access for each method before dispatch. */
class PanelController extends TypertRemoteService {
  private readonly lifetime = new AbortController()

  constructor(ctx: Context, private readonly runtime: Pick<SandboxRuntime, 'panel' | 'manage' | 'listPage' | 'connectForSession' | 'createForSession'>
    & Partial<Pick<SandboxRuntime, 'mountVolumeForSession'>>) {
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
  async manage(sessionId: SessionId, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number | undefined, signal: AbortSignal): Promise<PanelResult> {
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(30_000)])
    return this.runtime.manage(sessionId, sandboxId, selectionId, action, timeoutMs ?? 0, lifetime, allowed)
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async list(sessionId: SessionId, filter: SandboxListFilter, signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(30_000)])
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) throw new Error('Session access denied')
    const page = await this.runtime.listPage(lifetime, filter)
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) throw new Error('Session access denied')
    return page
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async connect(sessionId: SessionId, sandboxId: string, signal: AbortSignal): Promise<SandboxView> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(60_000)])
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    if (!allowed()) throw new Error('Session access denied')
    return this.runtime.connectForSession(sessionId, sandboxId, lifetime, undefined, allowed)
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async create(sessionId: SessionId, signal: AbortSignal): Promise<SandboxView> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(180_000)])
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    if (!allowed()) throw new Error('Session access denied')
    return this.runtime.createForSession(sessionId, lifetime, allowed)
  }
  @Remote({ resources: { session: sessionId => sessionId } })
  async mountVolume(sessionId: SessionId, sandboxId: string, selectionId: string, mount: VolumeMountPreset,
    confirmNonEmpty: boolean, confirmationId: string | undefined, signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(120_000)])
    const allowed = () => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    if (!allowed()) throw new Error('Session access denied')
    if (!this.runtime.mountVolumeForSession) throw new Error('Volume mounting is unavailable on this Host')
    const state = await this.runtime.mountVolumeForSession(sessionId, sandboxId, selectionId, mount, lifetime, allowed, confirmNonEmpty, confirmationId)
    if (!allowed()) throw new Error('Session access denied')
    return { ok: state.status === 'mounted', state, ...(state.reason ? { error: state.reason } : {}) }
  }
}

/** Register the explicit descriptor even on packaged Hosts with source discovery disabled. */
export function servePanel(
  ctx: Context,
  runtime: Pick<SandboxRuntime, 'panel' | 'manage' | 'listPage' | 'connectForSession' | 'createForSession'>
    & Partial<Pick<SandboxRuntime, 'mountVolumeForSession' | 'tasks'>>,
): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PanelController(scope, runtime)
    if (runtime.tasks) new TaskController(scope, { panel: runtime.panel, tasks: runtime.tasks })
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: runtime.tasks ? [...panelDescriptors, ...taskDescriptors] : panelDescriptors,
      model: { services: [], events: [], objects: [] },
    })
  })
}
