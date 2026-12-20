import { expect, it, vi } from 'vitest'
import type { PtyDescriptor, PtyFrame, PtyLease, PtyRemote } from '../src/pty-wire.js'
import { encodePtyBytes } from '../src/pty-wire.js'
import { ptySource } from '../src/client/pty-source.js'

function descriptor(): PtyDescriptor {
  return { sessionId: 'session', ptyId: 'pty', sandboxId: 'sandbox', selectionId: 'selection', pid: 42,
    cwd: '/workspace', state: 'connected', sequence: 1, leaseGeneration: 0, createdAt: 1 }
}

function waitForAbort(signal: AbortSignal): Promise<void> {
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
