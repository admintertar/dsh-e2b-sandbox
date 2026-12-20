/** HTTP resource proxy for one Host-owned task and its currently verified port. */
import type { Sandbox } from 'e2b'
import { previewPath, PreviewAuthorizationError, PreviewRegistry, type PreviewBinding } from './registry.js'

export const previewBasePath = '/e2b/preview'

export interface PreviewAuthority {
  current(routeId: string, expected: PreviewBinding, signal: AbortSignal, allowed: () => boolean): Promise<PreviewBinding | undefined>
  ports(binding: PreviewBinding, signal: AbortSignal, allowed: () => boolean): Promise<{
    status: string
    ports: { port: number, state: string }[]
    portsVerified: boolean
  }>
}

const FORWARDED_REQUEST_HEADERS = new Set([
  'connection', 'content-length', 'cookie', 'host', 'origin', 'referer', 'transfer-encoding',
  'authorization', 'proxy-authorization', 'e2b-traffic-access-token',
])
const HOP_RESPONSE_HEADERS = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer',
  'transfer-encoding', 'upgrade', 'set-cookie', 'set-cookie2',
])

/** Every request revalidates its task process group before contacting the sandbox. */
export async function previewResource(options: {
  registry: PreviewRegistry
  authority: PreviewAuthority
  sandbox: Sandbox
  routeId: string
  binding: PreviewBinding
  path: string
  search: string
  request: Request
  signal: AbortSignal
  allowed: () => boolean
}): Promise<Response> {
  const { registry, authority, sandbox, routeId, binding, request, signal, allowed } = options
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD', 'cache-control': 'no-store' } })
  }
  let current: PreviewBinding | undefined
  try {
    current = await authority.current(routeId, binding, signal, allowed)
  } catch (error) {
    return error instanceof PreviewAuthorizationError ? unavailable(403, 'preview_denied') : unavailable(503, 'service_unavailable')
  }
  const route = current && registry.resolve(routeId, current)
  if (!route || !sameBinding(route.binding, binding) || binding.port !== route.binding.port) return unavailable(404, 'preview_closed')

  let task: Awaited<ReturnType<PreviewAuthority['ports']>>
  try {
    task = await authority.ports(route.binding, signal, allowed)
  } catch (error) {
    return error instanceof PreviewAuthorizationError ? unavailable(403, 'preview_denied') : unavailable(503, 'service_unavailable')
  }
  if (task.status === 'expired') return unavailable(410, 'sandbox_expired')
  if (task.status !== 'running') return unavailable(410, 'service_stopped')
  if (!task.portsVerified || !task.ports.some(port => port.port === binding.port && port.state === 'listening')) {
    return unavailable(503, 'service_unavailable')
  }

  const path = previewPath(routeId, options.path)
  if (!path) return unavailable(400, 'invalid_preview_path')
  const host = sandbox.getHost(binding.port)
  const target = new URL(host.includes('://') ? host : `https://${host}`)
  target.pathname = path
  target.search = options.search
  const headers = new Headers()
  for (const [name, value] of request.headers) if (!FORWARDED_REQUEST_HEADERS.has(name.toLowerCase())) headers.append(name, value)
  if (!binding.publicTraffic && sandbox.trafficAccessToken) {
    headers.set('e2b-traffic-access-token', sandbox.trafficAccessToken)
  }

  let upstream: Response
  try {
    upstream = await fetch(target, { method: request.method, headers, signal, redirect: 'manual' })
  } catch {
    return unavailable(503, 'service_unavailable')
  }
  const responseHeaders = new Headers()
  for (const [name, value] of upstream.headers) if (!HOP_RESPONSE_HEADERS.has(name.toLowerCase())) {
    if (name.toLowerCase() === 'location') {
      const location = safeRedirect(value, target, previewBasePath + '/' + routeId)
      if (location) responseHeaders.set(name, location)
    } else {
      responseHeaders.append(name, value)
    }
  }
  responseHeaders.set('cache-control', 'no-store')
  responseHeaders.set('access-control-allow-origin', 'null')
  responseHeaders.set('content-security-policy',
    "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'")
  return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers: responseHeaders })
}

function safeRedirect(location: string, upstream: URL, previewPrefix: string): string | undefined {
  try {
    const target = new URL(location, upstream)
    if (target.origin !== upstream.origin || target.username || target.password) return undefined
    return previewPrefix + target.pathname + target.search + target.hash
  } catch {
    return undefined
  }
}

function sameBinding(left: PreviewBinding, right: PreviewBinding): boolean {
  return left.sessionId === right.sessionId && left.sandboxId === right.sandboxId
    && left.selectionId === right.selectionId && left.connection === right.connection
    && left.taskRef === right.taskRef && left.port === right.port && left.publicTraffic === right.publicTraffic
}

function unavailable(status: number, reason: string): Response {
  return Response.json({ error: reason }, { status, headers: { 'cache-control': 'no-store' } })
}
