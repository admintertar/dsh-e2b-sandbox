import { once } from 'node:events'
import { createServer } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { expect, it, vi } from 'vitest'
import { SandboxRuntime } from '../src/index.js'
import { registerTools } from '../src/tools.js'

/** Exercise the real SDK and tool wrappers against two independent local sandboxes. */
async function fixture() {
  const states = new Map([['A', 'running'], ['B', 'running']])
  const service = { denyConnect: false, denyPause: false, key: 'test-only', delayInfo: undefined as Promise<void> | undefined }
  const routes: string[] = []
  const api = createServer(async (req, res) => {
    const path = req.url!.split('?')[0]
    routes.push(req.method + ' ' + path)
    const id = path.match(/sandboxes\/([AB])/)?.[1] ?? 'A'
    res.setHeader('content-type', 'application/json')
    if ((service.denyConnect && path.endsWith('/connect')) || (service.denyPause && path.endsWith('/pause'))) {
      res.writeHead(403).end(JSON.stringify({ code: 403, message: 'rejected' }))
      return
    }
    if (path.endsWith('/pause')) states.set(id, 'paused')
    if (path.endsWith('/connect')) states.set(id, 'running')
    const response = {
      sandboxID: id, templateID: 'base', state: states.get(id), envdVersion: '0.5.7',
      startedAt: new Date().toISOString(), endAt: new Date(Date.now() + 300_000).toISOString(),
    }
    if (req.method === 'GET' && id === 'A') await service.delayInfo
    res.end(JSON.stringify(response))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const addr = api.address()
  if (!addr || typeof addr === 'string') throw new Error('Missing test address')
  const ctx = new Context()
  ctx.provide('credentials', { resolve: async () => service.key ? { value: service.key } : undefined } as never)
  const runtime = new SandboxRuntime(ctx, () => ({
    apiUrl: 'http://127.0.0.1:' + addr.port, domain: 'mock.test', apiKeyRef: 'E2B_TEST_KEY', template: 'base', timeoutMs: 300_000,
  }))
  type Tool = { name: string, execute(args: unknown, context: unknown): Promise<unknown> }
  const register = vi.fn((_tool: Tool) => () => {})
  registerTools({ tools: { register }, effect: vi.fn() } as never, runtime)
  const signal = new AbortController().signal
  function session(id: string) {
    const agent = { session: { id } } as Agent
    return {
      snapshot: () => runtime.panel.snapshot(id),
      selected: () => runtime.selected(agent, signal),
      call(name: string, args = {}) {
        const [tool] = register.mock.calls.find(([tool]) => tool.name === 'e2b_' + name)!
        return tool.execute(args, { agent, signal })
      },
    }
  }
  return {
    first: session('first'), second: session('second'), service, routes,
    dispose() {
      runtime.dispose()
      api.close()
      api.closeAllConnections()
    },
  }
}

it('retains A through a failed B connection and tracks lifecycle changes in sessions sharing B', async () => {
  const { first, second, service, routes, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    await second.call('connect_sandbox', { sandbox_id: 'B' })
    await first.call('get_sandbox_info', { sandbox_id: 'B' })
    expect(first.snapshot().sandbox?.sandboxId).toBe('A')
    expect(second.snapshot().sandbox?.sandboxId).toBe('B')
    service.denyConnect = true
    await expect(first.call('connect_sandbox', { sandbox_id: 'B' })).rejects.toThrow(/rejected/)
    expect(first.snapshot().sandbox?.sandboxId).toBe('A')
    service.denyConnect = false
    await first.call('connect_sandbox', { sandbox_id: 'B' })
    const sandbox = await first.selected()
    const run = vi.spyOn(sandbox.commands, 'run').mockResolvedValue({ exitCode: 0, stdout: '', stderr: '' })
    await first.call('run_command', { command: 'echo test' })
    expect(sandbox.sandboxId).toBe('B')
    expect(run).toHaveBeenCalledOnce()
    service.denyPause = true
    await expect(first.call('pause_sandbox')).rejects.toThrow(/rejected/)
    expect(first.snapshot()).toMatchObject({ sandbox: { sandboxId: 'B', state: 'running' }, activities: [{ status: 'failed' }] })
    service.denyPause = false
    await first.call('pause_sandbox')
    expect(second.snapshot().sandbox?.state).toBe('paused')
    await first.call('resume_sandbox')
    expect(second.snapshot().sandbox?.state).toBe('running')
    await first.call('destroy_sandbox')
    expect(first.snapshot().sandbox).toBeNull()
    expect(second.snapshot().sandbox).toBeNull()
    expect(routes.filter(route => route.startsWith('DELETE'))).toEqual(['DELETE /sandboxes/B'])
    await first.call('connect_sandbox', { sandbox_id: 'A' })
    expect(first.snapshot().sandbox?.sandboxId).toBe('A')
  } finally { dispose() }
})

it('updates shared A when a delayed resume finishes after the initiating session switched to B', async () => {
  const { first, second, service, routes, dispose } = await fixture()
  const delay = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    await second.call('connect_sandbox', { sandbox_id: 'A' })
    await first.call('pause_sandbox')
    expect(second.snapshot().sandbox?.state).toBe('paused')
    service.delayInfo = delay.promise
    const pending = first.call('resume_sandbox')
    await vi.waitFor(() => expect(routes.filter(route => route === 'GET /sandboxes/A')).toHaveLength(3))
    await first.call('connect_sandbox', { sandbox_id: 'B' })
    delay.resolve()
    await pending
    expect(first.snapshot().sandbox?.sandboxId).toBe('B')
    expect(second.snapshot().sandbox).toMatchObject({ sandboxId: 'A', state: 'running' })
  } finally { delay.resolve(); dispose() }
})

it('keeps a newer pause when an older resume response arrives late', async () => {
  const { first, second, service, routes, dispose } = await fixture()
  const delay = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    await second.call('connect_sandbox', { sandbox_id: 'A' })
    await first.call('pause_sandbox')
    service.delayInfo = delay.promise
    const pending = first.call('resume_sandbox')
    await vi.waitFor(() => expect(routes.filter(route => route === 'GET /sandboxes/A')).toHaveLength(3))
    await second.call('pause_sandbox')
    delay.resolve()
    await pending
    expect(first.snapshot().sandbox?.state).toBe('paused')
    expect(second.snapshot().sandbox?.state).toBe('paused')
  } finally { delay.resolve(); dispose() }
})

it('forgets an expired credential when a tool resolves it before the change event arrives', async () => {
  const { first, service, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    service.key = ''
    await expect(first.selected()).rejects.toThrow(/configure the API key/)
    expect(first.snapshot().sandbox).toBeNull()
  } finally { dispose() }
})
