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
  const service = {
    denyConnect: false, denyPause: false, key: 'test-only',
    delayInfo: undefined as Promise<void> | undefined,
    delayPause: undefined as Promise<void> | undefined,
    delayCredentials: undefined as Promise<void> | undefined,
    startedAt: new Date().toISOString() as string | undefined,
    endAt: new Date(Date.now() + 300_000).toISOString(),
    infoFailure: undefined as number | 'disconnect' | undefined,
  }
  const routes: string[] = []
  const api = createServer(async (req, res) => {
    const path = req.url!.split('?')[0]
    routes.push(req.method + ' ' + path)
    const id = path.match(/sandboxes\/([AB])/)?.[1] ?? 'A'
    res.setHeader('content-type', 'application/json')
    if (req.method === 'GET' && service.infoFailure) {
      if (service.infoFailure === 'disconnect') res.destroy()
      else res.writeHead(service.infoFailure).end(JSON.stringify({ message: 'unavailable' }))
      return
    }
    if ((service.denyConnect && path.endsWith('/connect')) || (service.denyPause && path.endsWith('/pause'))) {
      res.writeHead(403).end(JSON.stringify({ code: 403, message: 'rejected' }))
      return
    }
    if (path.endsWith('/pause')) {
      await service.delayPause
      states.set(id, 'paused')
    }
    if (path.endsWith('/connect')) states.set(id, 'running')
    const response = {
      sandboxID: id, templateID: 'base', state: states.get(id), envdVersion: '0.5.7',
      startedAt: service.startedAt, endAt: service.endAt,
    }
    if (req.method === 'GET' && id === 'A') await service.delayInfo
    res.end(JSON.stringify(response))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const addr = api.address()
  if (!addr || typeof addr === 'string') throw new Error('Missing test address')
  const ctx = new Context()
  ctx.provide('credentials', { resolve: async () => {
    await service.delayCredentials
    return service.key ? { value: service.key } : undefined
  } } as never)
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
      manage(selectionId: string, action: 'pause' | 'destroy', allowed = () => true) {
        return runtime.manage(id, 'A', selectionId, action, signal, allowed)
      },
      call(name: string, args = {}) {
        const [tool] = register.mock.calls.find(([tool]) => tool.name === 'e2b_' + name)!
        return tool.execute(args, { agent, signal })
      },
    }
  }
  return {
    first: session('first'), second: session('second'), service, routes, runtime, states,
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
    const run = vi.spyOn(sandbox.commands, 'run').mockResolvedValue({
      wait: async () => ({ exitCode: 0, stdout: '', stderr: '' }),
    } as never)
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

it('rejects unauthorized, revoked and stale panel targets, including a reconnect to the same ID', async () => {
  const { first, second, routes, service, dispose } = await fixture()
  const auth = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    const token = first.snapshot().sandbox!.selectionId!
    await second.call('connect_sandbox', { sandbox_id: 'A' })
    expect(second.snapshot().sandbox!.selectionId).not.toBe(token)
    expect(await second.manage(token, 'destroy')).toBe('stale')
    expect(await first.manage(token, 'destroy', () => false)).toBe('stale')
    let allowed = true
    service.delayCredentials = auth.promise
    const revoked = first.manage(token, 'destroy', () => allowed)
    allowed = false
    auth.resolve()
    expect(await revoked).toBe('stale')
    await first.call('connect_sandbox', { sandbox_id: 'B' })
    expect(await first.manage(token, 'destroy')).toBe('stale')
    await first.call('connect_sandbox', { sandbox_id: 'A' })
    expect(await first.manage(token, 'destroy')).toBe('stale')
    expect(routes.some(route => route.startsWith('DELETE'))).toBe(false)
  } finally { auth.resolve(); dispose() }
})

it('serializes panel actions across sessions and applies a delayed pause only to its original target', async () => {
  const { first, second, service, routes, dispose } = await fixture()
  const delay = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    await second.call('connect_sandbox', { sandbox_id: 'A' })
    const token = first.snapshot().sandbox!.selectionId!
    const other = second.snapshot().sandbox!.selectionId!
    service.denyPause = true
    expect(await first.manage(token, 'pause')).toBe('failed')
    expect(first.snapshot().sandbox?.state).toBe('running')
    expect(second.snapshot().sandbox?.state).toBe('running')
    service.denyPause = false
    service.delayPause = delay.promise
    const pending = first.manage(token, 'pause')
    await vi.waitFor(() => expect(routes.filter(path => path.endsWith('/pause'))).toHaveLength(2))
    expect(await first.manage(token, 'pause')).toBe('busy')
    expect(await second.manage(other, 'destroy')).toBe('busy')
    await first.call('connect_sandbox', { sandbox_id: 'B' })
    delay.resolve()
    await pending
    expect(first.snapshot().sandbox).toMatchObject({ sandboxId: 'B', state: 'running' })
    expect(second.snapshot().sandbox).toMatchObject({ sandboxId: 'A', state: 'paused', pausedAt: expect.any(String) })
    await first.call('connect_sandbox', { sandbox_id: 'A' })
    expect(second.snapshot().sandbox?.pausedAt).toBeUndefined()
    expect(await second.manage(other, 'destroy')).toBe('ok')
    expect(first.snapshot().sandbox).toBeNull()
    expect(second.snapshot().sandbox).toBeNull()
    expect(routes.filter(route => route.startsWith('DELETE'))).toEqual(['DELETE /sandboxes/A'])
  } finally { delay.resolve(); dispose() }
})

it('omits a missing start time and publishes previews only for safe commands while active', async () => {
  const { first, service, dispose } = await fixture()
  try {
    service.startedAt = undefined
    await first.call('create_sandbox')
    expect(first.snapshot().sandbox?.startedAt).toBeFalsy()
    const sandbox = await first.selected()
    vi.spyOn(sandbox.commands, 'run').mockResolvedValue({
      wait: async () => ({ exitCode: 0, stdout: '', stderr: '' }),
    } as never)
    for (const command of ['npm run build', 'npm run build --token=secret', 'cat /private/file', 'ls\necho secret']) {
      const pending = first.call('run_command', { command })
      const [activity] = first.snapshot().activities
      expect(activity.commandPreview).toBe(command === 'npm run build' ? command : undefined)
      await pending
      expect(first.snapshot().activities[0].commandPreview).toBeUndefined()
    }
  } finally { dispose() }
})

it('invalidates output and stop targets on reselection and credential rotation', async () => {
  const { first, service, runtime, dispose } = await fixture()
  const signal = new AbortController().signal
  const read = (selection: string) => runtime.commandSelection('first', 'A', selection, signal)
  try {
    await first.call('create_sandbox')
    const selection = first.snapshot().sandbox!.selectionId!
    const old = (await read(selection))!
    const kill = vi.spyOn(old.sandbox.commands, 'kill')
    await expect(runtime.commandSelection('second', 'A', selection, signal)).resolves.toBeUndefined()
    await first.call('connect_sandbox', { sandbox_id: 'A' })
    expect(old.commands.closed).toBe(true)
    expect(await read(selection)).toBeUndefined()
    expect(await old.commands.stop('task', old.sandbox, signal)).toBe('stale')
    expect(kill).not.toHaveBeenCalled()
    const current = first.snapshot().sandbox!.selectionId!
    const active = (await read(current))!
    service.key = 'changed'
    expect(await read(current)).toBeUndefined()
    expect(active.commands.closed).toBe(true)
  } finally { dispose() }
})

/** Advance Host timers explicitly, but await each real HTTP response before advancing again. */
async function expiryFixture() {
  const f = await fixture()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  f.service.endAt = new Date(Date.now() + 5000).toISOString()
  const check = vi.spyOn(f.runtime, 'getInfo')
  async function advance(ms: number, expectedChecks: number) {
    await vi.advanceTimersByTimeAsync(ms)
    // A zero-delay timer created by another timer runs on the following tick.
    if (check.mock.calls.length < expectedChecks) await vi.advanceTimersByTimeAsync(1)
    expect(check).toHaveBeenCalledTimes(expectedChecks)
    await check.mock.results.at(-1)?.value.catch(() => {})
    await vi.advanceTimersByTimeAsync(0)
    expect(check).toHaveBeenCalledTimes(expectedChecks)
  }
  return { ...f, advance, dispose() { f.dispose(); vi.useRealTimers() } }
}

it('retries a 429 and a dropped connection with backoff, then follows a renewed lease and auto-pause', async () => {
  const { first, service, states, advance, dispose } = await expiryFixture()
  try {
    await first.call('create_sandbox')
    const before = first.snapshot().sandbox!
    await advance(4999, 0)
    expect(first.snapshot().sandbox).toEqual(before)
    service.infoFailure = 429
    await advance(1, 1)
    expect(first.snapshot().sandbox).toMatchObject({ state: 'unknown', lastState: 'running', endAt: before.endAt })
    service.infoFailure = 'disconnect'
    await advance(999, 1)
    await advance(1, 2)
    expect(first.snapshot().sandbox?.state).toBe('unknown')
    await advance(1999, 2)
    service.infoFailure = undefined
    service.endAt = new Date(Date.now() + 5001).toISOString()
    await advance(1, 3)
    expect(first.snapshot().sandbox).toMatchObject({ ...before, endAt: service.endAt })
    states.set('A', 'paused')
    await advance(5000, 4)
    expect(first.snapshot().sandbox?.state).toBe('paused')
    await advance(60_000, 4)
  } finally { dispose() }
})

it.each([404, 410])('removes the expired selection and pending activity on HTTP %i without an E2B code', async status => {
  const { first, runtime, service, advance, dispose } = await expiryFixture()
  try {
    await first.call('create_sandbox')
    const finish = runtime.panel.start('first', { id: 'in-flight', sandboxId: 'A', tool: 'e2b_run_command' })
    service.infoFailure = status
    await advance(5000, 1)
    finish('failed')
    expect(first.snapshot()).toMatchObject({ sandbox: null, activities: [] })
    await advance(60_000, 1)
  } finally { dispose() }
})

it('removes a sandbox when a compatible service explicitly reports expiry', async () => {
  const { first, states, advance, dispose } = await expiryFixture()
  try {
    await first.call('create_sandbox')
    states.set('A', 'expired')
    await advance(5000, 1)
    expect(first.snapshot().sandbox).toBeNull()
    await advance(30_000, 1)
  } finally { dispose() }
})

it('throttles follow-up checks if running is returned with an unchanged, expired endAt', async () => {
  const { first, service, advance, dispose } = await expiryFixture()
  try {
    await first.call('create_sandbox')
    await advance(5000, 1)
    await advance(500, 1)
    expect(first.snapshot().sandbox?.state).toBe('running')
    service.infoFailure = 404
    await advance(30_000, 2)
    expect(first.snapshot().sandbox).toBeNull()
  } finally { dispose() }
})
