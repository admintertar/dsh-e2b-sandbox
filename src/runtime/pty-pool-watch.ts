/** Read-only PTY subscriptions preserve output across sandbox lifecycle locks. */
import type { PtyCore, PtyFrame as CoreFrame, PtyIdentity } from './pty-core.js'
import type { PtyFrame, PtyLeaseOwner, PtyResult } from '../pty-wire.js'

export type WatchFailure = { readonly lifecycleActive: true } | { readonly code: PtyResult; readonly reason: string }
export interface PtyWatchEntry {
  readonly ptyId: string
  readonly identity: PtyIdentity
  readonly core: PtyCore
  readonly history: CoreFrame[]
  readonly droppedThrough: number
}
interface WatchOptions {
  readonly entry: PtyWatchEntry
  readonly sessionId: string
  readonly afterSequence: number
  readonly signal: AbortSignal
  readonly check: () => Promise<WatchFailure | undefined>
  readonly invalidate: (failure: Extract<WatchFailure, { code: PtyResult }>) => CoreFrame[]
  readonly toFrame: (source: CoreFrame) => PtyFrame
}

const MAX_PENDING_FRAMES = 512
const MAX_PENDING_BYTES = 1024 * 1024
const LIFECYCLE_CHECK_MS = 50
const RECONNECT_SETTLE_MS = 100
const ABORTED = Symbol('aborted')

export async function* watchPty(options: WatchOptions): AsyncIterable<PtyFrame> {
  const { entry, sessionId, afterSequence, signal, check, invalidate, toFrame } = options
  const queue = new Map<number, PtyFrame>()
  const dataSizes = new Map<number, number>()
  let pendingBytes = 0
  let droppedThrough = entry.droppedThrough
  let truncationSequence: number | undefined
  let wake: (() => void) | undefined
  let lastSequence = afterSequence
  let wasLifecycleActive = false
  let settlingAfterLifecycle = false

  const remove = (sequence: number): PtyFrame | undefined => {
    const value = queue.get(sequence)
    if (!value) return
    queue.delete(sequence)
    pendingBytes -= dataSizes.get(sequence) ?? 0
    dataSizes.delete(sequence)
    if (sequence === truncationSequence) truncationSequence = undefined
    return value
  }
  const makeTruncation = (sequence: number): PtyFrame => {
    const snapshot = entry.core.snapshot()
    return { sessionId, ptyId: entry.ptyId, sequence, kind: 'status', state: snapshot.state,
      reason: 'output-history-truncated', leaseGeneration: snapshot.leaseGeneration,
      ...(snapshot.lease ? { leaseOwner: snapshot.lease.owner as PtyLeaseOwner } : {}) }
  }
  const noteDropped = (sequence: number): void => {
    droppedThrough = Math.max(droppedThrough, sequence)
    if (droppedThrough <= lastSequence) return
    if (truncationSequence !== undefined) remove(truncationSequence)
    const marker = Math.max(lastSequence + 1, droppedThrough)
    queue.set(marker, makeTruncation(marker))
    truncationSequence = marker
  }
  const add = (value: PtyFrame, dataBytes = 0): void => {
    if (value.sequence <= lastSequence || queue.has(value.sequence)) return
    queue.set(value.sequence, value)
    if (dataBytes > 0) {
      dataSizes.set(value.sequence, dataBytes)
      pendingBytes += dataBytes
    }
    trim()
    wake?.()
  }
  const trim = (): void => {
    while (pendingBytes > MAX_PENDING_BYTES || queue.size > MAX_PENDING_FRAMES) {
      const candidate = [...queue.values()].find(value => value.sequence !== truncationSequence && value.kind !== 'closed')
      if (!candidate) return
      remove(candidate.sequence)
      noteDropped(candidate.sequence)
    }
  }
  const push = (source: CoreFrame): void => {
    add(toFrame(source), source.kind === 'data' ? source.data?.byteLength ?? 0 : 0)
  }
  const waitForEvent = (timeout: number): Promise<void> => new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (): void => {
      if (timer) clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      if (wake === finish) wake = undefined
      resolve()
    }
    wake = finish
    signal.addEventListener('abort', finish, { once: true })
    timer = setTimeout(finish, timeout)
    if (signal.aborted) finish()
  })
  const off = entry.core.subscribe(push)
  const abort = (): void => { wake?.(); wake = undefined }
  signal.addEventListener('abort', abort, { once: true })
  const heartbeat = entry.core.isTerminal ? undefined : setInterval(() => push(entry.core.emitHeartbeat()), 15_000)
  heartbeat?.unref?.()

  try {
    for (const item of entry.history) if (item.sequence > afterSequence) push(item)
    if (droppedThrough > afterSequence) {
      const marker = Math.max(afterSequence + 1, droppedThrough)
      add(makeTruncation(marker))
      truncationSequence = marker
    }
    if (entry.core.isTerminal && !entry.core.closedFrame) entry.core.close(entry.core.snapshot().reason ?? 'PTY ended')
    if (entry.core.closedFrame && entry.core.closedFrame.sequence > afterSequence) push(entry.core.closedFrame)
    const first = await checkOrAbort(check, signal)
    if (first === ABORTED || signal.aborted) return
    if (first && 'code' in first) {
      yield* closeAfterFailure(first)
      return
    }
    wasLifecycleActive = !!first && 'lifecycleActive' in first
    if (!wasLifecycleActive && !entry.core.closedFrame) push(entry.core.emitSnapshot())
    if (entry.core.closedFrame?.sequence !== undefined && entry.core.closedFrame.sequence <= afterSequence) return

    while (!signal.aborted) {
      const current = await checkOrAbort(check, signal)
      if (current === ABORTED || signal.aborted) return
      if (current && 'lifecycleActive' in current) {
        wasLifecycleActive = true
        const closed = [...queue.values()].find(value => value.kind === 'closed')
        if (closed) {
          discardForClose(closed.sequence)
          yield* drainQueue()
          return
        }
        await waitForEvent(LIFECYCLE_CHECK_MS)
        continue
      }
      if (current) {
        yield* closeAfterFailure(current)
        return
      }
      if (wasLifecycleActive) {
        wasLifecycleActive = false
        settlingAfterLifecycle = true
        const state = entry.core.state
        const hasCurrentStatus = [...queue.values()].some(value => value.kind === 'status' && value.state === state)
        if (!hasCurrentStatus && !entry.core.closedFrame) push(entry.core.emitSnapshot())
      }
      const next = oldest()
      if (!next) {
        await waitForEvent(LIFECYCLE_CHECK_MS)
        continue
      }
      if (next.kind === 'status' && next.state === 'disconnected' && entry.core.state === 'connected') {
        remove(next.sequence)
        lastSequence = next.sequence
        continue
      }
      if (next.kind === 'status' && next.state === 'disconnected' && settlingAfterLifecycle) {
        settlingAfterLifecycle = false
        await waitForEvent(RECONNECT_SETTLE_MS)
        continue
      }
      remove(next.sequence)
      lastSequence = next.sequence
      yield next
      if (next.kind === 'closed') return
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat)
    signal.removeEventListener('abort', abort)
    off()
    wake?.()
  }

  function oldest(): PtyFrame | undefined {
    let sequence = Infinity
    for (const key of queue.keys()) if (key < sequence) sequence = key
    return sequence === Infinity ? undefined : queue.get(sequence)
  }
  function discardForClose(closedSequence: number): void {
    let lastDroppedData: number | undefined
    for (const value of [...queue.values()]) {
      if (value.sequence >= closedSequence || value.kind === 'closed'
        || value.state === 'paused' || value.state === 'expired' || value.state === 'invalid' || value.state === 'exited') continue
      remove(value.sequence)
      if (value.kind === 'data') lastDroppedData = Math.max(lastDroppedData ?? 0, value.sequence)
    }
    if (lastDroppedData !== undefined) noteDropped(lastDroppedData)
  }
  async function* drainQueue(): AsyncGenerator<PtyFrame> {
    while (!signal.aborted) {
      const next = oldest()
      if (!next) return
      remove(next.sequence)
      if (next.sequence <= lastSequence) continue
      lastSequence = next.sequence
      yield next
      if (next.kind === 'closed') return
    }
  }
  async function* closeAfterFailure(failure: Extract<WatchFailure, { code: PtyResult }>): AsyncGenerator<PtyFrame> {
    queue.clear()
    dataSizes.clear()
    pendingBytes = 0
    truncationSequence = undefined
    for (const value of invalidate(failure).map(toFrame).sort((left, right) => left.sequence - right.sequence)) {
      if (signal.aborted) return
      if (value.sequence <= lastSequence) continue
      lastSequence = value.sequence
      yield value
      if (value.kind === 'closed') return
    }
  }
}

async function checkOrAbort(
  check: () => Promise<WatchFailure | undefined>, signal: AbortSignal,
): Promise<WatchFailure | undefined | typeof ABORTED> {
  if (signal.aborted) return ABORTED
  let onAbort!: () => void
  const canceled = new Promise<typeof ABORTED>(resolve => { onAbort = () => resolve(ABORTED) })
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    return await Promise.race([Promise.resolve().then(check), canceled])
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}
