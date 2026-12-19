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
      startedAt: '2026-01-01T00:00:00.000Z', apiUrl: config.apiUrl, domain: 'mock.test',
    })
    expect(selected()?.selectionId).toEqual(expect.any(String))
    expect(createBody).toMatchObject({ templateID: 'base', timeout: 300 })
    expect(createBody).not.toHaveProperty('autoPause')
    expect(createBody).not.toHaveProperty('autoResume')
    Object.assign(config, { onTimeout: 'pause', autoResume: true })
    await runtime.create(agent, undefined, signal)
    expect(createBody).toMatchObject({ autoPause: true, autoResume: { enabled: true }, timeout: 300 })
    expect(await runtime.pause(agent, signal)).toBe(true)
    expect(selected()?.state).toBe('paused')
    expect(await runtime.list(signal)).toMatchObject([{ state: 'paused' }])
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
      apiUrl: config.apiUrl, domain: 'mock.test',
    })
    config.apiUrl = 'http://127.0.0.1:' + addr.port
    config.domain = 'changed.mock.test'
    await runtime.connect(other, 'sb-test', signal)
    expect(runtime.panel.snapshot('other').sandbox).toMatchObject({
      sandboxId: 'sb-test', apiUrl: config.apiUrl, domain: 'changed.mock.test', provider: 'custom',
    })
    expect(JSON.stringify(runtime.panel.snapshot('other'))).not.toMatch(/local-test-key|x-api-key|trafficAccessToken/i)
    config.apiUrl = 'http://127.0.0.1:' + addr.port
    config.domain = 'mock.test'
    await runtime.connect(other, 'sb-test', signal)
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
    await vi.waitFor(() => expect(selected()).toMatchObject({ sandboxId: 'sb-test', state: 'expired' }), { timeout: 2000 })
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
    isConcurrencySafe?: (args: unknown) => boolean
    execute(args: { command: string }, context: unknown): Promise<unknown>
    output: { render(args: unknown, value: unknown): { text: string }[] }
  }
  const register = vi.fn((_tool: RegisteredTool) => () => {})
  const result = { exitCode: 1, stdout: '', stderr: '' }
  const ctx = { tools: { register }, effect: vi.fn() }
  registerTools(ctx as never, { run: async () => result } as never)
  const [command] = register.mock.calls.find(([tool]) => tool.name === 'e2b_run_command')!
  expect(command.isConcurrencySafe?.({ command: 'sleep 1', cwd: '/home/user' })).toBe(true)
  expect(command.isConcurrencySafe?.({ command: 'printf hi' })).toBe(true)
  expect(command.isConcurrencySafe?.({ command: 'sleep 1', cwd: 42 })).toBe(false)
  expect(command.isConcurrencySafe?.({ cwd: '/home/user' })).toBe(false)
  expect(command.isConcurrencySafe?.(null)).toBe(false)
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
