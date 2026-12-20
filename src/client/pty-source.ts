/** Client-side PTY stream with ordered byte decoding and reconnect fencing. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { PtyDescriptor, PtyFrame, PtyLease, PtyLeaseOwner, PtyRemote, PtyResult } from '../pty-wire.js'
import { decodePtyBytes, encodePtyBytes } from '../pty-wire.js'

export interface PtyTerminalSnapshot {
  readonly descriptor: PtyDescriptor
  readonly state: PtyDescriptor['state']
  readonly connection: 'connecting' | 'connected' | 'disconnected'
  readonly lease?: PtyLease
  readonly leaseOwner?: PtyLeaseOwner
  readonly leaseGeneration: number
  readonly reason?: string
}
export interface PtySource extends ObservableSnapshot<PtyTerminalSnapshot | undefined> {
  acquire(owner: PtyLeaseOwner, signal: AbortSignal, takeover?: boolean): Promise<PtyLease | undefined>
  release(signal: AbortSignal): Promise<PtyResult | undefined>
  send(bytes: Uint8Array, signal: AbortSignal): Promise<PtyResult | undefined>
  resize(cols: number, rows: number, signal: AbortSignal): Promise<PtyResult | undefined>
  onOutput(listener: (bytes: Uint8Array) => void): () => void
  disconnect(): void
  reconnect(): void
}

type RemoteValue<T> = { ok: true; value: T } | { ok: false; error?: unknown }
function isValue<T>(value: RemoteValue<T>): value is { ok: true; value: T } { return value.ok }
const MAX_OUTPUT_HISTORY_BYTES = 2 * 1024 * 1024

export function ptySource(remote: PtyRemote, sessionId: string, initial: PtyDescriptor): PtySource {
  const listeners = new Set<() => void>()
  const outputListeners = new Set<(bytes: Uint8Array) => void>()
  const outputHistory: Uint8Array[] = []
  let outputHistoryBytes = 0
  let latest: PtyTerminalSnapshot | undefined = { descriptor: initial, state: initial.state, connection: 'disconnected',
    ...(initial.leaseOwner ? { leaseOwner: initial.leaseOwner } : {}), leaseGeneration: initial.leaseGeneration }
  let owner: AbortController | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 500
  let descriptor = initial
  let lease: PtyLease | undefined
  let sequence = 0

  function publish(value: PtyTerminalSnapshot | undefined) {
    latest = value
    for (const notify of listeners) notify()
  }
  function update(patch: Partial<PtyTerminalSnapshot>) {
    if (!latest) return
    publish({ ...latest, ...patch, descriptor: { ...latest.descriptor, ...patch.descriptor } })
  }
  function reconnectLater(signal: AbortSignal) {
    if (signal.aborted || retry) return
    update({ connection: 'disconnected', state: 'disconnected', reason: 'connection-lost' })
    retry = setTimeout(() => { retry = undefined; void connect(signal) }, delay)
    delay = Math.min(15_000, delay * 2)
  }
  async function connect(signal: AbortSignal) {
    if (signal.aborted) return
    update({ connection: 'connecting' })
    try {
      const attached = await remote.connect(sessionId, descriptor.ptyId, signal)
      if (signal.aborted) return
      if (!isValue(attached)) {
        const code = (attached as { error?: { code?: string } }).error?.code
        const reason = code === 'remote-access/denied' ? 'credential-revoked' : 'identity-unverified'
        update({ connection: 'disconnected', state: 'invalid', reason, lease: undefined, leaseOwner: undefined })
        return
      }
      if (!sameIdentity(descriptor, attached.value)) {
        update({ connection: 'disconnected', state: 'invalid', reason: 'identity-unverified', lease: undefined, leaseOwner: undefined })
        return
      }
      descriptor = attached.value
      update({ descriptor, state: descriptor.state, connection: 'connected', reason: undefined })
      delay = 500
      for await (const frame of remote.watch(sessionId, descriptor.ptyId, sequence, signal)) {
        if (signal.aborted || frame.sessionId !== sessionId || frame.ptyId !== descriptor.ptyId || frame.sequence <= sequence) continue
        sequence = frame.sequence
        if (frame.leaseGeneration !== undefined) {
          if (lease && (frame.leaseGeneration !== lease.generation || frame.leaseOwner !== lease.owner)) lease = undefined
          update({ leaseOwner: frame.leaseOwner, leaseGeneration: frame.leaseGeneration,
            lease, descriptor: { ...descriptor, leaseOwner: frame.leaseOwner, leaseGeneration: frame.leaseGeneration } })
        }
        if (frame.kind === 'data' && frame.data !== undefined) {
          const bytes = decodePtyBytes(frame.data)
          if (bytes.byteLength) publishOutput(bytes)
        } else if (frame.kind === 'status' && frame.state) {
          update({ state: frame.state, reason: frame.reason,
            ...(frame.exitCode === undefined ? {} : { descriptor: { ...descriptor, exitCode: frame.exitCode } }),
            ...(frame.state === 'disconnected' ? { connection: 'disconnected' as const } : {}) })
          if (frame.state === 'disconnected') {
            reconnectLater(signal)
            return
          }
          if (frame.state === 'expired' || frame.state === 'invalid' || frame.state === 'exited') return
        } else if (frame.kind === 'closed') {
          const state = frame.state ?? 'exited'
          update({ state, connection: 'disconnected', reason: frame.reason,
            ...(frame.exitCode === undefined ? {} : { descriptor: { ...descriptor, exitCode: frame.exitCode } }) })
          if (state === 'paused' || state === 'disconnected') reconnectLater(signal)
          return
        }
      }
      if (!signal.aborted) reconnectLater(signal)
    } catch (error) {
      if (!signal.aborted) {
        if ((error as { code?: string })?.code === 'remote-access/denied') {
          update({ connection: 'disconnected', state: 'invalid', reason: 'credential-revoked', lease: undefined, leaseOwner: undefined })
        } else reconnectLater(signal)
      }
    }
  }
  async function call<T>(run: () => Promise<RemoteValue<T>>): Promise<T | undefined> {
    const result = await run()
    if (!isValue(result)) return undefined
    return result.value
  }
  function publishOutput(bytes: Uint8Array): void {
    const copy = new Uint8Array(bytes)
    outputHistory.push(copy)
    outputHistoryBytes += copy.byteLength
    let trimmed = false
    while (outputHistoryBytes > MAX_OUTPUT_HISTORY_BYTES && outputHistory.length) {
      outputHistoryBytes -= outputHistory.shift()?.byteLength ?? 0
      trimmed = true
    }
    if (trimmed) update({ reason: 'output-history-truncated' })
    for (const listener of [...outputListeners]) {
      try { listener(new Uint8Array(copy)) } catch { /* UI teardown cannot interrupt the remote stream. */ }
    }
  }
  const source: PtySource = {
    getSnapshot: () => latest,
    subscribe(listener) {
      const notify = () => listener()
      listeners.add(notify)
      if (!latest) latest = { descriptor, state: descriptor.state, connection: 'disconnected',
        ...(descriptor.leaseOwner ? { leaseOwner: descriptor.leaseOwner } : {}), leaseGeneration: descriptor.leaseGeneration }
      if (!owner && canConnect(descriptor.state)) {
        owner = new AbortController()
        void connect(owner.signal)
      }
      let active = true
      return () => {
        if (!active) return
        active = false
        listeners.delete(notify)
        if (listeners.size) return
        if (lease) {
          const token = lease.token
          lease = undefined
          void remote.releaseInput(sessionId, descriptor.ptyId, token, AbortSignal.timeout(5_000)).catch(() => {})
        }
        clearTimeout(retry)
        owner?.abort()
        owner = undefined
        latest = undefined
      }
    },
    async acquire(nextOwner, signal, takeover = false) {
      const acquired = await call(() => remote.acquireInput(sessionId, descriptor.ptyId, nextOwner, takeover, signal))
      if (!acquired) return
      if (listeners.size === 0) {
        void remote.releaseInput(sessionId, descriptor.ptyId, acquired.token, AbortSignal.timeout(5_000)).catch(() => {})
        return
      }
      lease = acquired
      update({ lease, leaseOwner: acquired.owner, leaseGeneration: acquired.generation })
      return acquired
    },
    async release(signal) {
      if (!lease) return
      const token = lease.token
      lease = undefined
      const result = await call(() => remote.releaseInput(sessionId, descriptor.ptyId, token, signal))
      update({ lease: undefined, leaseOwner: undefined })
      return result
    },
    async send(bytes, signal) {
      if (!lease) return 'lease-missing'
      const token = lease.token
      const result = await call(() => remote.sendInput(sessionId, descriptor.ptyId, token, encodePtyBytes(bytes), signal))
      if (result === 'lease-missing' || result === 'stale' || result === 'credential-revoked' || result === 'invalid-selection') {
        lease = undefined
        update({ lease: undefined, leaseOwner: undefined })
      }
      return result
    },
    async resize(cols, rows, signal) {
      return call(() => remote.resize(sessionId, descriptor.ptyId, cols, rows, signal))
    },
    onOutput(listener) {
      outputListeners.add(listener)
      for (const bytes of outputHistory) listener(new Uint8Array(bytes))
      return () => outputListeners.delete(listener)
    },
    disconnect() {
      clearTimeout(retry)
      retry = undefined
      const previous = owner
      owner = undefined
      previous?.abort()
      if (!latest) return
      descriptor = { ...descriptor, state: 'disconnected' }
      update({ descriptor, state: 'disconnected', connection: 'disconnected', reason: 'detached' })
    },
    reconnect() {
      if (!latest || (latest.state !== 'disconnected' && latest.state !== 'paused')) return
      clearTimeout(retry)
      retry = undefined
      const previous = owner
      owner = new AbortController()
      previous?.abort()
      void connect(owner.signal)
    },
  }
  return source
}

function canConnect(state: PtyDescriptor['state']): boolean {
  return state !== 'paused' && state !== 'expired' && state !== 'invalid' && state !== 'exited'
}

function sameIdentity(expected: PtyDescriptor, actual: PtyDescriptor): boolean {
  return actual.sessionId === expected.sessionId && actual.ptyId === expected.ptyId
    && actual.sandboxId === expected.sandboxId && actual.selectionId === expected.selectionId
    && actual.pid === expected.pid && actual.cwd === expected.cwd
}
