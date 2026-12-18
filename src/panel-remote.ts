/** Session-authorized, in-memory updates. No panel state enters the session log. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { PanelSnapshot, PanelState } from './panel.js'
import { panelDescriptor, panelService } from './panel-wire.js'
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

/** The Gateway checks access to the requested session before opening this stream. */
class PanelController extends TypertRemoteService {
  private readonly lifetime = new AbortController()

  constructor(ctx: Context, private readonly panel: PanelState) {
    super(ctx, panelService)
    ctx.effect(() => () => this.lifetime.abort(), 'E2B panel streams')
  }

  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *watch(sessionId: SessionId, signal: AbortSignal): AsyncIterable<PanelSnapshot> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    for await (const frame of panelStream(this.panel, sessionId, lifetime)) {
      // A grant may have been revoked since the Gateway opened the stream.
      if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return
      yield frame
    }
  }
}

/** Register the explicit descriptor even on packaged Hosts with source discovery disabled. */
export function servePanel(ctx: Context, panel: PanelState): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PanelController(scope, panel)
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: [panelDescriptor],
      model: { services: [], events: [], objects: [] },
    })
  })
}
