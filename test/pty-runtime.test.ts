import { afterEach, describe, expect, it, vi } from 'vitest'
import { PtyRuntime, type PtyProvider, type PtyProviderHandle } from '../src/pty-runtime.ts'
import { decodeBytes, decodeFrame, encodeBytes, encodeFrame, encodeSnapshot } from '../src/pty-wire.ts'

class FakePty implements PtyProvider {
  nextPid = 400
  readonly callbacks = new Map<number, (data: Uint8Array) => void>()
  readonly killed = new Set<number>()
  readonly createOptions: Parameters<PtyProvider['create']>[0][] = []
  readonly connectOptions: Parameters<PtyProvider['connect']>[1][] = []
  readonly inputSignals: AbortSignal[] = []
  readonly inputStarted: (() => void)[] = []
  sendInputGate?: Promise<void>
  createGate?: Promise<PtyProviderHandle>
  connectGate?: Promise<PtyProviderHandle>

  async create(options: Parameters<PtyProvider['create']>[0]): Promise<PtyProviderHandle> {
    this.createOptions.push(options)
    const pid = ++this.nextPid
    this.callbacks.set(pid, options.onData)
    return this.createGate ?? { pid, disconnect() {} }
  }

  async connect(pid: number, options: Parameters<PtyProvider['connect']>[1]): Promise<PtyProviderHandle> {
    this.connectOptions.push(options)
    if (this.connectGate) return this.connectGate
    this.callbacks.set(pid, options.onData)
    return { pid, disconnect() {} }
  }

  async sendInput(pid: number, data: Uint8Array, options?: { signal?: AbortSignal }): Promise<void> {
    if (options?.signal) this.inputSignals.push(options.signal)
    this.inputStarted.shift()?.()
    await this.sendInputGate
    this.callbacks.get(pid)?.(data)
  }

  async resize(): Promise<void> {}

  async kill(pid: number): Promise<boolean> {
    this.killed.add(pid)
    return true
  }

  emit(pid: number, data: Uint8Array): void {
    this.callbacks.get(pid)?.(data)
  }
}

const target = { sessionId: 'session', sandboxId: 'sandbox', ptyId: 'pty' }

afterEach(() => {
  vi.useRealTimers()
})

describe('PTY runtime', () => {
  it('keeps the PTY alive beyond 60 seconds and decouples the open request signal', async () => {
    vi.useFakeTimers()
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    const openRequest = new AbortController()
    const descriptor = await runtime.create(target, { cols: 80, rows: 24, cwd: '/workspace', signal: openRequest.signal })

    expect(provider.createOptions[0].timeoutMs).toBe(0)
    expect(provider.createOptions[0].signal).not.toBe(openRequest.signal)
    setTimeout(() => openRequest.abort(), 15_000)
    await vi.advanceTimersByTimeAsync(61_000)
    expect(openRequest.signal.aborted).toBe(true)

    const lease = runtime.requestControl(target, 'user')
    await runtime.sendInput(target, lease, new Uint8Array([65, 13]))
    const iterator = runtime.watch(target)[Symbol.asyncIterator]()
    expect((await iterator.next()).value).toMatchObject({ type: 'state', snapshot: { state: 'running', pid: descriptor.pid } })
    const output = (await iterator.next()).value
    expect(output).toMatchObject({ type: 'data', sequence: 1 })
    expect(Array.from(output.data)).toEqual([65, 13])
  })

  it('publishes connection, controller, disconnect, reconnect, and exit states', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    const iterator = runtime.watch(target)[Symbol.asyncIterator]()
    expect((await iterator.next()).value).toMatchObject({ type: 'state', snapshot: { state: 'running' } })

    const userLease = runtime.requestControl(target, 'user')
    expect((await iterator.next()).value).toMatchObject({ type: 'state', snapshot: { controller: 'user' } })
    expect(() => runtime.requestControl(target, 'agent')).toThrow(/already controlled/)
    runtime.releaseControl(target, userLease)
    expect((await iterator.next()).value).toMatchObject({ type: 'state', snapshot: { controller: 'agent' } })
    const disconnecting = runtime.disconnect(target)
    let disconnectState = await iterator.next()
    while (disconnectState.value?.type !== 'state' || disconnectState.value.snapshot.state !== 'disconnected') {
      disconnectState = await iterator.next()
    }
    await disconnecting
    expect(disconnectState.value).toMatchObject({ type: 'state', snapshot: { state: 'disconnected', connected: false } })
    await runtime.reconnect(target)
    let reconnectState = await iterator.next()
    while (reconnectState.value?.type !== 'state' || reconnectState.value.snapshot.state !== 'running') {
      reconnectState = await iterator.next()
    }
    expect(reconnectState.value).toMatchObject({ type: 'state', snapshot: { state: 'running', connected: true } })
    await iterator.return?.()
  })

  it('distinguishes a network disconnect from an invalid PID', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    const oldLease = runtime.requestControl(target, 'user')
    provider.connectGate = Promise.reject(Object.assign(new Error('network unavailable'), { name: 'TypeError' }))
    await expect(runtime.reconnect(target)).rejects.toThrow('network unavailable')
    expect(runtime.snapshot(target).state).toBe('disconnected')
    await expect(runtime.sendInput(target, oldLease, new Uint8Array([1]))).rejects.toThrow(/lease/i)

    provider.connectGate = Promise.reject(Object.assign(new Error('process missing'), { name: 'ProcessNotFoundError' }))
    await expect(runtime.reconnect(target)).rejects.toThrow('process missing')
    expect(runtime.snapshot(target).state).toBe('invalid')
  })

  it('serializes user input and aborts in-flight input when its lease is revoked', async () => {
    const provider = new FakePty()
    let unblock!: () => void
    provider.sendInputGate = new Promise<void>(resolve => { unblock = resolve })
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    const lease = runtime.requestControl(target, 'user')
    let started!: () => void
    const inputStarted = new Promise<void>(resolve => { started = resolve })
    provider.inputStarted.push(started)
    const pending = runtime.sendInput(target, lease, new Uint8Array([65]))
    await inputStarted
    expect(provider.inputSignals[0].aborted).toBe(false)
    expect(runtime.revokeControl(target, lease)).toBe(true)
    expect(provider.inputSignals[0].aborted).toBe(true)
    unblock()
    await expect(pending).rejects.toThrow()
  })

  it('handles close racing with a pending create and does not publish a late handle', async () => {
    const provider = new FakePty()
    let resolveCreate!: (handle: PtyProviderHandle) => void
    provider.createGate = new Promise<PtyProviderHandle>(resolve => { resolveCreate = resolve })
    const runtime = new PtyRuntime(provider)
    const creating = runtime.create(target, { cols: 80, rows: 24 })
    await Promise.resolve()
    const closing = runtime.close(target)
    resolveCreate({ pid: 401, disconnect() {} })
    await expect(creating).rejects.toThrow()
    await closing
    expect(provider.killed.has(401)).toBe(true)
    expect(runtime.list()).toEqual([])
  })

  it('handles disconnect racing with reconnect and only adopts the latest connection', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    let resolveConnect!: (handle: PtyProviderHandle) => void
    provider.connectGate = new Promise<PtyProviderHandle>(resolve => { resolveConnect = resolve })
    const reconnecting = runtime.reconnect(target)
    while (provider.connectOptions.length === 0) await Promise.resolve()
    await runtime.disconnect(target)
    resolveConnect({ pid: 401, disconnect() {} })
    await expect(reconnecting).rejects.toThrow()
    expect(runtime.snapshot(target).state).toBe('disconnected')
  })

  it('concurrent closes share one remote kill and dispose cancels owned PTY connections', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    const first = runtime.close(target)
    const second = runtime.close(target)
    await Promise.all([first, second])
    expect(provider.killed.size).toBe(1)

    const nextTarget = { ...target, ptyId: 'disposed' }
    await runtime.create(nextTarget, { cols: 80, rows: 24 })
    const ownedSignal = provider.createOptions.at(-1)?.signal
    await runtime.dispose()
    expect(ownedSignal?.aborted).toBe(true)
    expect(provider.killed.size).toBe(1)
  })

  it('keeps independent PTYs separate and closes one without closing the other', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    await runtime.create({ ...target, ptyId: 'second' }, { cols: 100, rows: 30 })
    await runtime.resize(target, 120, 32)
    expect(runtime.snapshot(target)).toMatchObject({ cols: 120, rows: 32 })
    expect(await runtime.kill(target)).toBe(true)
    expect(runtime.snapshot({ ...target, ptyId: 'second' }).state).toBe('running')
    await runtime.close(target)
    expect(() => runtime.snapshot(target)).toThrow(/not found/)
  })
})

describe('PTY wire', () => {
  it('round trips arbitrary bytes in base64', () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255])
    expect(Array.from(decodeBytes(encodeBytes(bytes)))).toEqual(Array.from(bytes))
    expect(Array.from(decodeFrame(encodeFrame({ type: 'data', sequence: 1, data: bytes })).data)).toEqual(Array.from(bytes))
  })

  it('keeps sandbox process IDs out of Remote snapshots and state frames', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    const created = await runtime.create(target, { cols: 80, rows: 24 })
    expect(created.pid).toBe(401)
    expect(encodeSnapshot(created)).not.toHaveProperty('pid')
    const frame = encodeFrame({ type: 'state', snapshot: created })
    expect(frame).not.toHaveProperty('snapshot.pid')
    await runtime.close(target)
  })

  it('bounds retained output and reports a replay gap with byte-accurate cursors', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    const payload = Uint8Array.from({ length: 3 * 1024 * 1024 }, (_, index) => index & 0xff)
    provider.emit(401, payload)

    const snapshot = runtime.snapshot(target)
    expect(snapshot.outputTruncated).toBe(true)
    const read = runtime.readOutput(target, { sequence: 1, offset: 0 })
    expect(read.truncated).toBe(true)
    expect(read.chunks.reduce((size, chunk) => size + chunk.data.byteLength, 0)).toBeLessThanOrEqual(2 * 1024 * 1024)
    const first = read.chunks[0]
    expect(first.sequence).toBeGreaterThan(1)
    expect(first.data[0]).toBe(((first.sequence - 1) * 64 * 1024 + first.offset) & 0xff)
    await runtime.dispose()
  })

  it('bounds pending live stream output when a consumer is stalled', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    const iterator = runtime.watch(target)[Symbol.asyncIterator]()
    await iterator.next()
    provider.emit(401, new Uint8Array(4 * 1024 * 1024).fill(7))
    const first = await iterator.next()
    expect(first.value).toMatchObject({ type: 'state', snapshot: { outputTruncated: true } })
    await iterator.return?.()
    await runtime.dispose()
  })

  it('rejects malformed frames', () => {
    expect(() => decodeFrame({ type: 'data', sequence: 0, data: 'bad!' })).toThrow()
    expect(() => decodeFrame({ type: 'state', snapshot: { sessionId: 's' } })).toThrow()
  })

  it('decodes PTY state frames produced before output retention was added', () => {
    const previousSnapshot = {
      sessionId: 'session', sandboxId: 'sandbox', ptyId: 'pty', cols: 80, rows: 24,
      state: 'running', controller: 'agent', sequence: 0, connected: true,
      createdAt: '2026-12-19T00:00:00.000Z', updatedAt: '2026-12-19T00:00:00.000Z',
    }
    expect(decodeFrame({ type: 'state', snapshot: previousSnapshot })).toMatchObject({
      type: 'state', snapshot: { ptyId: 'pty', outputTruncated: false },
    })
  })
})
