import { once } from 'node:events'
import { createServer } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { expect, it, vi } from 'vitest'
import { SandboxRuntime } from '../src/index.js'
import { registerTools } from '../src/tools.js'

it('routes the SDK lifecycle through the configured API, invalidates selections and cleans up failed creation', async () => {
  const info = {
    sandboxID: 'sb-test', templateID: 'base', state: 'running', envdVersion: '0.5.7',
    startedAt: '2026-01-01T00:00:00Z', endAt: new Date(Date.now() + 300_000).toISOString(),
  }
  const calls: string[] = []
  let failInfo = false
  let key = 'local-test-key'
  let createBody
  let timeoutBody
  const api = createServer(async (req, res) => {
    const route = req.method + ' ' + req.url?.split('?')[0]
    calls.push(route)
    res.setHeader('content-type', 'application/json')
    if (req.headers['x-api-key'] !== key) {
      res.writeHead(401).end(JSON.stringify({ code: 401, message: 'invalid credentials' }))
      return
    }
    if (route === 'POST /v2/sandboxes') {
      let body = ''
      for await (const chunk of req) body += chunk
      createBody = JSON.parse(body)
    }
    if (route === 'POST /sandboxes/sb-test/timeout') {
      let body = ''
      for await (const chunk of req) body += chunk
      timeoutBody = JSON.parse(body)
      info.endAt = new Date(Date.now() + timeoutBody.timeout * 1000).toISOString()
    }
    if (route === 'GET /sandboxes/sb-test' && failInfo) {
      res.writeHead(404).end(JSON.stringify({ code: 404, message: 'not found' }))
      return
    }
    if (route.endsWith('/pause')) info.state = 'paused'
    if (route.endsWith('/connect')) info.state = 'running'
    res.end(JSON.stringify(route === 'GET /v2/sandboxes' ? [info] : info))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  try {
    const addr = api.address()
    if (!addr || typeof addr === 'string') throw new Error('Missing test address')
    const config = {
      apiUrl: 'http://127.0.0.1:' + addr.port, domain: 'mock.test', apiKeyRef: 'E2B_TEST_KEY', template: 'base', timeoutMs: 300_000,
      timeoutAction: 'pause' as const, autoResume: true,
    }
    const ctx = new Context()
    ctx.provide('credentials', { resolve: async () => ({ value: key }) } as never)
    const runtime = new SandboxRuntime(ctx, () => config)
    const agent = { session: { id: 'test' } } as Agent
    const signal = new AbortController().signal
    await expect(runtime.create(agent, undefined, signal)).resolves.toMatchObject({ sandboxId: 'sb-test' })
    const selected = () => runtime.panel.snapshot('test').sandbox
    expect(selected()).toMatchObject({
      sandboxId: 'sb-test', templateId: 'base', state: 'running', provider: 'custom', endAt: info.endAt,
      startedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(selected()?.selectionId).toEqual(expect.any(String))
    const query = { kind: 'metrics' as const, range: { start: 1000, end: 2000 }, keyword: '' }
    const observe = (selection: string, allowed = true) => runtime.observe('test', 'sb-test', selection, query, signal, () => allowed)
    await expect(observe('stale')).rejects.toThrow(/selection changed/)
    await expect(observe(selected()!.selectionId!, false)).rejects.toThrow(/access/)
    await expect(observe(selected()!.selectionId!)).resolves.toMatchObject({ status: 'unsupported', sandboxId: 'sb-test' })
    expect(calls.some(route => route.includes('metrics'))).toBe(false)
    expect(createBody).toMatchObject({
      templateID: 'base', timeout: 300, autoPause: true, autoPauseMemory: true, autoResume: { enabled: true },
    })
    const renewed = await runtime.renew(agent, 120_000, signal)
    expect(renewed.endAt).toBe(info.endAt)
    expect(calls).toContain('POST /sandboxes/sb-test/timeout')
    expect(timeoutBody).toEqual({ timeout: 120 })
    expect(await runtime.pause(agent, signal)).toBe(true)
    expect(selected()?.state).toBe('paused')
    expect(await runtime.list(signal)).toMatchObject([{ state: 'paused' }])
    await expect(runtime.withSelected(agent, signal, async sandbox => {
      expect(sandbox.sandboxId).toBe('sb-test')
      info.state = 'running'
      throw new Error('file request failed after auto-resume')
    })).rejects.toThrow('file request failed after auto-resume')
    expect(selected()?.state).toBe('running')
    expect(await runtime.list(signal)).toMatchObject([{ state: 'running' }])
    expect(await runtime.resume(agent, signal)).toMatchObject({ state: 'running' })
    expect(await runtime.getInfo('sb-test', signal)).toMatchObject({ sandboxId: 'sb-test' })
    expect(selected()?.state).toBe('running')
    key = 'rotated-test-key'
    await expect(runtime.selected(agent, signal)).rejects.toThrow(/connection changed/)
    expect(selected()).toBeNull()
    await runtime.connect(agent, 'sb-test', signal)
    const originalApiUrl = config.apiUrl
    config.apiUrl = 'http://127.0.0.1:1'
    await expect(runtime.selected(agent, signal)).rejects.toThrow(/connection changed/)
    config.apiUrl = originalApiUrl
    await runtime.connect(agent, 'sb-test', signal)
    const other = { session: { id: 'other' } } as Agent
    expect(runtime.panel.snapshot('other').sandbox).toBeNull()
    await runtime.connect(other, 'sb-test', signal)
    expect(runtime.panel.snapshot('other').sandbox).toMatchObject({
      sandboxId: 'sb-test', templateId: 'base', state: 'running', provider: 'custom', endAt: info.endAt,
    })
    expect(await runtime.selected(agent, signal)).toBe(await runtime.selected(other, signal))
    await runtime.pause(agent, signal)
    await runtime.resume(agent, signal)
    expect(await runtime.selected(agent, signal)).toBe(await runtime.selected(other, signal))
    expect(await runtime.destroy(agent, signal)).toBe(true)
    expect(selected()).toBeNull()
    expect(runtime.panel.snapshot('other').sandbox).toBeNull()
    await runtime.connect(agent, 'sb-test', signal)
    key = 'different-key'
    ctx.emit('credentials/reference-updated', 'E2B_TEST_KEY' as never)
    await vi.waitFor(() => expect(selected()).toBeNull())
    await expect(runtime.selected(agent, signal)).rejects.toThrow(/no sandbox/)
    info.endAt = new Date(Date.now() + 350).toISOString()
    await runtime.connect(agent, 'sb-test', signal)
    expect(selected()?.state).toBe('running')
    failInfo = true
    await vi.waitFor(() => expect(selected()).toBeNull(), { timeout: 2000 })
    await expect(runtime.create(agent, undefined, signal)).rejects.toThrow(/not found/)
    expect(calls.filter(route => route === 'DELETE /sandboxes/sb-test')).toHaveLength(2)
    runtime.dispose()
  } finally {
    api.close()
    api.closeAllConnections()
  }
})

it.each(['AbortError', 'TimeoutError'])('propagates %s while a sandbox list request is pending', async reason => {
  let requestSeen!: () => void
  const seen = new Promise<void>(resolve => { requestSeen = resolve })
  // Keep the response pending until the SDK closes the request.
  const api = createServer(() => {
    requestSeen()
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  try {
    const addr = api.address()
    if (!addr || typeof addr === 'string') throw new Error('Missing test address')
    const ctx = new Context()
    ctx.provide('credentials', { resolve: async () => ({ value: 'cancel-key' }) } as never)
    const runtime = new SandboxRuntime(ctx, () => ({
      apiUrl: 'http://127.0.0.1:' + addr.port, domain: 'mock.test', apiKeyRef: 'E2B_TEST_KEY',
      template: 'base', timeoutMs: 300_000,
    }))
    const controller = new AbortController()
    const signal = reason === 'TimeoutError' ? AbortSignal.timeout(250) : controller.signal
    const pending = expect(runtime.list(signal)).rejects.toMatchObject({ name: reason })
    if (reason === 'AbortError') void seen.then(() => controller.abort())
    await Promise.all([seen, pending])
    runtime.dispose()
  } finally {
    api.close()
    api.closeAllConnections()
  }
})

it('keeps silent command failures visible in the command tool result', async () => {
  interface RegisteredTool {
    name: string
    execute(args: { command: string }, context: unknown): Promise<unknown>
    output: { render(args: unknown, value: unknown): { text: string }[] }
  }
  const register = vi.fn((_tool: RegisteredTool) => () => {})
  const result = { exitCode: 1, stdout: '', stderr: '' }
  const ctx = { tools: { register }, effect: vi.fn() }
  registerTools(ctx as never, { run: async () => result } as never)
  const [command] = register.mock.calls.find(([tool]) => tool.name === 'e2b_run_command')!
  const output = await command.execute({ command: 'false' }, { agent: {}, signal: new AbortController().signal })
  expect(JSON.parse(command.output.render({}, output)[0].text)).toEqual({ ...result, truncated: false })
})

it.each([403, 500])('rejects HTTP %i without exposing the API key or selecting the sandbox', async status => {
  const key = 'test-secret-api-key'
  const routes: string[] = []
  const api = createServer((req, res) => {
    routes.push(req.method + ' ' + req.url?.split('?')[0])
    res.setHeader('content-type', 'application/json')
    res.writeHead(status).end(JSON.stringify({ code: status, message: 'access denied for ' + req.headers['x-api-key'] }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  try {
    const addr = api.address()
    if (!addr || typeof addr === 'string') throw new Error('Missing test address')
    const ctx = new Context()
    ctx.provide('credentials', { resolve: async () => ({ value: key }) } as never)
    const runtime = new SandboxRuntime(ctx, () => ({
      apiUrl: 'http://127.0.0.1:' + addr.port, domain: 'mock.test', apiKeyRef: 'E2B_TEST_KEY',
      template: 'base', timeoutMs: 300_000,
    }))
    const agent = { session: { id: 'unauthorized' } } as Agent
    const signal = new AbortController().signal
    const error = await runtime.connect(agent, 'sb-test', signal).catch(value => value)
    expect(routes).toEqual(['POST /v2/sandboxes/sb-test/connect'])
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toContain(status + ': access denied for [redacted]')
    expect(error.stack).not.toContain(key)
    await expect(runtime.selected(agent, signal)).rejects.toThrow(/no sandbox/)
    runtime.dispose()
  } finally {
    api.close()
    api.closeAllConnections()
  }
})

it.each(['agent', 'panel'] as const)(
  'redacts a create follow-up error returned through the %s entry point and preserves the prior selection', async entryPoint => {
    const key = 'fake-host-api-key-for-create-follow-up-test'
    const routes: string[] = []
    const api = createServer((req, res) => {
      const route = req.method + ' ' + req.url?.split('?')[0]
      routes.push(route)
      res.setHeader('content-type', 'application/json')
      if (req.headers['x-api-key'] !== key) {
        res.writeHead(401).end(JSON.stringify({ code: 401, message: 'invalid credentials' }))
        return
      }
      if (route === 'GET /sandboxes/sb-created') {
        res.writeHead(403).end(JSON.stringify({
          code: 403, message: 'access denied for x-api-key ' + key,
        }))
        return
      }
      if (route === 'DELETE /sandboxes/sb-created') {
        res.end(JSON.stringify({ success: true }))
        return
      }
      const sandboxId = route.includes('sb-existing') ? 'sb-existing' : 'sb-created'
      res.end(JSON.stringify({
        sandboxID: sandboxId, templateID: 'base', state: 'running', envdVersion: '0.5.7',
        startedAt: '2026-01-01T00:00:00Z', endAt: '2026-01-01T00:05:00Z',
      }))
    })
    api.listen(0, '127.0.0.1')
    await once(api, 'listening')
    try {
      const addr = api.address()
      if (!addr || typeof addr === 'string') throw new Error('Missing test address')
      const ctx = new Context()
      ctx.provide('credentials', { resolve: async () => ({ value: key }) } as never)
      const runtime = new SandboxRuntime(ctx, () => ({
        apiUrl: 'http://127.0.0.1:' + addr.port, domain: 'mock.test', apiKeyRef: 'E2B_TEST_KEY',
        template: 'base', timeoutMs: 300_000,
      }))
      const agent = { session: { id: 'create-follow-up-' + entryPoint } } as Agent
      const signal = new AbortController().signal
      await runtime.connect(agent, 'sb-existing', signal)

      const error = await (entryPoint === 'agent'
        ? runtime.create(agent, undefined, signal)
        : runtime.createForSession(String(agent.session.id), signal)).catch(value => value)
      expect(error).toBeInstanceOf(Error)
      expect(error.name).toBe('unauthorized')
      expect(error.message).toContain('service authorization is missing or insufficient')
      expect(error.message).toContain('[redacted]')
      expect(error.message).not.toContain(key)
      expect(error.stack).not.toContain(key)
      expect(routes).toContain('DELETE /sandboxes/sb-created')
      expect(routes.filter(route => route === 'DELETE /sandboxes/sb-created')).toHaveLength(1)
      expect(runtime.panel.snapshot(String(agent.session.id)).sandbox?.sandboxId).toBe('sb-existing')
      runtime.dispose()
    } finally {
      api.close()
      api.closeAllConnections()
    }
  },
)

it('does not select a sandbox after the owning session is disposed in flight', async () => {
  const calls: string[] = []
  let releaseInfo!: () => void
  const infoReady = new Promise<void>(resolve => { releaseInfo = resolve })
  const api = createServer(async (req, res) => {
    const route = req.method + ' ' + req.url?.split('?')[0]
    calls.push(route)
    res.setHeader('content-type', 'application/json')
    if (route === 'GET /sandboxes/sb-test') await infoReady
    if (route === 'DELETE /sandboxes/sb-test') {
      res.end(JSON.stringify({ success: true }))
      return
    }
    res.end(JSON.stringify({
      sandboxID: 'sb-test', templateID: 'base', state: 'running', envdVersion: '0.5.7',
      startedAt: '2026-01-01T00:00:00Z', endAt: '2026-01-01T00:05:00Z',
    }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  try {
    const addr = api.address()
    if (!addr || typeof addr === 'string') throw new Error('Missing test address')
    const ctx = new Context()
    ctx.provide('credentials', { resolve: async () => ({ value: 'session-key' }) } as never)
    const runtime = new SandboxRuntime(ctx, () => ({
      apiUrl: 'http://127.0.0.1:' + addr.port, domain: 'mock.test', apiKeyRef: 'E2B_TEST_KEY',
      template: 'base', timeoutMs: 300_000,
    }))
    const agent = { session: { id: 'disposed-session' } } as Agent
    const pending = runtime.create(agent, undefined, new AbortController().signal)
    await vi.waitFor(() => expect(calls).toContain('GET /sandboxes/sb-test'))
    ctx.emit('session/disposed', agent.session)
    releaseInfo()
    await expect(pending).rejects.toThrow(/session was disposed/)
    expect(calls).toContain('DELETE /sandboxes/sb-test')
    await expect(runtime.selected(agent, new AbortController().signal)).rejects.toThrow(/no sandbox/)
    runtime.dispose()
  } finally {
    api.close()
    api.closeAllConnections()
  }
})
