/** Session-authorized, in-memory updates. No panel state enters the session log. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { PanelSnapshot, PanelState } from './panel.js'
import { panelDescriptors, panelService, type PanelAction, type PanelResult, type PanelSnapshotInfo, type PanelSnapshotResult } from './panel-wire.js'
import type { SandboxRuntime } from './runtime.js'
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

/** The Gateway checks session access for each method before dispatch. */
class PanelController extends TypertRemoteService {
  private readonly lifetime = new AbortController()

  constructor(ctx: Context, private readonly runtime: Pick<SandboxRuntime,
    'panel' | 'manage' | 'listSnapshots' | 'createSnapshot' | 'createSnapshotCopies' | 'deleteSnapshot' | 'selectSnapshotCopy'>) {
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
  async snapshots(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<PanelSnapshotInfo[]> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return []
    return this.runtime.listSnapshots(sessionId, sandboxId, selectionId, signal)
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async createSnapshot(sessionId: SessionId, sandboxId: string, selectionId: string, name: string, signal: AbortSignal): Promise<PanelSnapshotResult> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return { status: 'denied' }
    try {
      const snapshot = await this.runtime.createSnapshot(sessionId, sandboxId, selectionId, name,
        AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(330_000)]))
      return { status: 'created', snapshot }
    } catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : String(error) } }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async createSnapshotCopies(sessionId: SessionId, snapshotId: string, signal: AbortSignal): Promise<PanelSnapshotResult> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return { status: 'denied' }
    try {
      const copies = await this.runtime.createSnapshotCopies(sessionId, snapshotId,
        AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(660_000)]))
      return { status: 'completed', copies }
    } catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : String(error) } }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async deleteSnapshot(sessionId: SessionId, snapshotId: string, name: string, signal: AbortSignal): Promise<PanelSnapshotResult> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return { status: 'denied' }
    try {
      const deleted = await this.runtime.deleteSnapshot(snapshotId, signal)
      return { status: deleted ? 'deleted' : 'missing', snapshot: { snapshotId, names: [name] } }
    } catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : String(error) } }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async selectSnapshotCopy(sessionId: SessionId, sandboxId: string, signal: AbortSignal): Promise<PanelSnapshotResult> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return { status: 'denied' }
    try {
      await this.runtime.selectSnapshotCopy(sessionId, sandboxId, signal)
      return { status: 'selected' }
    } catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : String(error) } }
  }
}

/** Register the explicit descriptor even on packaged Hosts with source discovery disabled. */
export function servePanel(ctx: Context, runtime: Pick<SandboxRuntime,
  'panel' | 'manage' | 'listSnapshots' | 'createSnapshot' | 'createSnapshotCopies' | 'deleteSnapshot' | 'selectSnapshotCopy'>): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PanelController(scope, runtime)
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: panelDescriptors,
      model: { services: [], events: [], objects: [] },
    })
  })
}
