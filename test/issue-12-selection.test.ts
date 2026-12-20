import { once } from 'node:events'
import { createServer } from 'node:http'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { Context } from '@deepseek-ai/cordis'
import { expect, it } from 'vitest'
import { SandboxRuntime } from '../src/index.js'

it('keeps the previous selection and distinguishes missing sandboxes from denied access', async () => {
  const info = {
    sandboxID: 'sb-valid', templateID: 'base', state: 'running', envdVersion: '0.5.7',
    startedAt: '2026-01-01T00:00:00Z', endAt: new Date(Date.now() + 300_000).toISOString(),
  }
  const api = createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.url === '/v2/sandboxes/sb-missing/connect') {
      res.writeHead(404).end(JSON.stringify({ code: 404, message: 'sandbox not found' }))
      return
    }
    if (req.url === '/v2/sandboxes/sb-denied/connect') {
      res.writeHead(403).end(JSON.stringify({ code: 403, message: 'missing permission' }))
      return
    }
    res.end(JSON.stringify(info))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  try {
    const address = api.address()
    if (!address || typeof address === 'string') throw new Error('Missing test address')
    const ctx = new Context()
    ctx.provide('credentials', { resolve: async () => ({ value: 'issue-12-key' }) } as never)
    const config = {
      provider: 'custom' as const, apiUrl: 'http://127.0.0.1:' + address.port, domain: 'mock.test',
      apiKeyRef: 'E2B_TEST_KEY', template: 'base', timeoutMs: 300_000,
    }
    const runtime = new SandboxRuntime(ctx, () => config)
    const agent = { session: { id: 'session-12' } } as Agent
    const signal = new AbortController().signal
    await runtime.connect(agent, 'sb-valid', signal)
    await expect(runtime.connect(agent, 'sb-denied', signal)).rejects.toThrow(/missing or insufficient/)
    await expect(runtime.selected(agent, signal)).resolves.toMatchObject({ sandboxId: 'sb-valid' })
    await expect(runtime.connect(agent, 'sb-missing', signal)).rejects.toThrow(/^Paused sandbox sb-missing not found$/)
    await expect(runtime.selected(agent, signal)).resolves.toMatchObject({ sandboxId: 'sb-valid' })
    runtime.dispose()
  } finally {
    api.close()
    api.closeAllConnections()
  }
})
