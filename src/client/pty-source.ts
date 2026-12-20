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
  let owner: AbortController | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 500
  let descriptor = initial
  let lease: PtyLease | undefined
  let input = new AbortController()
  let inputRevision = 0
  let writes = Promise.resolve()
  let sequence = 0
  let latest: PtyTerminalSnapshot | undefined = snapshot('disconnected')

  function snapshot(connection: PtyTerminalSnapshot['connection']): PtyTerminalSnapshot {
    const { state, reason, leaseOwner, leaseGeneration } = descriptor
    return { descriptor, state, reason, leaseOwner, leaseGeneration, connection, lease }
  }
  function update(patch: Partial<PtyDescriptor>, connection = latest?.connection ?? 'disconnected') {
    descriptor = { ...descriptor, ...patch }
    latest = snapshot(connection)
    for (const notify of listeners) notify()
  }
  function cancelInput() {
    inputRevision += 1
    input.abort()
    input = new AbortController()
    writes = Promise.resolve()
    lease = undefined
  }
  function returnLease(token: string) {
    void remote.releaseInput(sessionId, descriptor.ptyId, token, AbortSignal.timeout(5_000)).catch(() => {})
  }
  function stopObservation() {
    clearTimeout(retry)
    retry = undefined
    owner?.abort()
    owner = undefined
    if (lease) {
      returnLease(lease.token)
      descriptor = { ...descriptor, leaseOwner: undefined }
    }
    cancelInput()
  }
  function applyStatus(frame: PtyFrame, state: PtyDescriptor['state']) {
    if (state !== 'connected') cancelInput()
    update({ state, reason: frame.reason, sequence: frame.sequence,
      exitCode: frame.exitCode ?? descriptor.exitCode,
      leaseOwner: state === 'connected' ? descriptor.leaseOwner : undefined,
    }, state === 'connected' ? 'connected' : 'disconnected')
  }
  function reconnectLater(signal: AbortSignal) {
    if (signal.aborted || retry || !canConnect(descriptor.state)) return
    if (lease) returnLease(lease.token)
    cancelInput()
    retry = setTimeout(() => source.reconnect(), delay)
    delay = Math.min(15_000, delay * 2)
    update({ state: 'disconnected', reason: 'connection-lost', leaseOwner: undefined }, 'disconnected')
  }
  async function connect(signal: AbortSignal) {
    if (signal.aborted) return
    update({ state: 'connecting', reason: undefined }, 'connecting')
    try {
      const attached = await remote.connect(sessionId, descriptor.ptyId, signal)
      if (signal.aborted) return
      if (!isValue(attached)) {
        const code = (attached as { error?: { code?: string } }).error?.code
        const reason = code === 'remote-access/denied' ? 'credential-revoked' : 'identity-unverified'
        update({ state: 'invalid', reason, leaseOwner: undefined }, 'disconnected')
        return
      }
      if (!sameIdentity(descriptor, attached.value)) {
        update({ state: 'invalid', reason: 'identity-unverified', leaseOwner: undefined }, 'disconnected')
        return
      }
      const current = attached.value
      const olderLease = current.leaseGeneration < descriptor.leaseGeneration
      update({ ...current, reason: current.reason,
        leaseOwner: olderLease ? descriptor.leaseOwner : current.leaseOwner,
        leaseGeneration: Math.max(current.leaseGeneration, descriptor.leaseGeneration),
      }, current.state === 'connected' ? 'connected' : 'disconnected')
      if (!canConnect(current.state)) return
      delay = 500
      for await (const frame of remote.watch(sessionId, descriptor.ptyId, sequence, signal)) {
        if (signal.aborted) return
        if (frame.sessionId !== sessionId || frame.ptyId !== descriptor.ptyId || frame.sequence <= sequence) continue
        sequence = frame.sequence
        // History replays output from before attach. Only a newer generation can change the writer.
        if (frame.leaseGeneration !== undefined && frame.leaseGeneration > descriptor.leaseGeneration) {
          cancelInput()
          update({ leaseOwner: frame.leaseOwner, leaseGeneration: frame.leaseGeneration })
        }
        if (frame.kind === 'data' && frame.data !== undefined) {
          const bytes = decodePtyBytes(frame.data)
          if (bytes.byteLength) publishOutput(bytes)
        } else if (frame.kind === 'status' && frame.state) {
          applyStatus(frame, frame.state)
          if (frame.state === 'disconnected') {
            reconnectLater(signal)
            return
          }
        } else if (frame.kind === 'closed') {
          const state = canConnect(descriptor.state) ? frame.state ?? 'exited' : descriptor.state
          applyStatus(frame, state)
          if (state === 'disconnected') reconnectLater(signal)
          return
        }
      }
      if (!signal.aborted) reconnectLater(signal)
    } catch (error) {
      if (!signal.aborted && canConnect(descriptor.state)) {
        if ((error as { code?: string })?.code === 'remote-access/denied') {
          cancelInput()
          update({ state: 'invalid', reason: 'credential-revoked', leaseOwner: undefined }, 'disconnected')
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
      if (!latest) latest = snapshot('disconnected')
      if (!owner && canConnect(descriptor.state) && descriptor.reason !== 'detached') {
        owner = new AbortController()
        void connect(owner.signal)
      }
      let active = true
      return () => {
        if (!active) return
        active = false
        listeners.delete(notify)
        if (listeners.size) return
        stopObservation()
        latest = undefined
      }
    },
    async acquire(nextOwner, signal, takeover = false) {
      const observation = owner
      const revision = inputRevision
      const generation = descriptor.leaseGeneration
      if (!observation || latest?.connection !== 'connected' || signal.aborted) return
      const acquired = await call(() => remote.acquireInput(sessionId, descriptor.ptyId, nextOwner, takeover, signal))
      if (!acquired) return
      if (observation !== owner || signal.aborted || latest?.connection !== 'connected'
        || (revision !== inputRevision && generation === descriptor.leaseGeneration)
        || acquired.generation < descriptor.leaseGeneration
        || (acquired.generation === descriptor.leaseGeneration && acquired.owner !== descriptor.leaseOwner)) {
        returnLease(acquired.token)
        return
      }
      cancelInput()
      lease = acquired
      update({ leaseOwner: acquired.owner, leaseGeneration: acquired.generation })
      return acquired
    },
    async release(signal) {
      if (!lease) return
      const token = lease.token
      cancelInput()
      update({ leaseOwner: undefined })
      return call(() => remote.releaseInput(sessionId, descriptor.ptyId, token, signal))
    },
    async send(bytes, signal) {
      if (!lease || latest?.connection !== 'connected') return 'lease-missing'
      const token = lease.token
      const data = encodePtyBytes(bytes)
      const lifetime = AbortSignal.any([signal, input.signal])
      const write = writes.then(async (): Promise<PtyResult | undefined> => {
        if (lifetime.aborted || lease?.token !== token) return 'stale'
        const result = await call(() => remote.sendInput(sessionId, descriptor.ptyId, token, data, lifetime))
        if (lease?.token !== token) return 'stale'
        if (result === 'lease-missing' || result === 'stale' || result === 'credential-revoked' || result === 'invalid-selection') {
          cancelInput()
          update({ leaseOwner: undefined })
        }
        return result
      })
      writes = write.then(() => {}, () => {})
      return write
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
      stopObservation()
      if (latest && canConnect(descriptor.state)) update({ state: 'disconnected', reason: 'detached' }, 'disconnected')
    },
    reconnect() {
      if (!latest || (latest.state !== 'disconnected' && latest.state !== 'paused')) return
      stopObservation()
      owner = new AbortController()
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
