import { expect, it, vi } from 'vitest'
import { PtyPool, type PtySelection } from '../src/runtime/pty-pool.js'

interface Deferred<T> { promise: Promise<T>; resolve(value: T): void; reject(reason: unknown): void }
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function fixture() {
  const data: ((bytes: Uint8Array) => void)[] = []
  const handles: { pid: number; disconnect(): Promise<void>; wait(): Promise<unknown> }[] = []
  const completions: Deferred<unknown>[] = []
  const processes = new Map<number, { pid: number; cmd: string; args: string[]; cwd: string; envs: Record<string, string> }>()
  const calls = { input: [] as Uint8Array[], resize: [] as { cols: number; rows: number }[], kill: [] as number[], disconnect: 0 }
  const connectStarted = deferred<void>()
  let createGate: Deferred<void> | undefined
  let connectGate: Deferred<void> | undefined
  let inputGate: Deferred<void> | undefined
  let nextPid = 42
  const sandbox = {
    pty: {
      async create(options: { onData(bytes: Uint8Array): void; cwd?: string; envs: Record<string, string> }) {
        if (createGate) await createGate.promise
        return addHandle(options.onData, options.cwd, options.envs)
      },
      async connect(_pid: number, options: { onData(bytes: Uint8Array): void }) {
        connectStarted.resolve(undefined)
        if (connectGate) await connectGate.promise
        const process = [...processes.values()].find(item => item.pid === _pid)
        return addHandle(options.onData, process?.cwd, process?.envs ?? {})
      },
      async sendInput(_pid: number, bytes: Uint8Array) {
        calls.input.push(bytes)
        if (inputGate) await inputGate.promise
      },
      async resize(_pid: number, size: { cols: number; rows: number }) { calls.resize.push(size) },
      async kill(pid: number) { calls.kill.push(pid); return true },
    },
    commands: { async list() { return [...processes.values()] } },
  }
  function addHandle(onData: (bytes: Uint8Array) => void, cwd = '/workspace', envs: Record<string, string> = {}) {
    const pid = nextPid++
    data.push(onData)
    processes.set(pid, { pid, cmd: '/bin/bash', args: ['bash', '-i', '-l'], cwd, envs })
    const completion = deferred<unknown>()
    completions.push(completion)
    const handle = { pid, async disconnect() { calls.disconnect += 1 }, wait: () => completion.promise }
    handles.push(handle)
    return handle
  }
  let selected: PtySelection = { sandbox, connection: 'connection', info: { sandboxId: 'sandbox', selectionId: 'selection', state: 'running' } }
  const resolve = vi.fn(async () => selected)
  return {
    pool: new PtyPool(resolve), data, calls, processes, handles, completions, resolve, connectStarted: connectStarted.promise,
    setSelection(value: Partial<PtySelection>) { selected = { ...selected, ...value } },
    setCreateGate(value?: Deferred<void>) { createGate = value },
    setConnectGate(value?: Deferred<void>) { connectGate = value },
    setInputGate(value?: Deferred<void>) { inputGate = value },
    disconnect(index: number) { completions[index].reject(new Error('network disconnected')) },
  }
}

const signal = () => new AbortController().signal

it('keeps PTY tabs independent and serializes input while preserving bytes', async () => {
  const { pool, data, calls } = fixture()
  const first = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const second = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  expect(first.ptyId).not.toBe(second.ptyId)
  data[0](Uint8Array.from([0xe4, 0xbd, 0xa0, 0x1b]))
  const lease = await pool.acquireInput('session', first.ptyId, 'user', false, signal())
  await expect(pool.acquireInput('session', first.ptyId, 'agent', false, signal())).rejects.toThrow('another')
  const input = Uint8Array.from([0, 255])
  expect(await pool.sendInput('session', first.ptyId, lease.token, input, signal())).toBe('ok')
  expect(calls.input).toEqual([input])
  expect(calls.kill).toEqual([])
  expect((await pool.list('session', signal())).map(item => item.ptyId)).toEqual([first.ptyId, second.ptyId])
})

it('disconnects observation without killing and rejects a changed selection', async () => {
  const { pool, calls, setSelection } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const controller = new AbortController()
  const stream = pool.watch('session', descriptor.ptyId, 0, controller.signal)[Symbol.asyncIterator]()
  await stream.next()
  controller.abort()
  await stream.return?.()
  expect(calls.kill).toEqual([])
  setSelection({ info: { sandboxId: 'sandbox', selectionId: 'other', state: 'running' } })
  await expect(pool.connect('session', descriptor.ptyId, signal())).rejects.toThrow('selection changed')
})

it('preserves a live PTY when an input request is cancelled during authorization', async () => {
  const fixtureValue = fixture()
  const descriptor = await fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const lease = await fixtureValue.pool.acquireInput('session', descriptor.ptyId, 'user', false, signal())
  const originalResolve = fixtureValue.resolve.getMockImplementation()!
  const controller = new AbortController()
  const cancellation = new DOMException('Request cancelled', 'AbortError')
  fixtureValue.resolve.mockImplementationOnce(originalResolve)
  fixtureValue.resolve.mockImplementationOnce(async () => {
    controller.abort(cancellation)
    throw cancellation
  })

  await expect(fixtureValue.pool.sendInput(
    'session', descriptor.ptyId, lease.token, Uint8Array.of(1), controller.signal,
  )).rejects.toBe(cancellation)
  expect(await fixtureValue.pool.list('session', signal())).toMatchObject([{ state: 'connected' }])
  expect(fixtureValue.calls.disconnect).toBe(0)
  expect(fixtureValue.calls.input).toEqual([])
  fixtureValue.pool.dispose()
})

it('replays the current status and exclusive input lease to a new subscriber', async () => {
  const { pool } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const lease = await pool.acquireInput('session', descriptor.ptyId, 'user', false, signal())
  const stream = pool.watch('session', descriptor.ptyId, 0, signal())[Symbol.asyncIterator]()
  const snapshot = await stream.next()
  expect(snapshot.value).toMatchObject({ kind: 'status', state: 'connected', leaseOwner: 'user', leaseGeneration: lease.generation })
  await stream.return?.()
})

it('reuses recent authorization checks across a burst of output frames', async () => {
  const fixtureValue = fixture()
  fixtureValue.setSelection({ isLifecycleActive: () => false })
  const descriptor = await fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const stream = fixtureValue.pool.watch('session', descriptor.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  const callsBeforeOutput = fixtureValue.resolve.mock.calls.length
  const pending = Array.from({ length: 8 }, () => stream.next())
  for (let index = 0; index < pending.length; index++) fixtureValue.data[0](Uint8Array.of(index))
  await Promise.all(pending)
  expect(fixtureValue.resolve).toHaveBeenCalledTimes(callsBeforeOutput)
  await stream.return?.()
})

it('wakes a pending watch read immediately when its output subscription is aborted', async () => {
  const { pool } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const controller = new AbortController()
  const stream = pool.watch('session', descriptor.ptyId, 0, controller.signal)[Symbol.asyncIterator]()
  await stream.next()
  const pending = stream.next()
  controller.abort()
  await expect(pending).resolves.toMatchObject({ done: true })
})

it('sends a closed frame after kill and ends the output subscription', async () => {
  const { pool, calls } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const stream = pool.watch('session', descriptor.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  const pending = stream.next()
  expect(await pool.kill('session', descriptor.ptyId, signal())).toBe('ok')
  const status = await pending
  const closed = await stream.next()
  expect(status.value).toMatchObject({ kind: 'status', state: 'exited' })
  expect(closed.value).toMatchObject({ kind: 'closed', state: 'exited' })
  expect(await stream.next()).toMatchObject({ done: true })
  expect(calls.kill).toHaveLength(1)
})

it('forwards the provider exit code through the descriptor and closed frame', async () => {
  const fixtureValue = fixture()
  const descriptor = await fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const stream = fixtureValue.pool.watch('session', descriptor.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  const exit = stream.next()
  fixtureValue.completions[0].resolve({ state: 'exited', exitCode: 23 })
  await expect(exit).resolves.toMatchObject({ value: { kind: 'status', state: 'exited', exitCode: 23 } })
  await expect(stream.next()).resolves.toMatchObject({ value: { kind: 'closed', state: 'exited', exitCode: 23 } })
  await expect(fixtureValue.pool.list('session', signal())).resolves.toMatchObject([{ ptyId: descriptor.ptyId, exitCode: 23 }])
  await stream.return?.()
})

it('cleans up a newly created PTY when the lifecycle changes during provider creation', async () => {
  const fixtureValue = fixture()
  const gate = deferred<void>()
  fixtureValue.setCreateGate(gate)
  const creating = fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  await Promise.resolve()
  fixtureValue.setSelection({ lifecycleActive: true })
  gate.resolve()
  await expect(creating).rejects.toThrow('lifecycle changed')
  expect(fixtureValue.calls.kill).toHaveLength(1)
  expect(fixtureValue.calls.disconnect).toBe(1)
  expect(await fixtureValue.pool.list('session', signal())).toEqual([])
})

it('disconnects a newly attached handle when selection changes during reconnect', async () => {
  const fixtureValue = fixture()
  const descriptor = await fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  fixtureValue.disconnect(0)
  await fixtureValue.handles[0].wait().catch(() => {})
  await new Promise(resolve => setTimeout(resolve, 0))
  const gate = deferred<void>()
  fixtureValue.setConnectGate(gate)
  const connecting = fixtureValue.pool.connect('session', descriptor.ptyId, signal())
  await fixtureValue.connectStarted
  fixtureValue.setSelection({ info: { sandboxId: 'sandbox', selectionId: 'changed', state: 'running' } })
  gate.resolve()
  await expect(connecting).rejects.toThrow('selection changed')
  expect(fixtureValue.calls.disconnect).toBe(1)
  expect((await fixtureValue.pool.list('session', signal())).map(item => item.state)).toEqual([])
})

it('invalidates a reconnect when the process marker no longer identifies the same PTY', async () => {
  const fixtureValue = fixture()
  const descriptor = await fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  fixtureValue.disconnect(0)
  await fixtureValue.handles[0].wait().catch(() => {})
  await new Promise(resolve => setTimeout(resolve, 0))
  const process = fixtureValue.processes.get(descriptor.pid)!
  process.envs.DSH_E2B_PTY_ID = 'different-pty'
  await expect(fixtureValue.pool.connect('session', descriptor.ptyId, signal())).rejects.toThrow('identity could not be verified')
  expect((await fixtureValue.pool.list('session', signal()))[0].state).toBe('invalid')
})

it('suppresses watch output during a lifecycle lock and reconnects after the lock releases', async () => {
  const fixtureValue = fixture()
  const descriptor = await fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const stream = fixtureValue.pool.watch('session', descriptor.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  const resumed = stream.next()
  fixtureValue.setSelection({ lifecycleActive: true })
  fixtureValue.disconnect(0)
  await fixtureValue.handles[0].wait().catch(() => {})
  await new Promise(resolve => setTimeout(resolve, 0))
  fixtureValue.pool.reconnectResource('connection', 'sandbox')
  await new Promise(resolve => setTimeout(resolve, 70))
  expect((await fixtureValue.pool.list('session', signal()))[0].state).toBe('disconnected')
  fixtureValue.setSelection({ lifecycleActive: false })
  await expect(resumed).resolves.toMatchObject({ value: { kind: 'status', state: 'connected' } })
  expect((await fixtureValue.pool.list('session', signal()))[0].state).toBe('connected')
  await stream.return?.()
})

it('waits for an in-flight write before handing the input lease to another owner', async () => {
  const fixtureValue = fixture()
  const descriptor = await fixtureValue.pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const first = await fixtureValue.pool.acquireInput('session', descriptor.ptyId, 'user', false, signal())
  const gate = deferred<void>()
  fixtureValue.setInputGate(gate)
  const writing = fixtureValue.pool.sendInput('session', descriptor.ptyId, first.token, Uint8Array.from([3]), signal())
  await Promise.resolve()
  const takeover = fixtureValue.pool.acquireInput('session', descriptor.ptyId, 'agent', true, signal())
  let takeoverComplete = false
  void takeover.then(() => { takeoverComplete = true })
  await Promise.resolve()
  expect(takeoverComplete).toBe(false)
  gate.resolve()
  expect(await writing).toBe('ok')
  const second = await takeover
  expect(second.owner).toBe('agent')
  expect(await fixtureValue.pool.sendInput('session', descriptor.ptyId, first.token, Uint8Array.from([4]), signal())).toBe('lease-missing')
})

it('pauses all PTYs on the matching resource, closes their streams, and resumes without restoring old leases', async () => {
  const { pool, calls, data } = fixture()
  const first = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const second = await pool.create('other-session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const lease = await pool.acquireInput('session', first.ptyId, 'user', false, signal())
  const stream = pool.watch('session', first.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  pool.invalidateResource('different-connection', 'sandbox', 'paused')
  pool.invalidateResource('connection', 'different-sandbox', 'paused')
  expect(calls.disconnect).toBe(0)

  pool.invalidateResource('connection', 'sandbox', 'paused', 'sandbox paused')
  const paused = (await stream.next()).value!
  const closed = (await stream.next()).value!
  expect(paused).toMatchObject({ kind: 'status', state: 'paused' })
  expect(closed).toMatchObject({ kind: 'closed', state: 'paused' })
  expect(paused.leaseOwner).toBeUndefined()
  expect(closed.leaseOwner).toBeUndefined()
  await expect(stream.next()).resolves.toMatchObject({ done: true })
  expect(calls.disconnect).toBe(2)
  expect(calls.kill).toEqual([])
  for (const session of ['session', 'other-session']) {
    const listed = await pool.list(session, signal())
    expect(listed).toMatchObject([{ state: 'paused' }])
    expect(listed[0].leaseOwner).toBeUndefined()
  }
  expect(await pool.sendInput('session', first.ptyId, lease.token, Uint8Array.of(1), signal())).toBe('sandbox-paused')
  data[0](Uint8Array.of(99))

  pool.reconnectResource('connection', 'sandbox')
  await vi.waitFor(async () => {
    expect(await pool.list('session', signal())).toMatchObject([{ ptyId: first.ptyId, pid: first.pid, state: 'connected' }])
    expect(await pool.list('other-session', signal())).toMatchObject([{ ptyId: second.ptyId, state: 'connected' }])
  })
  const resumed = pool.watch('session', first.ptyId, 0, signal())[Symbol.asyncIterator]()
  const connected = (await resumed.next()).value!
  expect(connected).toMatchObject({ kind: 'status', state: 'connected' })
  expect(connected.leaseOwner).toBeUndefined()
  expect(await pool.sendInput('session', first.ptyId, lease.token, Uint8Array.of(2), signal())).toBe('lease-missing')
  const nextLease = await pool.acquireInput('session', first.ptyId, 'agent', false, signal())
  expect(nextLease.generation).toBeGreaterThan(lease.generation)
  expect(await pool.sendInput('session', first.ptyId, nextLease.token, Uint8Array.of(3), signal())).toBe('ok')
  expect(calls.input).toEqual([Uint8Array.of(3)])
  await resumed.return?.()
  pool.dispose()
})

it.each([
  ['expired', 'sandbox destroyed'],
  ['invalid', 'credentials revoked'],
] as const)('invalidates a resource as %s and rejects its old input and reconnect', async (state, reason) => {
  const { pool, calls, data } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const lease = await pool.acquireInput('session', descriptor.ptyId, 'user', false, signal())
  const stream = pool.watch('session', descriptor.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  pool.invalidateResource('connection', 'sandbox', state, reason)
  const status = (await stream.next()).value!
  const closed = (await stream.next()).value!
  expect(status).toMatchObject({ kind: 'status', state, reason })
  expect(closed).toMatchObject({ kind: 'closed', state, reason })
  expect(status.leaseOwner).toBeUndefined()
  expect(closed.leaseOwner).toBeUndefined()
  await expect(stream.next()).resolves.toMatchObject({ done: true })
  const listed = await pool.list('session', signal())
  expect(listed).toMatchObject([{ state, reason }])
  expect(listed[0].leaseOwner).toBeUndefined()
  await expect(pool.sendInput('session', descriptor.ptyId, lease.token, Uint8Array.of(1), signal())).rejects.toThrow('terminal')
  await expect(pool.acquireInput('session', descriptor.ptyId, 'agent', false, signal())).rejects.toThrow('terminal')
  await expect(pool.connect('session', descriptor.ptyId, signal())).rejects.toThrow('terminal')
  data[0](Uint8Array.of(99))
  expect(calls.input).toEqual([])
  expect(calls.disconnect).toBe(1)
  expect(calls.kill).toEqual([])
  pool.dispose()
})

it('invalidates only the requested session and preserves another sessions stream and input lease', async () => {
  const { pool, calls, data } = fixture()
  const first = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const second = await pool.create('other-session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const firstLease = await pool.acquireInput('session', first.ptyId, 'user', false, signal())
  const otherLease = await pool.acquireInput('other-session', second.ptyId, 'agent', false, signal())
  const stream = pool.watch('session', first.ptyId, 0, signal())[Symbol.asyncIterator]()
  const otherStream = pool.watch('other-session', second.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  await otherStream.next()
  pool.invalidateSession('session', 'session disposed')
  await expect(stream.next()).resolves.toMatchObject({ value: { kind: 'status', state: 'invalid', reason: 'session disposed' } })
  const closed = (await stream.next()).value!
  expect(closed).toMatchObject({ kind: 'closed', state: 'invalid' })
  expect(closed.leaseOwner).toBeUndefined()
  await expect(stream.next()).resolves.toMatchObject({ done: true })
  await expect(pool.sendInput('session', first.ptyId, firstLease.token, Uint8Array.of(1), signal())).rejects.toThrow('terminal')
  expect(await pool.list('other-session', signal())).toMatchObject([{ state: 'connected', leaseOwner: 'agent' }])
  expect(await pool.sendInput('other-session', second.ptyId, otherLease.token, Uint8Array.of(2), signal())).toBe('ok')
  data[1](Uint8Array.of(65))
  await expect(otherStream.next()).resolves.toMatchObject({ value: { kind: 'data', ptyId: second.ptyId } })
  expect(calls.input).toEqual([Uint8Array.of(2)])
  expect(calls.disconnect).toBe(1)
  expect(calls.kill).toEqual([])
  await otherStream.return?.()
  pool.dispose()
})

it('keeps the original reason and closed frame when a paused PTY is invalidated again', async () => {
  const { pool, calls, setSelection } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  pool.invalidateResource('connection', 'sandbox', 'paused', 'sandbox paused')
  pool.invalidateResource('connection', 'sandbox', 'paused', 'duplicate pause notification')

  expect(await pool.list('session', signal())).toMatchObject([{ state: 'paused', reason: 'sandbox paused' }])
  expect(calls.disconnect).toBe(1)
  setSelection({ info: { sandboxId: 'sandbox', selectionId: 'selection', state: 'paused' } })
  await expect(pool.connect('session', descriptor.ptyId, signal())).rejects.toThrow('unavailable')
  pool.dispose()
})

it('clears an old selection stream and lease while a new selection remains independent', async () => {
  const { pool, calls, setSelection } = fixture()
  const first = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const lease = await pool.acquireInput('session', first.ptyId, 'user', false, signal())
  const stream = pool.watch('session', first.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  pool.invalidate('session', 'sandbox', 'invalid', 'sandbox selection changed')
  setSelection({ info: { sandboxId: 'sandbox', selectionId: 'new-selection', state: 'running' } })
  await expect(stream.next()).resolves.toMatchObject({ value: { kind: 'closed', state: 'invalid', reason: 'sandbox selection changed' } })
  await expect(stream.next()).resolves.toMatchObject({ done: true })
  await expect(pool.sendInput('session', first.ptyId, lease.token, Uint8Array.of(1), signal())).rejects.toThrow('selection changed')
  const next = await pool.create('session', 'sandbox', 'new-selection', '/workspace', 80, 24, signal())
  const nextLease = await pool.acquireInput('session', next.ptyId, 'agent', false, signal())
  expect(await pool.sendInput('session', next.ptyId, lease.token, Uint8Array.of(2), signal())).toBe('lease-missing')
  expect(await pool.sendInput('session', next.ptyId, nextLease.token, Uint8Array.of(3), signal())).toBe('ok')
  expect(calls.input).toEqual([Uint8Array.of(3)])
  expect(calls.disconnect).toBe(1)
  pool.dispose()
})

it('disposes all PTY streams and leases while leaving remote processes alive', async () => {
  const { pool, calls, data } = fixture()
  const first = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  await pool.create('other-session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  const lease = await pool.acquireInput('session', first.ptyId, 'user', false, signal())
  const stream = pool.watch('session', first.ptyId, 0, signal())[Symbol.asyncIterator]()
  await stream.next()
  pool.dispose()
  const status = (await stream.next()).value!
  const closed = (await stream.next()).value!
  expect(status).toMatchObject({ kind: 'status', state: 'invalid', reason: 'PTY runtime disposed' })
  expect(closed).toMatchObject({ kind: 'closed', state: 'invalid' })
  expect(status.leaseOwner).toBeUndefined()
  expect(closed.leaseOwner).toBeUndefined()
  await expect(stream.next()).resolves.toMatchObject({ done: true })
  expect(await pool.list('session', signal())).toEqual([])
  expect(await pool.list('other-session', signal())).toEqual([])
  await expect(pool.sendInput('session', first.ptyId, lease.token, Uint8Array.of(1), signal())).rejects.toThrow('disposed')
  await expect(pool.connect('session', first.ptyId, signal())).rejects.toThrow('disposed')
  data[0](Uint8Array.of(99))
  expect(calls.input).toEqual([])
  expect(calls.disconnect).toBe(2)
  expect(calls.kill).toEqual([])
})

it.each(['expired', 'invalid'] as const)('escalates a paused resource to %s and prevents resume', async state => {
  const { pool, calls } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, signal())
  await pool.acquireInput('session', descriptor.ptyId, 'user', false, signal())
  pool.invalidateResource('connection', 'sandbox', 'paused', 'sandbox paused')
  pool.invalidateResource('connection', 'sandbox', state, state === 'expired' ? 'sandbox destroyed' : 'credentials revoked')
  expect(await pool.list('session', signal())).toMatchObject([{ state }])
  pool.reconnectResource('connection', 'sandbox')
  await expect(pool.connect('session', descriptor.ptyId, signal())).rejects.toThrow('terminal')
  expect(calls.disconnect).toBe(1)
  expect(calls.kill).toEqual([])
  pool.dispose()
})
