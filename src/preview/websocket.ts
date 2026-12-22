import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import type { Sandbox } from 'e2b'
import type { PreviewBinding } from './registry.js'
import type { PreviewService } from './remote.js'

/** Bridge one admitted browser socket to the selected task service. */
export function proxyPreviewWebSocket(options: {
  request: IncomingMessage
  socket: Duplex
  head: Buffer
  sandbox: Sandbox
  binding: PreviewBinding
  routePath: string
  preview: PreviewService
  signal: AbortSignal
  allowed: () => boolean
}): void {
  const { request, socket, head, sandbox, binding, routePath, preview, signal, allowed } = options
  const server = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 })
  server.handleUpgrade(request, socket, head, client => {
    let upstream: WebSocket | undefined
    let closed = false
    const close = (code = 1001, reason = 'preview closed') => {
      if (closed) return
      closed = true
      try { upstream?.close(code, reason) } catch { /* already closed */ }
      try { client.close(code, reason) } catch { /* already closed */ }
      server.close()
    }
    const validate = async () => {
      try {
        if (signal.aborted || !allowed()) return close(1008, 'preview denied')
        const state = await preview.ports(binding, signal, allowed)
        if (state.status !== 'running' || !state.portsVerified || !state.ports.some(item => item.port === binding.port && item.state === 'listening')) {
          return close(1013, 'service unavailable')
        }
        const host = sandbox.getHost(binding.port)
        const target = new URL(host.includes('://') ? host : 'https://' + host)
        target.pathname = routePath || '/'
        const headers: Record<string, string> = {}
        if (!binding.publicTraffic && sandbox.trafficAccessToken) headers['e2b-traffic-access-token'] = sandbox.trafficAccessToken
        upstream = new WebSocket(target, { headers, maxPayload: 2 * 1024 * 1024 })
        upstream.binaryType = 'arraybuffer'
        upstream.on('open', () => {
          if (closed) return close()
          client.on('message', data => { if (!closed && upstream?.readyState === WebSocket.OPEN) upstream.send(data) })
        })
        upstream.on('message', data => { if (!closed && client.readyState === WebSocket.OPEN) client.send(data) })
        upstream.on('close', (code, reason) => close(code, reason.toString()))
        upstream.on('error', () => close(1011, 'upstream error'))
      } catch { close(1011, 'preview unavailable') }
    }
    client.on('close', () => close())
    client.on('error', () => close(1011, 'client error'))
    signal.addEventListener('abort', () => close(), { once: true })
    void validate()
  })
}
