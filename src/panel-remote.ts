/** Session-authorized, in-memory updates. No panel state enters the session log. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type { PanelSnapshot, PanelState } from './panel.js'
import { panelDescriptors, panelService, type PanelAction, type PanelResult } from './panel-wire.js'
import type { SandboxRuntime } from './runtime.js'
import { PLUGIN_ID } from './plugin-id.js'
import { listSandboxDirectory } from './files/browse.js'
import { FileTransfers, type FileAccess } from './files/transfer.js'
import { previewFile } from './files/preview.js'
import { changeFile } from './files/actions.js'
import { watchDirectory } from './files/watch.js'
import { withUploadLock, type UploadLocks } from './tools/locks.js'
import { fileError } from './files/errors.js'
import type { ChangeResult, Comparison, FileBrowseResult, FileChange, FileDownloadResult, FileNotice, FilePreview } from './files/types.js'

type PanelRuntime = Pick<SandboxRuntime, 'panel' | 'manage'>
  & Partial<Pick<SandboxRuntime, 'withSelected' | 'selected'>>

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

  private readonly transfers = new FileTransfers()

  constructor(ctx: Context, private readonly runtime: PanelRuntime, private readonly locks: UploadLocks) {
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
  async browseFiles(sessionId: SessionId, sandboxId: string, selectionId: string, path: string, signal: AbortSignal): Promise<FileBrowseResult> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(30_000)])
    const started = await this.fileSelection(sessionId, sandboxId, selectionId, lifetime)
    if ('error' in started) return { status: 'error', path, entries: [], error: started.error }
    try {
      const entries = await listSandboxDirectory(started.sandbox, path, lifetime)
      if (!await this.fileSelectionIsCurrent(sessionId, sandboxId, selectionId, started.sandbox, started.agent, lifetime)) {
        return { status: 'stale', path, entries: [], error: 'sandbox selection changed; refresh the file list' }
      }
      return { status: 'ok', path, entries }
    } catch (error) {
      return { status: 'error', path, entries: [], error: fileError(error) }
    }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async downloadFile(
    sessionId: SessionId, sandboxId: string, selectionId: string, path: string, destinationPath: string,
    overwriteVersion: string | undefined, signal: AbortSignal,
  ): Promise<FileDownloadResult> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(180_000)])
    const started = await this.fileSelection(sessionId, sandboxId, selectionId, lifetime)
    if ('error' in started) return { status: 'failed', sourcePath: path, message: started.error }
    try {
      return await this.transfers.download(started, path, destinationPath, overwriteVersion)
    } catch (error) {
      return { status: lifetime.aborted ? 'cancelled' : 'failed', sourcePath: path, message: fileError(error) }
    }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async previewFile(sessionId: SessionId, sandboxId: string, selectionId: string, path: string, signal: AbortSignal): Promise<FilePreview> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(30_000)])
    const access = await this.fileSelection(sessionId, sandboxId, selectionId, lifetime)
    if ('error' in access) return { kind: 'error', message: access.error }
    try {
      const result = await previewFile(access.sandbox, path, lifetime)
      if (!await access.current()) return { kind: 'error', message: 'sandbox selection changed' }
      return result
    } catch (error) { return { kind: 'error', message: fileError(error) } }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async changeFile(sessionId: SessionId, sandboxId: string, selectionId: string, change: FileChange, signal: AbortSignal): Promise<ChangeResult> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(180_000)])
    const access = await this.fileSelection(sessionId, sandboxId, selectionId, lifetime)
    if ('error' in access) return { status: 'error', message: access.error }
    try {
      const path = await withUploadLock(this.locks, sandboxId, () => changeFile(access, change))
      return { status: 'ok', message: path }
    } catch (error) { return { status: 'error', message: fileError(error) } }
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async compareFiles(sessionId: SessionId, sandboxId: string, selectionId: string, paths: string[], signal: AbortSignal): Promise<Comparison> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(180_000)])
    const access = await this.fileSelection(sessionId, sandboxId, selectionId, lifetime)
    const empty = { workspace: '', scanId: '', items: [] }
    if ('error' in access) return { ...empty, error: access.error }
    try { return await this.transfers.compare(access, paths) }
    catch (error) { return { ...empty, error: fileError(error) } }
  }

  @Remote({ mode: 'stream', resources: { session: sessionId => sessionId } })
  async *watchFiles(sessionId: SessionId, sandboxId: string, selectionId: string, path: string, signal: AbortSignal): AsyncIterable<FileNotice> {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    const access = await this.fileSelection(sessionId, sandboxId, selectionId, lifetime)
    if ('error' in access) return
    try {
      for await (const notice of watchDirectory(access.sandbox, path, lifetime)) {
        if (!await access.current()) return
        yield notice
      }
    } catch {
      if (!lifetime.aborted) yield 'disconnected'
    }
  }

  private async fileSelection(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<FileAccess | { error: string }> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return { error: 'session access denied' } as const
    const agent = this.ctx.agents.get(sessionId)
    const sessionKey = String(sessionId)
    const snapshot = this.runtime.panel.snapshot(sessionKey).sandbox
    if (!agent || !snapshot || snapshot.sandboxId !== sandboxId || snapshot.selectionId !== selectionId) {
      return { error: 'sandbox selection changed; refresh the file panel' } as const
    }
    if (snapshot.state !== 'running') {
      return { error: snapshot.state === 'paused' ? 'sandbox is paused' : 'sandbox is unavailable' } as const
    }
    if (!this.runtime.withSelected) return { error: 'sandbox file service is unavailable' } as const
    try {
      const sandbox = await this.runtime.withSelected(agent, signal, async selected => selected)
      if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
        || this.runtime.panel.snapshot(sessionKey).sandbox?.selectionId !== selectionId) {
        return { error: 'sandbox selection changed; refresh the file panel' } as const
      }
      return {
        ctx: this.ctx, agent, sandbox, selectionId, signal,
        current: () => this.fileSelectionIsCurrent(sessionId, sandboxId, selectionId, sandbox, agent, signal),
      }
    } catch (error) {
      return { error: fileError(error) } as const
    }
  }

  private async fileSelectionIsCurrent(
    sessionId: SessionId, sandboxId: string, selectionId: string,
    sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, agent: Agent, signal: AbortSignal,
  ): Promise<boolean> {
    if (!this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })) return false
    const current = this.runtime.panel.snapshot(sessionId).sandbox
    if (!current || current.sandboxId !== sandboxId || current.selectionId !== selectionId || current.state !== 'running') return false
    if (signal.aborted || this.ctx.agents.get(sessionId) !== agent || !this.runtime.selected) return false
    try { return await this.runtime.selected(agent, signal) === sandbox }
    catch { return false }
  }
}

/** Register the explicit descriptor even on packaged Hosts with source discovery disabled. */
export function servePanel(ctx: Context, runtime: PanelRuntime, locks: UploadLocks = new Map()): void {
  ctx.inject(['typert', 'remoteAccess', 'agents'], scope => {
    new PanelController(scope, runtime, locks)
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: panelDescriptors,
      model: { services: [], events: [], objects: [] },
    })
  })
}
