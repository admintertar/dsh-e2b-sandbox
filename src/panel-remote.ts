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
import type { SandboxRuntime } from './runtime.js'
import { PLUGIN_ID } from './plugin-id.js'
import { TaskController } from './tasks/panel-remote.js'
import { taskDescriptors } from './tasks/wire.js'
import { previewBasePath } from './preview/proxy.js'
import { PreviewAuthorizationError } from './preview/registry.js'
import { previewDescriptors } from './preview/wire.js'
import type { PreviewService } from './preview/remote.js'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { proxyPreviewWebSocket } from './preview/websocket.js'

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

  constructor(ctx: Context, private readonly runtime: Pick<SandboxRuntime, 'panel' | 'manage' | 'listPage' | 'connectForSession' | 'createForSession'>) {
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
}

/** Session-scoped preview RPCs and the Host HTTP carrier. */
class PreviewController extends TypertRemoteService {
  private readonly lifetime = new AbortController()
  private readonly disposeRoute?: () => void
  private readonly upgradeRoutes = new Map<string, () => void>()

  constructor(ctx: Context, private readonly runtime: Pick<SandboxRuntime, 'panel' | 'preview'>) {
    super(ctx, 'e2bSandboxPreview')
    ctx.effect(() => () => { this.lifetime.abort(); this.disposeRoute?.(); for (const dispose of this.upgradeRoutes.values()) dispose(); this.upgradeRoutes.clear() }, 'E2B preview routes')
    const webServer = (ctx as Context & { webServer?: { register: (route: unknown) => () => void, registerUpgrade: (route: unknown) => () => void } }).webServer
    if (webServer) this.disposeRoute = webServer.register({
      kind: 'prefix', path: previewBasePath, auth: 'required',
      handler: (request: IncomingMessage, response: ServerResponse) => this.handle(request, response),
    })
  }

  private access(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal) {
    const allowed = () => {
      const sandbox = this.runtime.panel.snapshot(sessionId).sandbox
      return sandbox?.sandboxId === sandboxId && sandbox.selectionId === selectionId && sandbox.state === 'running'
        && this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId })
    }
    if (!allowed()) throw new Error('Preview access denied or selection changed')
    return allowed
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async list(sessionId: SessionId, sandboxId: string, selectionId: string, signal: AbortSignal) {
    const allowed = this.access(sessionId, sandboxId, selectionId, signal)
    return this.runtime.preview.list(sessionId, sandboxId, selectionId, signal, allowed)
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async open(sessionId: SessionId, sandboxId: string, selectionId: string, taskRef: string, port: number, signal: AbortSignal) {
    const allowed = this.access(sessionId, sandboxId, selectionId, signal)
    const snapshot = await this.runtime.preview.register(sessionId, sandboxId, selectionId, taskRef, port, signal, allowed)
    const webServer = (this.ctx as Context & { webServer?: { registerUpgrade: (route: unknown) => () => void } }).webServer
    if (webServer && snapshot.routeId && !this.upgradeRoutes.has(snapshot.routeId)) {
      const register = (path: string, upstreamPath: string) => webServer.registerUpgrade({
        path, auth: 'required', handler: (request: IncomingMessage, socket: Duplex, head: Buffer) => {
          const binding = this.runtime.preview.binding(snapshot.routeId)
          if (!binding) { socket.destroy(); return }
          void this.runtime.preview.current(snapshot.routeId, binding, signal, allowed).then(async current => {
            if (!current) { socket.destroy(); return }
            const sandbox = await this.runtime.preview.sandbox(current, signal, allowed)
            proxyPreviewWebSocket({ request, socket, head, sandbox, binding: current,
              routePath: upstreamPath, preview: this.runtime.preview, signal, allowed })
          }).catch(() => socket.destroy())
        },
      })
      const disposers = [register(previewBasePath + '/' + snapshot.routeId, '/'), register(previewBasePath + '/' + snapshot.routeId + '/ws', '/ws')]
      this.upgradeRoutes.set(snapshot.routeId, () => disposers.forEach(dispose => dispose()))
    }
    return snapshot
  }

  @Remote({ resources: { session: sessionId => sessionId } })
  async close(sessionId: SessionId, sandboxId: string, selectionId: string, routeId: string, signal: AbortSignal) {
    const allowed = this.access(sessionId, sandboxId, selectionId, signal)
    if (!allowed()) throw new Error('Preview access denied')
    return this.runtime.preview.close(routeId, sessionId, selectionId)
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const raw = request.url ?? '/'
    const prefix = previewBasePath + '/'
    if (!raw.startsWith(prefix)) { response.writeHead(404).end(); return }
    const rest = raw.slice(prefix.length)
    const slash = rest.indexOf('/')
    const routeId = slash < 0 ? rest : rest.slice(0, slash)
    const path = slash < 0 ? '/' : rest.slice(slash)
    const url = new URL(raw, 'http://preview.invalid')
    const binding = this.runtime.preview.binding(routeId)
    if (!binding || !this.ctx.remoteAccess.allows({ kind: 'session', id: binding.sessionId as SessionId })) {
      response.writeHead(404, { 'cache-control': 'no-store' }).end(); return
    }
    const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(30_000)])
    try {
      const requestHeaders = new Headers()
      for (const [name, value] of Object.entries(request.headers)) {
        if (typeof value === 'string') requestHeaders.set(name, value)
        else if (Array.isArray(value)) requestHeaders.set(name, value.join(', '))
      }
      const result = await this.runtime.preview.http(routeId, new Request(url, { method: request.method, headers: requestHeaders }), path, url.search, signal,
        () => this.ctx.remoteAccess.allows({ kind: 'session', id: binding.sessionId as SessionId }))
      response.writeHead(result.status, Object.fromEntries(result.headers))
      response.end(Buffer.from(await result.arrayBuffer()))
    } catch (error) {
      const status = error instanceof PreviewAuthorizationError ? 403 : 503
      response.writeHead(status, { 'cache-control': 'no-store' }).end()
    }
  }
}

/** Register the explicit descriptor even on packaged Hosts with source discovery disabled. */
export function servePanel(
  ctx: Context,
  runtime: Pick<SandboxRuntime, 'panel' | 'manage' | 'listPage' | 'connectForSession' | 'createForSession'>
    & Partial<Pick<SandboxRuntime, 'tasks' | 'preview'>>,
): void {
  ctx.inject(['typert', 'remoteAccess'], scope => {
    new PanelController(scope, runtime)
    if (runtime.tasks) new TaskController(scope, { panel: runtime.panel, tasks: runtime.tasks })
    if (runtime.preview) new PreviewController(scope, { panel: runtime.panel, preview: runtime.preview })
    scope.typert.register({
      package: PLUGIN_ID, face: 'host', schemas: [], invocations: [
        ...panelDescriptors, ...(runtime.tasks ? taskDescriptors : []), ...(runtime.preview ? previewDescriptors : []),
      ],
      model: { services: [], events: [], objects: [] },
    })
  })
}
