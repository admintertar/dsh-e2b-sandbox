import { expect, it, vi } from 'vitest'
import { PtyCore, type PtyFrame as CoreFrame } from '../src/runtime/pty-core.js'
import { watchPty, type PtyWatchEntry, type WatchFailure } from '../src/runtime/pty-pool-watch.js'
import { decodePtyBytes, encodePtyBytes, type PtyFrame } from '../src/pty-wire.js'

function fixture() {
  const core = new PtyCore({ sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', connection: 'connection', pid: 7, cwd: '/workspace' })
  const history: CoreFrame[] = []
  core.subscribe(value => { if (value.kind === 'data') history.push(value) })
  core.markConnected()
  const entry: PtyWatchEntry = { core, ptyId: 'pty', identity: core.identity, history, droppedThrough: 0 }
  let failure: WatchFailure | undefined
  const check = vi.fn(async () => failure)
  const invalidate = vi.fn((value: Extract<WatchFailure, { code: string }>) => {
    const change = value.code === 'sandbox-paused' ? core.markPaused(value.reason)
      : value.code === 'sandbox-expired' ? core.markExpired(value.reason) : core.markInvalid(value.reason)
    const status = change.ok ? change.value : core.emitSnapshot()
    return [status, core.close(value.reason)]
  })
  const toFrame = (source: CoreFrame): PtyFrame => ({
    sessionId: 'session', ptyId: 'pty', sequence: source.sequence, kind: source.kind,
    ...(source.state ? { state: source.state } : {}), ...(source.reason ? { reason: source.reason } : {}),
    ...(source.data ? { data: encodePtyBytes(source.data) } : {}), leaseGeneration: source.leaseGeneration,
  })
  function observe(afterSequence = 0) {
    const controller = new AbortController()
    const iterator = watchPty({ entry, sessionId: 'session', afterSequence, signal: controller.signal, check, invalidate, toFrame })[Symbol.asyncIterator]()
    return { controller, iterator }
  }
  return { core, history, entry, check, invalidate, observe, setFailure(value?: WatchFailure) { failure = value } }
}

function data(frame: IteratorResult<PtyFrame>): number[] {
  expect(frame.done).toBe(false)
  expect(frame.value.kind).toBe('data')
  return Array.from(decodePtyBytes(frame.value.data!))
}

it('retains both queued and newly arrived output during a renewal lock and drains in sequence after checking again', async () => {
  const value = fixture()
  const { iterator } = value.observe()
  await iterator.next()
  value.core.appendData(Uint8Array.of(1))
  value.setFailure({ lifecycleActive: true })
  const pending = iterator.next()
  let received = false
  void pending.then(() => { received = true })
  value.core.appendData(Uint8Array.of(2))
  value.core.appendData(Uint8Array.of(3))
  await new Promise(resolve => setTimeout(resolve, 70))
  expect(received).toBe(false)
  value.setFailure(undefined)
  const frames = [await pending, await iterator.next(), await iterator.next()]
  expect(frames.map(data)).toEqual([[1], [2], [3]])
  expect(frames.map(item => item.value.sequence)).toEqual([3, 4, 5])
  expect(value.check.mock.calls.length).toBeGreaterThan(3)
  await iterator.return?.()
})

it('subscribes during a renewal lock and includes replayed and live bytes after release', async () => {
  const value = fixture()
  value.core.appendData(Uint8Array.of(1))
  value.setFailure({ lifecycleActive: true })
  const { iterator } = value.observe()
  const pending = iterator.next()
  await new Promise(resolve => setTimeout(resolve, 10))
  value.core.appendData(Uint8Array.of(2))
  value.setFailure(undefined)
  expect(data(await pending)).toEqual([1])
  expect(data(await iterator.next())).toEqual([2])
  await iterator.return?.()
})

it('ignores a stale disconnected status when the PTY has reconnected during the lock', async () => {
  const value = fixture()
  const { iterator } = value.observe()
  await iterator.next()
  value.setFailure({ lifecycleActive: true })
  value.core.markDisconnected()
  const pending = iterator.next()
  await new Promise(resolve => setTimeout(resolve, 10))
  value.core.markConnected()
  value.setFailure(undefined)
  await expect(pending).resolves.toMatchObject({ done: false, value: { kind: 'status', state: 'connected' } })
  await iterator.return?.()
})

it.each(['paused', 'expired'] as const)('delivers %s and closes during a lifecycle lock without leaking queued bytes', async state => {
  const value = fixture()
  const { iterator } = value.observe()
  await iterator.next()
  value.setFailure({ lifecycleActive: true })
  const pending = iterator.next()
  await new Promise(resolve => setTimeout(resolve, 10))
  if (state === 'paused') value.core.markPaused()
  else value.core.markExpired()
  value.core.close()
  await expect(pending).resolves.toMatchObject({ done: false, value: { kind: 'status', state } })
  await expect(iterator.next()).resolves.toMatchObject({ done: false, value: { kind: 'closed', state } })
  await expect(iterator.next()).resolves.toMatchObject({ done: true })
})

it('rechecks authorization before buffered data and never sends it after the selection changes', async () => {
  const value = fixture()
  const { iterator } = value.observe()
  await iterator.next()
  value.setFailure({ lifecycleActive: true })
  value.core.appendData(Uint8Array.of(99))
  const pending = iterator.next()
  await new Promise(resolve => setTimeout(resolve, 10))
  value.setFailure({ code: 'invalid-selection', reason: 'selection changed' })
  await expect(pending).resolves.toMatchObject({ done: false, value: { kind: 'status', state: 'invalid' } })
  await expect(iterator.next()).resolves.toMatchObject({ value: { kind: 'closed', state: 'invalid' } })
  await expect(iterator.next()).resolves.toMatchObject({ done: true })
})

it('aborts one blocked subscriber independently and wakes a read even when its authorization check is still pending', async () => {
  const value = fixture()
  const first = value.observe()
  const second = value.observe()
  await first.iterator.next()
  await second.iterator.next()
  await first.iterator.next()
  const pending = first.iterator.next()
  first.controller.abort()
  await expect(pending).resolves.toMatchObject({ done: true })
  value.core.appendData(Uint8Array.of(50))
  expect(data(await second.iterator.next())).toEqual([50])
  await second.iterator.return?.()
  const hanging = value.observe()
  value.check.mockImplementationOnce(() => new Promise(() => {}))
  const blocked = hanging.iterator.next()
  await Promise.resolve()
  hanging.controller.abort()
  await expect(blocked).resolves.toMatchObject({ done: true })
})

it('bounds a slow subscriber backlog and emits one truncation marker before recent bytes', async () => {
  const value = fixture()
  const { iterator } = value.observe()
  await iterator.next()
  for (let index = 0; index < 600; index++) value.core.appendData(Uint8Array.of(index % 250))
  const gap = await iterator.next()
  expect(gap.value).toMatchObject({ kind: 'status', reason: 'output-history-truncated' })
  expect(gap.value.sequence).toBeGreaterThan(2)
  const next = await iterator.next()
  expect(next.value.sequence).toBe(gap.value.sequence + 1)
  expect(data(next)).toEqual([(gap.value.sequence - 2) % 250])
  await iterator.return?.()
})
