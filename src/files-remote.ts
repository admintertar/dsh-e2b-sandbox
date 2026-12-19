/** Explicit Gateway file endpoints. Every invocation is scoped to the current session grant. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { SandboxRuntime } from './runtime.js'
import { BrowserUploads, mutateSandboxFile, readSandboxFile, watchSandboxDirectory, type FileAccess } from './files.js'
import { FileReturnStore } from './file-return.js'
import { filesDescriptors, filesService, type FileMutation, type FileTarget, type FileUpload } from './files-wire.js'
import { PLUGIN_ID } from './plugin-id.js'

type FilesRuntime = Pick<SandboxRuntime, 'fileSelection' | 'panel'>
class FilesController extends TypertRemoteService {
  private readonly lifetime = new AbortController()
  private readonly uploads = new BrowserUploads()
  private readonly returns: FileReturnStore
  constructor(ctx: Context, private readonly runtime: FilesRuntime) {
    super(ctx, filesService)
    this.returns = new FileReturnStore(ctx)
    ctx.effect(() => () => { this.lifetime.abort(); this.uploads.dispose(); this.returns.dispose() }, 'E2B files')
  }

  private async target(target: FileTarget, signal: AbortSignal) {
    const selected = await this.runtime.fileSelection(target.sessionId, target.sandboxId, target.selectionId, signal)
    if (!selected) throw new Error('Sandbox selection changed. Refresh files.')
    const check = () => {
      selected.check()
      if (!this.ctx.remoteAccess.allows({ kind: 'session', id: target.sessionId as SessionId })) throw new Error('Session access changed')
    }
    check()
    return { ...target, ...selected, check } satisfies FileAccess
  }

  @Remote({ mode: 'stream', resources: { session: (target: FileTarget) => target.sessionId as SessionId } })
  async *watch(target: FileTarget, path: string, signal: AbortSignal) {
    const owner = new AbortController()
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, owner.signal])
    const access = await this.target(target, lifetime)
    const off = this.runtime.panel.subscribe(target.sessionId, () => { try { access.check() } catch { owner.abort() } })
    const timer = setInterval(() => { try { access.check() } catch { owner.abort() } }, 1000)
    try { yield* watchSandboxDirectory(access, path, lifetime) }
    finally { clearInterval(timer); off(); owner.abort() }
  }

  @Remote({ resources: { session: (target: FileTarget) => target.sessionId as SessionId } })
  async read(target: FileTarget, path: string, preview: boolean, signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(90_000)])
    return readSandboxFile(await this.target(target, lifetime), path, preview, lifetime)
  }

  @Remote({ resources: { session: (target: FileTarget) => target.sessionId as SessionId } })
  async mutate(target: FileTarget, request: FileMutation, signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(30_000)])
    return mutateSandboxFile(await this.target(target, lifetime), request, lifetime)
  }

  @Remote({ resources: { session: (target: FileTarget) => target.sessionId as SessionId } })
  async upload(target: FileTarget, request: FileUpload, signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(180_000)])
    return this.uploads.upload(await this.target(target, lifetime), request, lifetime)
  }

  private async returnTarget(target: FileTarget, signal: AbortSignal) {
    const access = await this.target(target, signal)
    const session = this.ctx.sessions.get(target.sessionId as SessionId)
    if (!session) throw new Error('Session is unavailable')
    return { ...access, session, check: () => { access.check(); if (this.ctx.sessions.get(session.id) !== session) throw new Error('Session is unavailable') } }
  }

  @Remote({ resources: { session: (target: FileTarget) => target.sessionId as SessionId } })
  async compare(target: FileTarget, path: string, paths: string[], signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(180_000)])
    return this.returns.compare(await this.returnTarget(target, lifetime), path, paths, lifetime)
  }

  @Remote({ resources: { session: (target: FileTarget) => target.sessionId as SessionId } })
  async apply(target: FileTarget, scanId: string, paths: string[], overwritePaths: string[], signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(180_000)])
    return this.returns.apply(await this.returnTarget(target, lifetime), scanId, paths, overwritePaths, lifetime)
  }

  @Remote({ resources: { session: (target: FileTarget) => target.sessionId as SessionId } })
  async cancel(target: FileTarget, scanId: string, signal: AbortSignal) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    await this.target(target, lifetime)
    return this.returns.cancel(target.sessionId, scanId)
  }
}

export function serveFiles(ctx: Context, runtime: FilesRuntime): void {
  ctx.inject(['typert', 'remoteAccess', 'sessions'], scope => {
    new FilesController(scope, runtime)
    scope.typert.register({ package: PLUGIN_ID, face: 'host', schemas: [], invocations: filesDescriptors, model: { services: [], events: [], objects: [] } })
  })
}
