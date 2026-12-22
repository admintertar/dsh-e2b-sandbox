import { once } from 'node:events'
import { createServer } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { expect, it, vi } from 'vitest'
import { SandboxRuntime } from '../src/index.js'
import { registerTools } from '../src/tools.js'

/** Exercise the real SDK and tool wrappers against two independent local sandboxes. */
async function fixture() {
  const states = new Map([['A', 'running'], ['B', 'running'], ['C', 'running']])
  const service = {
    denyConnect: false, denyPause: false, pauseStatus: undefined as number | undefined,
    pauseDisconnect: false,
    delayNextInfo: undefined as Promise<void> | undefined,
    delayInfoId: 'A',
    key: 'test-only',
    delayInfo: undefined as Promise<void> | undefined,
    delayPause: undefined as Promise<void> | undefined,
    delayTimeout: undefined as Promise<void> | undefined,
    delayCredentials: undefined as Promise<void> | undefined,
    startedAt: new Date().toISOString() as string | undefined,
    endAt: new Date(Date.now() + 300_000).toISOString(),
    infoFailure: undefined as number | 'disconnect' | undefined,
  }
  const routes: string[] = []
  const api = createServer(async (req, res) => {
    const path = req.url!.split('?')[0]
    routes.push(req.method + ' ' + path)
    const id = path.match(/sandboxes\/([ABC])/)?.[1] ?? 'A'
    res.setHeader('content-type', 'application/json')
    const infoFailure = req.method === 'GET' ? service.infoFailure : undefined
    const pauseStatus = service.pauseStatus ?? (service.denyPause ? 403 : undefined)
    if ((service.denyConnect && path.endsWith('/connect')) || (pauseStatus && path.endsWith('/pause'))) {
      if (path.endsWith('/pause')) await service.delayPause
      const status = path.endsWith('/pause') ? pauseStatus ?? 403 : 403
      res.writeHead(status).end(JSON.stringify({ code: status, message: 'rejected' }))
      return
    }
    if (service.pauseDisconnect && path.endsWith('/pause')) {
      res.destroy()
      return
    }
    if (path.endsWith('/pause')) {
      await service.delayPause
      states.set(id, 'paused')
    }
    if (path.endsWith('/timeout')) {
      let body = ''
      for await (const chunk of req) body += chunk
      const timeout = JSON.parse(body).timeout
      await service.delayTimeout
      service.endAt = new Date(Date.now() + timeout * 1000).toISOString()
    }
    if (path.endsWith('/connect')) states.set(id, 'running')
    const response = {
      sandboxID: id, templateID: 'base', state: states.get(id), envdVersion: '0.5.7',
      startedAt: service.startedAt, endAt: service.endAt,
    }
    if (req.method === 'GET') {
      if (id === service.delayInfoId) {
        const delay = service.delayNextInfo ?? service.delayInfo
        service.delayNextInfo = undefined
        await delay
      }
      if (infoFailure) {
        if (infoFailure === 'disconnect') res.destroy()
        else res.writeHead(infoFailure).end(JSON.stringify({ code: infoFailure, message: 'unavailable' }))
        return
      }
    }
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
      manage(selectionId: string, action: 'pause' | 'resume' | 'renew' | 'destroy', timeoutOrAllowed: number | (() => boolean) = 0, allowed = () => true) {
        if (typeof timeoutOrAllowed === 'function') return runtime.manage(id, 'A', selectionId, action, signal, timeoutOrAllowed)
        return runtime.manage(id, 'A', selectionId, action, timeoutOrAllowed, signal, allowed)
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
    expect(await first.selected()).toBe(await second.selected())
    await first.call('destroy_sandbox')
    expect(first.snapshot().sandbox).toBeNull()
    expect(second.snapshot().sandbox).toBeNull()
    expect(routes.filter(route => route.startsWith('DELETE'))).toEqual(['DELETE /sandboxes/B'])
    await first.call('connect_sandbox', { sandbox_id: 'A' })
    expect(first.snapshot().sandbox?.sandboxId).toBe('A')
  } finally { dispose() }
})

it('rejects a late connect response after a newer sandbox selection commits', async () => {
  const { first, service, routes, dispose } = await fixture()
  const delayed = Promise.withResolvers<void>()
  try {
    service.delayInfoId = 'B'
    service.delayInfo = delayed.promise
    const older = first.call('connect_sandbox', { sandbox_id: 'B' })
    await vi.waitFor(() => expect(routes.filter(path => path === 'GET /sandboxes/B')).toHaveLength(1))

    await first.call('connect_sandbox', { sandbox_id: 'C' })
    const currentSelectionId = first.snapshot().sandbox?.selectionId
    expect(first.snapshot().sandbox).toMatchObject({ sandboxId: 'C', selectionId: currentSelectionId })
    expect(currentSelectionId).toEqual(expect.any(String))

    delayed.resolve()
    await expect(older).rejects.toThrow(/superseded/)
    expect((await first.selected()).sandboxId).toBe('C')
    expect(first.snapshot().sandbox).toMatchObject({ sandboxId: 'C', selectionId: currentSelectionId })
  } finally { delayed.resolve(); dispose() }
})

it('preserves the existing selection when the latest B connect fails while an older C response is pending', async () => {
  const { first, service, routes, dispose } = await fixture()
  const delayed = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    const originalSelectionId = first.snapshot().sandbox?.selectionId
    service.delayInfoId = 'C'
    service.delayInfo = delayed.promise
    const older = first.call('connect_sandbox', { sandbox_id: 'C' })
    await vi.waitFor(() => expect(routes.filter(path => path === 'GET /sandboxes/C')).toHaveLength(1))

    service.denyConnect = true
    await expect(first.call('connect_sandbox', { sandbox_id: 'B' })).rejects.toThrow(/rejected/)
    service.denyConnect = false
    delayed.resolve()

    await expect(older).rejects.toThrow(/superseded/)
    expect((await first.selected()).sandboxId).toBe('A')
    expect(first.snapshot().sandbox).toMatchObject({ sandboxId: 'A', selectionId: originalSelectionId })
  } finally { delayed.resolve(); dispose() }
})

it('waits for an in-flight connection before cleaning up a superseded creation', async () => {
  const { first, service, routes, dispose } = await fixture()
  const delayedCreateInfo = Promise.withResolvers<void>()
  const delayedConnectInfo = Promise.withResolvers<void>()
  try {
    service.delayNextInfo = delayedCreateInfo.promise
    const olderCreate = first.call('create_sandbox')
    await vi.waitFor(() => expect(routes.filter(path => path === 'GET /sandboxes/A')).toHaveLength(1))

    service.delayInfo = delayedConnectInfo.promise
    const newerConnect = first.call('connect_sandbox', { sandbox_id: 'A' })
    await vi.waitFor(() => expect(routes.filter(path => path === 'GET /sandboxes/A')).toHaveLength(2))

    delayedCreateInfo.resolve()
    await new Promise<void>(resolve => setTimeout(resolve, 20))
    expect(routes.filter(path => path === 'DELETE /sandboxes/A')).toEqual([])
    delayedConnectInfo.resolve()
    await newerConnect
    await expect(olderCreate).rejects.toThrow(/superseded/)
    expect(routes.filter(path => path === 'DELETE /sandboxes/A')).toEqual([])
    expect((await first.selected()).sandboxId).toBe('A')
    expect(first.snapshot().sandbox).toMatchObject({ sandboxId: 'A', selectionId: expect.any(String) })
  } finally { delayedCreateInfo.resolve(); delayedConnectInfo.resolve(); dispose() }
})

it('preserves an adopted sandbox after the current session switches to another target', async () => {
  const { first, service, routes, dispose } = await fixture()
  const delayed = Promise.withResolvers<void>()
  try {
    service.delayNextInfo = delayed.promise
    const olderCreate = first.call('create_sandbox')
    await vi.waitFor(() => expect(routes.filter(path => path === 'GET /sandboxes/A')).toHaveLength(1))

    await first.call('connect_sandbox', { sandbox_id: 'A' })
    await first.call('connect_sandbox', { sandbox_id: 'B' })
    expect(first.snapshot().sandbox?.sandboxId).toBe('B')
    delayed.resolve()

    await expect(olderCreate).rejects.toThrow(/superseded/)
    expect(routes.filter(path => path === 'DELETE /sandboxes/A')).toEqual([])
    expect((await first.selected()).sandboxId).toBe('B')
  } finally { delayed.resolve(); dispose() }
})

it('cleans up a created sandbox when metadata validation fails and it was not adopted', async () => {
  const { first, service, routes, dispose } = await fixture()
  try {
    service.infoFailure = 500
    await expect(first.call('create_sandbox')).rejects.toThrow(/unavailable/)
    expect(routes.filter(path => path === 'DELETE /sandboxes/A')).toHaveLength(1)
    expect(first.snapshot().sandbox).toBeNull()
  } finally { dispose() }
})

it('renews a selected sandbox through the lifecycle lock and adopts the service deadline', async () => {
  const { first, service, routes, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    const token = first.snapshot().sandbox!.selectionId!
    expect(await first.manage(token, 'renew', 120_000)).toBe('ok')
    expect(routes).toContain('POST /sandboxes/A/timeout')
    expect(first.snapshot().sandbox?.endAt).toBe(service.endAt)
  } finally { dispose() }
})

it('resumes a paused shared selection through the panel lifecycle entry', async () => {
  const { first, second, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    await second.call('connect_sandbox', { sandbox_id: 'A' })
    const token = first.snapshot().sandbox!.selectionId!
    await first.call('pause_sandbox')

    expect(await first.manage(token, 'resume')).toBe('ok')
    expect(first.snapshot().sandbox?.state).toBe('running')
    expect(second.snapshot().sandbox?.state).toBe('running')
    expect(await first.selected()).toBe(await second.selected())
  } finally { dispose() }
})

it('keeps the last confirmed expiry and marks the selection unknown when renewal recheck loses the network', async () => {
  const { first, service, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    const previousEndAt = first.snapshot().sandbox!.endAt
    service.infoFailure = 'disconnect'
    await expect(first.call('renew_sandbox', { timeout_ms: 120_000 })).rejects.toThrow()
    expect(first.snapshot().sandbox).toMatchObject({ state: 'unknown', lastState: 'running', endAt: previousEndAt })
  } finally { dispose() }
})

it.each(['404', 'expired'] as const)('keeps a renewed selection after an earlier %s response arrives late', async outcome => {
  const { first, runtime, service, routes, states, dispose } = await fixture()
  const delay = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    const token = first.snapshot().sandbox!.selectionId!
    service.delayNextInfo = delay.promise
    if (outcome === '404') service.infoFailure = 404
    else states.set('A', 'expired')
    const staleRead = runtime.getInfo('A', new AbortController().signal).catch(error => error)
    await vi.waitFor(() => expect(routes.filter(path => path === 'GET /sandboxes/A')).toHaveLength(2))
    service.infoFailure = undefined
    states.set('A', 'running')

    expect(await first.manage(token, 'renew', 120_000)).toBe('ok')
    const renewedEndAt = service.endAt
    delay.resolve()
    await staleRead
    expect(first.snapshot().sandbox).toMatchObject({ sandboxId: 'A', state: 'running', endAt: renewedEndAt })
  } finally { delay.resolve(); dispose() }
})

it('rechecks paused and unknown paused commands while preserving their output when wake checks fail', async () => {
  const { first, service, states, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    await first.call('pause_sandbox')
    const sandbox = await first.selected()
    let commandResult = { exitCode: 7, stdout: 'woke output', stderr: 'command warning' }
    const run = vi.spyOn(sandbox.commands, 'run').mockImplementation(async () => {
      states.set('A', 'running')
      service.endAt = new Date(Date.now() + 600_000).toISOString()
      return commandResult
    })

    expect(await first.call('run_command', { command: 'wake' })).toMatchObject(commandResult)
    expect(first.snapshot().sandbox).toMatchObject({ state: 'running', endAt: service.endAt })

    await first.call('pause_sandbox')
    service.infoFailure = 'disconnect'
    await expect(first.call('resume_sandbox')).rejects.toThrow()
    expect(first.snapshot().sandbox).toMatchObject({ state: 'unknown', lastState: 'paused' })
    service.infoFailure = undefined
    commandResult = { exitCode: 0, stdout: 'resumed output', stderr: '' }
    expect(await first.call('run_command', { command: 'wake again' })).toMatchObject(commandResult)
    expect(first.snapshot().sandbox?.state).toBe('running')

    await first.call('pause_sandbox')
    service.infoFailure = 'disconnect'
    commandResult = { exitCode: 3, stdout: 'still returned', stderr: 'wake check failed' }
    expect(await first.call('run_command', { command: 'wake with offline service' })).toMatchObject(commandResult)
    expect(first.snapshot().sandbox).toMatchObject({ state: 'unknown', lastState: 'paused' })
    expect(run).toHaveBeenCalledTimes(3)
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

it('serializes a newer Agent pause behind a resume holding the shared lifecycle lock', async () => {
  const { first, second, service, routes, dispose } = await fixture()
  const delay = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    await second.call('connect_sandbox', { sandbox_id: 'A' })
    await first.call('pause_sandbox')
    service.delayInfo = delay.promise
    const pending = first.call('resume_sandbox')
    await vi.waitFor(() => expect(routes.filter(route => route === 'GET /sandboxes/A')).toHaveLength(3))
    await expect(second.call('pause_sandbox')).rejects.toThrow(/another lifecycle operation is in progress/)
    delay.resolve()
    await pending
    expect(first.snapshot().sandbox?.state).toBe('running')
    expect(second.snapshot().sandbox?.state).toBe('running')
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
    expect(await first.manage(token, 'pause')).toBe('denied')
    expect(first.snapshot().sandbox?.state).toBe('running')
    expect(second.snapshot().sandbox?.state).toBe('running')
    service.denyPause = false
    service.delayPause = delay.promise
    const pending = first.manage(token, 'pause')
    await vi.waitFor(() => expect(routes.filter(path => path.endsWith('/pause'))).toHaveLength(2))
    expect(await first.manage(token, 'pause')).toBe('busy')
    expect(await second.manage(other, 'destroy')).toBe('busy')
    await expect(first.call('destroy_sandbox')).rejects.toThrow(/another lifecycle operation is in progress/)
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

it.each([400, 401, 403, 422, 429, 500])('classifies panel HTTP %i and releases the lifecycle lock', async status => {
  const { first, service, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    const token = first.snapshot().sandbox!.selectionId!
    service.pauseStatus = status
    const result = await first.manage(token, 'pause')
    expect(result).toBe(status === 401 || status === 403 ? 'denied' : status === 500 ? 'failed' : 'rejected')
    service.pauseStatus = undefined
    expect(await first.manage(token, 'pause')).toBe('ok')
  } finally { dispose() }
})

it('classifies a dropped panel connection as offline and releases the lifecycle lock', async () => {
  const { first, service, dispose } = await fixture()
  try {
    await first.call('create_sandbox')
    const token = first.snapshot().sandbox!.selectionId!
    service.pauseDisconnect = true
    const result = await first.manage(token, 'pause')
    expect(result).toBe('offline')
    expect(first.snapshot().sandbox?.state).toBe('unknown')
    service.pauseDisconnect = false
    await first.call('resume_sandbox')
    expect(await first.manage(token, 'pause')).toBe('ok')
  } finally { dispose() }
})

it('ignores a 404 information read started during a lifecycle write after that write is rejected', async () => {
  const { first, runtime, service, routes, dispose } = await fixture()
  const pauseDelay = Promise.withResolvers<void>()
  const infoDelay = Promise.withResolvers<void>()
  try {
    await first.call('create_sandbox')
    const token = first.snapshot().sandbox!.selectionId!
    service.denyPause = true
    service.delayPause = pauseDelay.promise
    const pause = first.manage(token, 'pause')
    await vi.waitFor(() => expect(routes.filter(path => path.endsWith('/pause'))).toHaveLength(1))

    service.infoFailure = 404
    service.delayNextInfo = infoDelay.promise
    const read = runtime.getInfo('A', new AbortController().signal).catch(error => error)
    await vi.waitFor(() => expect(routes.filter(path => path === 'GET /sandboxes/A')).toHaveLength(2))
    pauseDelay.resolve()
    expect(await pause).toBe('denied')
    infoDelay.resolve()
    await read
    expect(first.snapshot().sandbox).toMatchObject({ sandboxId: 'A', state: 'running' })
  } finally { pauseDelay.resolve(); infoDelay.resolve(); dispose() }
})

it('omits a missing start time and publishes previews only for safe commands while active', async () => {
  const { first, service, dispose } = await fixture()
  try {
    service.startedAt = undefined
    await first.call('create_sandbox')
    expect(first.snapshot().sandbox?.startedAt).toBeFalsy()
    const sandbox = await first.selected()
    vi.spyOn(sandbox.commands, 'run').mockResolvedValue({ exitCode: 0, stdout: '', stderr: '' })
    for (const command of ['npm run build', 'npm run build --token=secret', 'cat /private/file', 'ls\necho secret']) {
      const pending = first.call('run_command', { command })
      const [activity] = first.snapshot().activities
      expect(activity.commandPreview).toBe(command === 'npm run build' ? command : undefined)
      await pending
      expect(first.snapshot().activities[0].commandPreview).toBeUndefined()
    }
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
