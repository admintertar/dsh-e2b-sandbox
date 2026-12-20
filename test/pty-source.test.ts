import { expect, it, vi } from 'vitest'
import type { PtyDescriptor, PtyFrame, PtyLease, PtyRemote } from '../src/pty-wire.js'
import { decodePtyBytes, encodePtyBytes } from '../src/pty-wire.js'
import { ptySource } from '../src/client/pty-source.js'

function descriptor(): PtyDescriptor {
  return { sessionId: 'session', ptyId: 'pty', sandboxId: 'sandbox', selectionId: 'selection', pid: 42,
    cwd: '/workspace', state: 'connected', sequence: 1, leaseGeneration: 0, createdAt: 1 }
}

function waitForAbort(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
}

function success<T>(value: T) { return { ok: true as const, value } }

it('reconnects to the same PTY after disconnect and resumes from its last sequence', async () => {
  const attached = descriptor()
  const watchSequences: number[] = []
  let watches = 0
  const remote = {
    async connect() { return success(attached) },
    async *watch(_session: string, _pty: string, afterSequence: number, signal: AbortSignal): AsyncIterable<PtyFrame> {
      watchSequences.push(afterSequence)
      watches += 1
      if (watches === 1) {
        yield { sessionId: 'session', ptyId: 'pty', sequence: 2, kind: 'status', state: 'disconnected' }
        await waitForAbort(signal)
      } else {
        yield { sessionId: 'session', ptyId: 'pty', sequence: 3, kind: 'data', data: encodePtyBytes(Uint8Array.from([0xe4, 0xbd, 0xa0, 0x1b, 0x5b, 0x33, 0x31, 0x6d])) }
        await waitForAbort(signal)
      }
    },
  } as unknown as PtyRemote
  const source = ptySource(remote, 'session', attached)
  const output: number[] = []
  const stopOutput = source.onOutput(bytes => output.push(...bytes))
  const off = source.subscribe(() => {})
  await vi.waitFor(() => expect(watches).toBe(1))
  await vi.waitFor(() => expect(source.getSnapshot()?.state).toBe('disconnected'))
  source.reconnect()
  await vi.waitFor(() => expect(output.length).toBe(8))
  expect(output).toEqual([0xe4, 0xbd, 0xa0, 0x1b, 0x5b, 0x33, 0x31, 0x6d])
  expect(watchSequences).toEqual([0, 2])
  expect(source.getSnapshot()).toMatchObject({ connection: 'connected', descriptor: { ptyId: 'pty', cwd: '/workspace' } })
  off()
  stopOutput()
})

it('drops a rejected lease so the observer returns to read-only mode', async () => {
  const initial = descriptor()
  const lease: PtyLease = { token: 'lease', owner: 'user', generation: 1 }
  const remote = {
    async connect() { return success(initial) },
    async *watch(_session: string, _pty: string, _after: number, signal: AbortSignal): AsyncIterable<PtyFrame> { await waitForAbort(signal) },
    async acquireInput() { return success(lease) },
    async sendInput() { return success('lease-missing' as const) },
    async resize() { return success('ok' as const) },
  } as unknown as PtyRemote
  const source = ptySource(remote, 'session', initial)
  const off = source.subscribe(() => {})
  await vi.waitFor(() => expect(source.getSnapshot()?.connection).toBe('connected'))
  await source.acquire('user', new AbortController().signal, true)
  expect(source.getSnapshot()?.lease).toEqual(lease)
  await expect(source.send(Uint8Array.of(3), new AbortController().signal)).resolves.toBe('lease-missing')
  expect(source.getSnapshot()).toMatchObject({ lease: undefined, leaseOwner: undefined })
  off()
})

it('detaches only the observation and reconnects to the same live PTY on request', async () => {
  const initial = descriptor()
  const watchedIds: string[] = []
  const afterSequences: number[] = []
  const watchSignals: AbortSignal[] = []
  let connections = 0
  const kill = vi.fn(async () => success('ok' as const))
  const remote = {
    async connect(_session: string, ptyId: string) {
      connections += 1
      expect(ptyId).toBe(initial.ptyId)
      return success(initial)
    },
    async *watch(_session: string, ptyId: string, afterSequence: number, signal: AbortSignal): AsyncIterable<PtyFrame> {
      watchedIds.push(ptyId)
      afterSequences.push(afterSequence)
      watchSignals.push(signal)
      if (watchedIds.length === 1) yield {
        sessionId: initial.sessionId, ptyId, sequence: 2, kind: 'data', data: encodePtyBytes(Uint8Array.of(65)),
      }
      await waitForAbort(signal)
    },
    kill,
  } as unknown as PtyRemote
  const source = ptySource(remote, 'session', initial)
  const off = source.subscribe(() => {})
  await vi.waitFor(() => expect(source.getSnapshot()?.connection).toBe('connected'))
  await vi.waitFor(() => expect(source.getSnapshot()?.descriptor.sequence).toBe(1))
  await vi.waitFor(() => expect(watchedIds).toHaveLength(1))
  source.disconnect()
  await vi.waitFor(() => expect(watchSignals[0].aborted).toBe(true))
  expect(source.getSnapshot()).toMatchObject({ connection: 'disconnected', state: 'disconnected', reason: 'detached' })
  expect(kill).not.toHaveBeenCalled()

  source.reconnect()
  await vi.waitFor(() => expect(watchedIds).toHaveLength(2))
  expect(connections).toBe(2)
  expect(watchedIds).toEqual(['pty', 'pty'])
  expect(afterSequences).toEqual([0, 2])
  expect(source.getSnapshot()).toMatchObject({ connection: 'connected', descriptor: { ptyId: 'pty', cwd: '/workspace' } })
  off()
  expect(watchSignals[1].aborted).toBe(true)
})

it('releases its input lease when its final observer unsubscribes', async () => {
  const initial = descriptor()
  const lease: PtyLease = { token: 'lease', owner: 'user', generation: 1 }
  const releaseInput = vi.fn(async () => success('ok' as const))
  const remote = {
    async connect() { return success(initial) },
    async *watch(_session: string, _pty: string, _after: number, signal: AbortSignal): AsyncIterable<PtyFrame> { await waitForAbort(signal) },
    async acquireInput() { return success(lease) },
    releaseInput,
  } as unknown as PtyRemote
  const source = ptySource(remote, 'session', initial)
  const off = source.subscribe(() => {})
  await vi.waitFor(() => expect(source.getSnapshot()?.connection).toBe('connected'))
  await source.acquire('user', new AbortController().signal, true)
  off()
  await vi.waitFor(() => expect(releaseInput).toHaveBeenCalledOnce())
  expect(releaseInput.mock.calls[0]?.[1]).toBe(initial.ptyId)
})

it('keeps a completed descriptor and exit code without reconnecting it', async () => {
  const initial = { ...descriptor(), state: 'exited' as const, exitCode: 23 }
  const connect = vi.fn(async () => success(initial))
  const remote = { connect } as unknown as PtyRemote
  const source = ptySource(remote, 'session', initial)
  const off = source.subscribe(() => {})
  expect(connect).not.toHaveBeenCalled()
  expect(source.getSnapshot()).toMatchObject({ state: 'exited', descriptor: { exitCode: 23 } })
  off()
})

it('releases a lease that arrives after its final observer unsubscribes', async () => {
  const initial = descriptor()
  const lease: PtyLease = { token: 'late-lease', owner: 'user', generation: 1 }
  let finishAcquire!: (value: ReturnType<typeof success<PtyLease>>) => void
  const acquire = new Promise<ReturnType<typeof success<PtyLease>>>(resolve => { finishAcquire = resolve })
  const releaseInput = vi.fn(async () => success('ok' as const))
  const remote = {
    async connect() { return success(initial) },
    async *watch(_session: string, _pty: string, _after: number, signal: AbortSignal): AsyncIterable<PtyFrame> { await waitForAbort(signal) },
    async acquireInput() { return acquire },
    releaseInput,
  } as unknown as PtyRemote
  const source = ptySource(remote, 'session', initial)
  const off = source.subscribe(() => {})
  await vi.waitFor(() => expect(source.getSnapshot()?.connection).toBe('connected'))
  const acquiring = source.acquire('user', new AbortController().signal, true)
  off()
  finishAcquire(success(lease))
  await expect(acquiring).resolves.toBeUndefined()
  await vi.waitFor(() => expect(releaseInput).toHaveBeenCalledOnce())
})

it('waits through a paused close and reattaches only after an explicit resume', async () => {
  vi.useFakeTimers()
  try {
    const initial = descriptor()
    const connect = vi.fn(async () => success(initial))
    const cursors: number[] = []
    const remote = {
      connect,
      async *watch(sessionId: string, ptyId: string, after: number, signal: AbortSignal): AsyncIterable<PtyFrame> {
        cursors.push(after)
        if (after === 0) {
          yield { sessionId, ptyId, sequence: 2, kind: 'status', state: 'paused', reason: 'sandbox paused' }
          yield { sessionId, ptyId, sequence: 3, kind: 'closed', state: 'disconnected', reason: 'sandbox paused' }
        } else await waitForAbort(signal)
      },
    } as unknown as PtyRemote
    const source = ptySource(remote, 'session', initial)
    const off = source.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(30_000)
    expect(source.getSnapshot()).toMatchObject({ state: 'paused', connection: 'disconnected', descriptor: { state: 'paused' } })
    off()
    const again = source.subscribe(() => {})
    expect(source.getSnapshot()?.state).toBe('paused')
    expect(connect).toHaveBeenCalledOnce()
    source.reconnect()
    source.reconnect()
    await vi.advanceTimersByTimeAsync(0)
    expect(cursors).toEqual([0, 3])
    expect(source.getSnapshot()?.connection).toBe('connected')
    again()
  } finally { vi.useRealTimers() }
})

it('retains the attached descriptor, terminal state and exit code when switching tabs', async () => {
  const attached = { ...descriptor(), createdAt: 42, leaseGeneration: 4 }
  const connect = vi.fn(async () => success(attached))
  const remote = {
    connect,
    async *watch(sessionId: string, ptyId: string): AsyncIterable<PtyFrame> {
      yield { sessionId, ptyId, sequence: 2, kind: 'status', state: 'exited', exitCode: 0 }
      yield { sessionId, ptyId, sequence: 3, kind: 'closed', state: 'exited', reason: 'shell exited' }
    },
  } as unknown as PtyRemote
  const source = ptySource(remote, 'session', descriptor())
  const off = source.subscribe(() => {})
  await vi.waitFor(() => expect(source.getSnapshot()?.reason).toBe('shell exited'))
  off()
  const again = source.subscribe(() => {})
  expect(connect).toHaveBeenCalledOnce()
  expect(source.getSnapshot()).toMatchObject({ connection: 'disconnected', state: 'exited', reason: 'shell exited',
    descriptor: { createdAt: 42, state: 'exited', exitCode: 0, leaseGeneration: 4 } })
  again()
})

it('cancels pending retries on unsubscribe and can retry again after reattaching', async () => {
  vi.useFakeTimers()
  try {
    const connect = vi.fn(async () => success(descriptor()))
    const remote = { connect, async *watch() {} } as unknown as PtyRemote
    const source = ptySource(remote, 'session', descriptor())
    const off = source.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(1)
    off()
    expect(vi.getTimerCount()).toBe(0)
    const again = source.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(500)
    expect(connect).toHaveBeenCalledTimes(3)
    again()
    expect(vi.getTimerCount()).toBe(0)
  } finally { vi.useRealTimers() }
})

function writer() {
  const initial = { ...descriptor(), leaseOwner: 'agent' as const, leaseGeneration: 2 }
  const emit = Promise.withResolvers<PtyFrame>()
  const sendInput = vi.fn(async (_session: string, _pty: string, _token: string, _data: string, _signal: AbortSignal) => success('ok' as const))
  const nextLease = (generation: number): PtyLease => ({ owner: 'user', generation, token: 'lease-' + generation })
  const acquireInput = vi.fn(async () => success(nextLease(3)))
  const releaseInput = vi.fn(async () => success('ok' as const))
  const remote = {
    async connect() { return success(initial) },
    async *watch(_session: string, _pty: string, _after: number, signal: AbortSignal): AsyncIterable<PtyFrame> {
      yield await emit.promise
      await waitForAbort(signal)
    },
    acquireInput, releaseInput, sendInput,
  } as unknown as PtyRemote
  const source = ptySource(remote, 'session', descriptor())
  const off = source.subscribe(() => {})
  const signal = new AbortController().signal
  return { source, off, emit, nextLease, signal, sendInput, acquireInput, releaseInput }
}

it('delivers replay bytes without rolling back the attached or newly acquired lease generation', async () => {
  const { source, off, emit, nextLease, signal } = writer()
  const output = vi.fn()
  const stopOutput = source.onOutput(output)
  await vi.waitFor(() => expect(source.getSnapshot()).toMatchObject({ leaseOwner: 'agent', leaseGeneration: 2 }))
  await source.acquire('user', signal, true)
  emit.resolve({ sessionId: 'session', ptyId: 'pty', kind: 'data', sequence: 1,
    data: encodePtyBytes(Uint8Array.of(65)), leaseGeneration: 1, leaseOwner: 'agent' })
  await vi.waitFor(() => expect(output).toHaveBeenCalledWith(Uint8Array.of(65)))
  expect(source.getSnapshot()).toMatchObject({ lease: nextLease(3), leaseGeneration: 3, leaseOwner: 'user' })
  stopOutput()
  off()
})

it('ignores delayed acquire and release replies after a newer takeover', async () => {
  const { source, off, nextLease, signal, acquireInput, releaseInput } = writer()
  await vi.waitFor(() => expect(source.getSnapshot()?.connection).toBe('connected'))
  const first = Promise.withResolvers<ReturnType<typeof success<PtyLease>>>()
  acquireInput.mockReturnValueOnce(first.promise).mockResolvedValueOnce(success(nextLease(4)))
  const pending = source.acquire('user', signal, true)
  await source.acquire('user', signal, true)
  first.resolve(success(nextLease(3)))
  expect(await pending).toBeUndefined()
  expect(source.getSnapshot()?.lease).toEqual(nextLease(4))
  const released = Promise.withResolvers<ReturnType<typeof success<'ok'>>>()
  releaseInput.mockReturnValueOnce(released.promise)
  const releasing = source.release(signal)
  acquireInput.mockResolvedValueOnce(success(nextLease(6)))
  await source.acquire('user', signal, true)
  released.resolve(success('ok'))
  await releasing
  expect(source.getSnapshot()).toMatchObject({ lease: nextLease(6), leaseOwner: 'user', leaseGeneration: 6 })
  off()
})

it('releases a delayed acquire response when input was returned while it was pending', async () => {
  const { source, off, nextLease, signal, acquireInput, releaseInput } = writer()
  await vi.waitFor(() => expect(source.getSnapshot()?.connection).toBe('connected'))
  await source.acquire('user', signal, true)
  const acquired = Promise.withResolvers<ReturnType<typeof success<PtyLease>>>()
  acquireInput.mockReturnValueOnce(acquired.promise)
  const pending = source.acquire('user', signal, true)
  await source.release(signal)
  acquired.resolve(success(nextLease(4)))
  expect(await pending).toBeUndefined()
  expect(source.getSnapshot()?.lease).toBeUndefined()
  expect(releaseInput.mock.calls.map(call => call[2])).toEqual(['lease-3', 'lease-4'])
  off()
})

it.each(['write', 'release', 'unsubscribe', 'takeover', 'local-takeover', 'close'])('preserves input order across %s', async action => {
  const { source, off, emit, signal, sendInput } = writer()
  await vi.waitFor(() => expect(source.getSnapshot()?.connection).toBe('connected'))
  await source.acquire('user', signal, true)
  const gate = Promise.withResolvers<ReturnType<typeof success<'ok'>>>()
  sendInput.mockReturnValueOnce(gate.promise)
  const first = source.send(Uint8Array.of(0xe4, 0xbd), signal)
  const tail = Uint8Array.of(0xa0, 3)
  const second = source.send(tail, signal)
  tail.fill(0)
  await Promise.resolve()
  expect(sendInput).toHaveBeenCalledOnce()
  if (action === 'release') await source.release(signal)
  if (action === 'unsubscribe') off()
  if (action === 'local-takeover') await source.acquire('user', signal, true)
  if (action === 'takeover' || action === 'close') {
    emit.resolve({ sessionId: 'session', ptyId: 'pty', sequence: 4, leaseGeneration: 4,
      ...(action === 'takeover' ? { kind: 'status', state: 'connected', leaseOwner: 'agent' } : { kind: 'closed', state: 'exited' }) })
    await vi.waitFor(() => expect(source.getSnapshot()?.leaseGeneration).toBe(4))
  }
  gate.resolve(success('ok'))
  await first
  expect(await second).toBe(action === 'write' ? 'ok' : 'stale')
  const data = sendInput.mock.calls.map(call => Array.from(decodePtyBytes(call[3])))
  expect(data).toEqual(action === 'write' ? [[0xe4, 0xbd], [0xa0, 3]] : [[0xe4, 0xbd]])
  off()
})
