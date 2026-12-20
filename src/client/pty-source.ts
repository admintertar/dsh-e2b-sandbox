/** Client-side PTY stream with ordered byte decoding and reconnect fencing. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { PtyDescriptor, PtyFrame, PtyLease, PtyLeaseOwner, PtyRemote, PtyResult } from '../pty-wire.js'
import { decodePtyBytes, encodePtyBytes } from '../pty-wire.js'

export interface PtyTerminalSnapshot {
  readonly descriptor: PtyDescriptor
  readonly output: string
  readonly state: PtyDescriptor['state']
  readonly connection: 'connecting' | 'connected' | 'disconnected'
  readonly lease?: PtyLease
  readonly reason?: string
}
export interface PtySource extends ObservableSnapshot<PtyTerminalSnapshot | undefined> {
  acquire(owner: PtyLeaseOwner, signal: AbortSignal, takeover?: boolean): Promise<PtyLease | undefined>
  release(signal: AbortSignal): Promise<PtyResult | undefined>
  send(bytes: Uint8Array, signal: AbortSignal): Promise<PtyResult | undefined>
  resize(cols: number, rows: number, signal: AbortSignal): Promise<PtyResult | undefined>
  reconnect(): void
}

type RemoteValue<T> = { ok: true; value: T } | { ok: false; error?: unknown }
function isValue<T>(value: RemoteValue<T>): value is { ok: true; value: T } { return value.ok }

export function ptySource(remote: PtyRemote, sessionId: string, initial: PtyDescriptor): PtySource {
  const listeners = new Set<() => void>()
  let latest: PtyTerminalSnapshot | undefined = { descriptor: initial, output: '', state: initial.state, connection: 'disconnected' }
  let owner: AbortController | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 500
  let descriptor = initial
  let lease: PtyLease | undefined
  let sequence = initial.sequence
  let decoder = new TextDecoder()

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
    update({ connection: 'disconnected', reason: 'connection-lost' })
    retry = setTimeout(() => { retry = undefined; void connect(signal) }, delay)
    delay = Math.min(15_000, delay * 2)
  }
  async function connect(signal: AbortSignal) {
    if (signal.aborted) return
    update({ connection: 'connecting' })
    try {
      const attached = await remote.connect(sessionId, descriptor.ptyId, signal)
      if (!isValue(attached)) {
        update({ connection: 'disconnected', state: 'invalid', reason: 'identity-unverified' })
        return
      }
      descriptor = attached.value
      sequence = Math.max(sequence, descriptor.sequence)
      decoder = new TextDecoder()
      update({ descriptor, state: descriptor.state, connection: 'connected', reason: undefined })
      delay = 500
      for await (const frame of remote.watch(sessionId, descriptor.ptyId, signal)) {
        if (signal.aborted || frame.sessionId !== sessionId || frame.ptyId !== descriptor.ptyId || frame.sequence < sequence) continue
        sequence = frame.sequence
        if (frame.kind === 'data' && frame.data !== undefined) {
          const bytes = decodePtyBytes(frame.data)
          const text = decoder.decode(bytes, { stream: true })
          if (text) update({ output: (latest?.output ?? '') + text })
        } else if (frame.kind === 'status' && frame.state) {
          update({ state: frame.state, reason: frame.reason })
        } else if (frame.kind === 'closed') {
          update({ state: frame.state ?? 'exited', connection: 'disconnected', reason: frame.reason })
          return
        }
      }
      if (!signal.aborted) reconnectLater(signal)
    } catch (error) {
      if (!signal.aborted) {
        const reason = (error as { code?: string })?.code === 'remote-access/denied' ? 'credential-revoked' : 'connection-lost'
        update({ connection: 'disconnected', reason })
        reconnectLater(signal)
      }
    }
  }
  async function call<T>(run: () => Promise<RemoteValue<T>>): Promise<T | undefined> {
    const result = await run()
    if (!isValue(result)) return undefined
    return result.value
  }
  const source: PtySource = {
    getSnapshot: () => latest,
    subscribe(listener) {
      listeners.add(listener)
      if (!owner) {
        owner = new AbortController()
        void connect(owner.signal)
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size) return
        clearTimeout(retry)
        owner?.abort()
        owner = undefined
        latest = undefined
      }
    },
    async acquire(nextOwner, signal, takeover = false) {
      const acquired = await call(() => remote.acquireInput(sessionId, descriptor.ptyId, nextOwner, takeover, signal))
      if (!acquired) return
      lease = acquired
      update({ lease })
      return acquired
    },
    async release(signal) {
      if (!lease) return
      const token = lease.token
      lease = undefined
      const result = await call(() => remote.releaseInput(sessionId, descriptor.ptyId, token, signal))
      update({ lease: undefined })
      return result
    },
    async send(bytes, signal) {
      if (!lease) return 'lease-missing'
      const token = lease.token
      return call(() => remote.sendInput(sessionId, descriptor.ptyId, token, encodePtyBytes(bytes), signal))
    },
    async resize(cols, rows, signal) {
      return call(() => remote.resize(sessionId, descriptor.ptyId, cols, rows, signal))
    },
    reconnect() {
      if (!owner) { owner = new AbortController(); void connect(owner.signal) }
    },
  }
  return source
}
