import { afterEach, describe, expect, it, vi } from 'vitest'
import { PreviewAuthorizationError, PreviewRegistry, type PreviewBinding } from '../src/preview/registry.ts'
import { previewResource } from '../src/preview/proxy.ts'

const binding: PreviewBinding = {
  sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', connection: 'connection',
  taskRef: 'b4a5d9aa-7db9-4b1d-9b56-4d8d81e7910c', port: 5173, publicTraffic: false,
}
const signal = new AbortController().signal

afterEach(() => vi.unstubAllGlobals())

function setup(ports = [{ port: 5173, state: 'listening' }], verified = true, status = 'running') {
  const registry = new PreviewRegistry()
  const route = registry.register(binding)
  const authority = {
    current: vi.fn(async () => binding),
    ports: vi.fn(async () => ({ status, ports, portsVerified: verified })),
  }
  const fetch = vi.fn(async () => new Response('<main>ready</main>', {
    status: 200, headers: { 'content-type': 'text/html', 'set-cookie': 'private=secret' },
  }))
  vi.stubGlobal('fetch', fetch)
  const sandbox = { getHost: vi.fn(() => 'https://5173-sandbox.example.test'), trafficAccessToken: 'host-secret' }
  const read = (path = '/index.html', currentBinding = binding) => previewResource({
    registry, authority, sandbox: sandbox as never, routeId: route.routeId, binding: currentBinding, path, search: '',
    request: new Request('http://dsh.invalid/preview/' + route.routeId + path, { headers: { cookie: 'dsh-session=x' } }),
    signal,
    allowed: () => true,
  })
  return { route, registry, authority, fetch, sandbox, read }
}

describe('Host task-port HTTP preview proxy', () => {
  it('adds the private traffic credential only to an authorized upstream request', async () => {
    const host = setup()
    const response = await host.read('/assets/app.js')
    expect(response.status).toBe(200)
    const body = await response.text()
    expect(body).toContain('ready')
    expect(host.fetch).toHaveBeenCalledOnce()
    const [target, init] = host.fetch.mock.calls[0]
    expect(String(target)).toBe('https://5173-sandbox.example.test/assets/app.js')
    const forwarded = new Headers((init as RequestInit).headers)
    expect(forwarded.get('e2b-traffic-access-token')).toBe('host-secret')
    expect(forwarded.has('cookie')).toBe(false)
    expect(response.headers.has('set-cookie')).toBe(false)
    expect(body).not.toContain('host-secret')
  })

  it('fails closed when the selected task no longer owns a listening port', async () => {
    const host = setup([{ port: 5173, state: 'unverified' }], false)
    const response = await host.read()
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'service_unavailable' })
    expect(host.fetch).not.toHaveBeenCalled()
  })

  it('distinguishes a stopped task and a sandbox that has expired', async () => {
    expect((await setup([], true, 'stopped').read()).status).toBe(410)
    const expired = await setup([], true, 'expired').read()
    expect(expired.status).toBe(410)
    expect(await expired.json()).toEqual({ error: 'sandbox_expired' })
  })

  it('distinguishes a revoked preview authorization from an unavailable service', async () => {
    const host = setup()
    host.authority.current.mockRejectedValueOnce(new Error('Preview authorization denied'))
    expect((await host.read()).status).toBe(503)
    host.authority.current.mockRejectedValueOnce(new PreviewAuthorizationError())
    const denied = await host.read()
    expect(denied.status).toBe(403)
    expect(await denied.json()).toEqual({ error: 'preview_denied' })
    expect(host.fetch).not.toHaveBeenCalled()
  })

  it('rejects a changed port binding, untrusted redirects and traversal paths', async () => {
    const host = setup()
    expect((await host.read('/%2e%2e/private')).status).toBe(400)
    expect(host.fetch).not.toHaveBeenCalled()
    expect((await host.read('/index.html', { ...binding, port: 8080 })).status).toBe(404)
    expect(host.fetch).not.toHaveBeenCalled()

    host.fetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://evil.invalid/' } }))
    const redirected = await host.read()
    expect(redirected.headers.has('location')).toBe(false)
  })
})
