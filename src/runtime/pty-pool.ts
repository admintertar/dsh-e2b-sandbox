/** Per-selection PTY pool. Provider handles stay isolated from wire and client code. */
import { randomUUID } from 'node:crypto'
import { PtyCore, sandboxPtyFailure, type PtyIdentity, type PtyFrame as CoreFrame, type PtyLease as CoreLease } from './pty-core.js'
import { e2bPtyProvider, matchesPtyProcess, type PtyConnection, type PtyProvider } from './pty-provider.js'
import { watchPty, type WatchFailure } from './pty-pool-watch.js'
import { encodePtyBytes, type PtyDescriptor, type PtyFrame, type PtyLease, type PtyLeaseOwner, type PtyResult } from '../pty-wire.js'

export interface PtySelection {
  readonly sandbox: unknown
  readonly connection: string
  readonly info: { readonly sandboxId: string; readonly selectionId?: string; readonly state: string }
  readonly lifecycleActive?: boolean
  readonly isLifecycleActive?: () => boolean
}
interface PtyEntry {
  readonly ptyId: string
  readonly identity: PtyIdentity
  readonly core: PtyCore
  provider: PtyProvider
  connection?: PtyConnection
  readonly createdAt: number
  readonly isLifecycleActive?: () => boolean
  exitCode?: number
  readonly history: CoreFrame[]
  historyBytes: number
  droppedThrough: number
  write: Promise<void>
  connectionAttempt: number
}
type ResolveSelection = (sessionId: string, signal: AbortSignal) => Promise<PtySelection>
const MAX_REPLAY_BYTES = 2 * 1024 * 1024

function failure(code: string): PtyResult {
  if (code === 'lease-held') return 'lease-held'
  if (code === 'lease-invalid') return 'lease-missing'
  if (code === 'sandbox-paused') return 'sandbox-paused'
  if (code === 'sandbox-expired') return 'sandbox-expired'
  if (code === 'credential-revoked') return 'credential-revoked'
  if (code === 'invalid-selection') return 'invalid-selection'
  return 'failed'
}
function frame(entry: PtyEntry, source: CoreFrame): PtyFrame {
  return {
    sessionId: source.identity.sessionId, ptyId: entry.ptyId, sequence: source.sequence,
    kind: source.kind, ...(source.data ? { data: encodePtyBytes(source.data) } : {}),
    ...(source.state ? { state: source.state } : {}), ...(source.reason ? { reason: source.reason } : {}),
    ...(entry.exitCode === undefined ? {} : { exitCode: entry.exitCode }),
    ...(source.lease ? { leaseOwner: source.lease.owner as PtyLeaseOwner } : {}), leaseGeneration: source.leaseGeneration,
  }
}
function descriptor(entry: PtyEntry): PtyDescriptor {
  const snapshot = entry.core.snapshot()
  return {
    sessionId: entry.identity.sessionId, ptyId: entry.ptyId, sandboxId: entry.identity.sandboxId,
    selectionId: entry.identity.selectionId, pid: entry.identity.pid, cwd: entry.identity.cwd,
    state: snapshot.state, sequence: snapshot.sequence, leaseGeneration: snapshot.leaseGeneration,
    ...(snapshot.lease ? { leaseOwner: snapshot.lease.owner as PtyLeaseOwner } : {}),
    createdAt: entry.createdAt,
    ...(snapshot.reason ? { reason: snapshot.reason } : {}),
    ...(entry.exitCode === undefined ? {} : { exitCode: entry.exitCode }),
  }
}
function lease(value: CoreLease): PtyLease { return { token: value.token, owner: value.owner as PtyLeaseOwner, generation: value.generation } }
export class PtyPool {
  private readonly entries = new Map<string, PtyEntry>()
  private disposed = false
  constructor(private readonly resolve: ResolveSelection) {}

  async list(sessionId: string, signal: AbortSignal): Promise<readonly PtyDescriptor[]> {
    if (this.disposed) return []
    try {
      const selected = await this.resolve(sessionId, signal)
      return [...this.entries.values()].filter(item => item.identity.sessionId === sessionId
        && item.identity.connection === selected.connection && item.identity.sandboxId === selected.info.sandboxId
        && item.identity.selectionId === selected.info.selectionId).map(descriptor)
    } catch { return [] }
  }

  async create(sessionId: string, sandboxId: string, selectionId: string, cwd: string | undefined, cols: number, rows: number, signal: AbortSignal): Promise<PtyDescriptor> {
    const selected = await this.resolve(sessionId, signal)
    this.assertSelection(selected, sandboxId, selectionId)
    const provider = e2bPtyProvider(selected.sandbox)
    const ptyId = randomUUID()
    let core: PtyCore | undefined
    const pending: Uint8Array[] = []
    const created = await provider.create({ identityMarker: ptyId, ...(cwd ? { cwd } : {}), cols, rows, signal }, bytes => {
      if (core) core.appendData(bytes)
      else pending.push(new Uint8Array(bytes))
    })
    try {
      const afterCreate = await this.resolve(sessionId, signal)
      this.assertSelection(afterCreate, sandboxId, selectionId, selected)
      const process = await provider.inspect(created.pid, signal)
      const afterInspect = await this.resolve(sessionId, signal)
      this.assertSelection(afterInspect, sandboxId, selectionId, selected)
      const workingDirectory = cwd ?? process?.cwd
      if (!workingDirectory || !matchesPtyProcess(process, ptyId, workingDirectory)) {
        throw new Error('PTY process identity could not be verified after creation')
      }
      const identity: PtyIdentity = { sessionId, connection: selected.connection, sandboxId, selectionId, pid: created.pid, cwd: workingDirectory }
      core = new PtyCore(identity)
      const entry: PtyEntry = { ptyId, identity, core, provider, connection: created, createdAt: Date.now(),
        ...(selected.isLifecycleActive ? { isLifecycleActive: selected.isLifecycleActive } : {}),
        history: [], historyBytes: 0, droppedThrough: 0, write: Promise.resolve(), connectionAttempt: 0 }
      this.entries.set(entry.ptyId, entry)
      this.track(entry)
      this.monitor(entry, created)
      core.markConnected()
      for (const bytes of pending) core.appendData(bytes)
      return descriptor(entry)
    } catch (error) {
      await Promise.allSettled([provider.kill(created.pid), provider.disconnect(created)])
      throw error
    }
  }

  async connect(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyDescriptor> {
    const entry = this.entry(sessionId, ptyId)
    if (entry.core.isTerminal) throw new Error('PTY is terminal and cannot reconnect')
    const selected = await this.resolve(sessionId, signal)
    this.assertSelection(selected, entry.identity.sandboxId, entry.identity.selectionId, undefined, entry)
    if (entry.connection && entry.core.state === 'connected') return descriptor(entry)
    const attempt = ++entry.connectionAttempt
    const provider = e2bPtyProvider(selected.sandbox)
    let connection: PtyConnection | undefined
    let attachingProvider: PtyProvider | undefined
    try {
      const process = await provider.inspect(entry.identity.pid, signal)
      const afterInspect = await this.resolve(sessionId, signal)
      this.assertAttempt(entry, attempt)
      this.assertSelection(afterInspect, entry.identity.sandboxId, entry.identity.selectionId, selected, entry)
      if (!matchesPtyProcess(process, entry.ptyId, entry.identity.cwd)) {
        this.invalidateEntry(entry, 'credential-revoked', 'PID or PTY identity could not be verified')
        throw new Error('PTY PID or identity could not be verified')
      }
      if (entry.connection) {
        const previous = entry.connection
        entry.connection = undefined
        await entry.provider.disconnect(previous)
        const afterDisconnect = await this.resolve(sessionId, signal)
        this.assertAttempt(entry, attempt)
        this.assertSelection(afterDisconnect, entry.identity.sandboxId, entry.identity.selectionId, selected, entry)
      }
      attachingProvider = provider
      const pending: Uint8Array[] = []
      let collecting = true
      connection = await provider.connect(entry.identity.pid, bytes => {
        if (collecting) pending.push(new Uint8Array(bytes))
        else entry.core.appendData(bytes)
      }, signal)
      const afterConnect = await this.resolve(sessionId, signal)
      this.assertAttempt(entry, attempt)
      this.assertSelection(afterConnect, entry.identity.sandboxId, entry.identity.selectionId, selected, entry)
      entry.provider = provider
      entry.connection = connection
      this.monitor(entry, connection)
      const connected = entry.core.markConnected()
      if (!connected.ok) throw new Error(connected.reason)
      collecting = false
      for (const bytes of pending) entry.core.appendData(bytes)
      return descriptor(entry)
    } catch (error) {
      if (connection && attachingProvider) await attachingProvider.disconnect(connection).catch(() => {})
      if (entry.connection === undefined && attempt === entry.connectionAttempt && !entry.core.isTerminal
        && entry.core.state !== 'paused' && entry.core.state !== 'expired' && entry.core.state !== 'invalid') {
        entry.core.markDisconnected('PTY reconnect failed')
      }
      throw error
    }
  }

  watch(sessionId: string, ptyId: string, afterSequence: number, signal: AbortSignal): AsyncIterable<PtyFrame> {
    const entry = this.entry(sessionId, ptyId)
    let lastCheckedAt = 0
    let lastFailure: WatchFailure | undefined
    return watchPty({ entry, sessionId, afterSequence, signal, toFrame: value => frame(entry, value),
      check: async () => {
        if (entry.isLifecycleActive?.()) {
          lastFailure = { lifecycleActive: true }
          return lastFailure
        }
        if (lastFailure && 'lifecycleActive' in lastFailure) {
          lastFailure = undefined
          lastCheckedAt = 0
        }
        if (entry.isLifecycleActive && Date.now() - lastCheckedAt < 1_000) return lastFailure
        lastCheckedAt = Date.now()
        lastFailure = await this.watchFailure(entry, signal)
        return lastFailure
      },
      invalidate: current => this.invalidateEntry(entry, current.code, current.reason) })
  }

  async acquireInput(sessionId: string, ptyId: string, owner: PtyLeaseOwner, takeover: boolean, signal: AbortSignal): Promise<PtyLease> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    return this.serialize(entry, async () => {
      await this.authorized(sessionId, ptyId, signal)
      const acquired = takeover ? entry.core.takeoverInput(owner) : entry.core.acquireInput(owner)
      if (!acquired.ok) throw new Error(acquired.reason)
      return lease(acquired.value)
    })
  }
  async releaseInput(sessionId: string, ptyId: string, token: string, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    return this.serialize(entry, async () => {
      await this.authorized(sessionId, ptyId, signal)
      const released = entry.core.releaseInput(token)
      return released.ok ? 'ok' : failure(released.code)
    })
  }
  async sendInput(sessionId: string, ptyId: string, token: string, bytes: Uint8Array, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    return this.serialize(entry, async () => {
      let selected: PtySelection | undefined
      try { selected = await this.resolve(sessionId, signal) }
      catch { signal.throwIfAborted() }
      signal.throwIfAborted()
      if (!selected || selected.connection !== entry.identity.connection) { this.invalidateEntry(entry, 'credential-revoked'); return 'credential-revoked' }
      if (selected.lifecycleActive || selected.info.sandboxId !== entry.identity.sandboxId || selected.info.selectionId !== entry.identity.selectionId) return 'invalid-selection'
      const state = sandboxPtyFailure(selected.info.state)
      if (state) { this.invalidateEntry(entry, state); return state }
      const late = entry.core.validateInput(token)
      if (!late.ok) return failure(late.code)
      try { await entry.provider.sendInput(entry.identity.pid, bytes, signal); return 'ok' }
      catch { return 'offline' }
    })
  }
  async resize(sessionId: string, ptyId: string, cols: number, rows: number, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    try { await entry.provider.resize(entry.identity.pid, cols, rows, signal); return 'ok' } catch { return 'offline' }
  }
  async kill(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    try {
      await entry.provider.kill(entry.identity.pid, signal)
      entry.connectionAttempt += 1
      entry.core.markExited('PTY killed')
      entry.core.close('PTY killed')
      if (entry.connection) {
        const connection = entry.connection
        entry.connection = undefined
        await entry.provider.disconnect(connection)
      }
      return 'ok'
    } catch { return 'failed' }
  }
  invalidate(sessionId: string, sandboxId: string, state: 'paused' | 'expired' | 'invalid', reason?: string): void {
    for (const entry of this.entries.values()) {
      if (entry.identity.sessionId !== sessionId || entry.identity.sandboxId !== sandboxId) continue
      this.invalidateEntry(entry, state === 'paused' ? 'sandbox-paused' : state === 'expired' ? 'sandbox-expired' : 'credential-revoked', reason)
    }
  }
  invalidateResource(connection: string, sandboxId: string, state: 'paused' | 'expired' | 'invalid', reason?: string): void {
    for (const entry of this.entries.values()) {
      if (entry.identity.connection !== connection || entry.identity.sandboxId !== sandboxId) continue
      this.invalidateEntry(entry, state === 'paused' ? 'sandbox-paused' : state === 'expired' ? 'sandbox-expired' : 'credential-revoked', reason)
    }
  }
  reconnectResource(connection: string, sandboxId: string): void {
    for (const entry of this.entries.values()) if (entry.identity.connection === connection && entry.identity.sandboxId === sandboxId
      && (entry.core.state === 'disconnected' || entry.core.state === 'paused')) {
      void this.reconnectAfterLifecycle(entry)
    }
  }
  invalidateSession(sessionId: string, reason = 'session disposed'): void {
    for (const entry of this.entries.values()) if (entry.identity.sessionId === sessionId) this.invalidateEntry(entry, 'credential-revoked', reason)
  }
  dispose(): void {
    this.disposed = true
    for (const entry of this.entries.values()) this.invalidateEntry(entry, 'credential-revoked', 'PTY runtime disposed')
    this.entries.clear()
  }

  private async authorized(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyEntry> {
    const entry = this.entry(sessionId, ptyId)
    let selected: PtySelection | undefined
    try { selected = await this.resolve(sessionId, signal) }
    catch { signal.throwIfAborted() }
    signal.throwIfAborted()
    if (!selected || selected.connection !== entry.identity.connection) {
      this.invalidateEntry(entry, 'credential-revoked')
      throw new Error('PTY selection or credential unavailable')
    }
    try { this.assertSelection(selected, entry.identity.sandboxId, entry.identity.selectionId, undefined, entry) }
    catch (error) {
      const state = sandboxPtyFailure(selected.info.state)
      if (state) this.invalidateEntry(entry, state)
      throw error
    }
    return entry
  }
  private entry(sessionId: string, ptyId: string): PtyEntry {
    if (this.disposed) throw new Error('PTY pool disposed')
    const entry = this.entries.get(ptyId)
    if (!entry || entry.identity.sessionId !== sessionId) throw new Error('PTY is not selected in this session')
    return entry
  }
  private assertSelection(selected: PtySelection, sandboxId: string, selectionId: string, expected?: PtySelection, entry?: PtyEntry): void {
    if (selected.lifecycleActive || (expected && (selected.connection !== expected.connection || selected.sandbox !== expected.sandbox))
      || (entry && selected.connection !== entry.identity.connection)) throw new Error('Sandbox selection, connection, or lifecycle changed')
    if (selected.info.sandboxId !== sandboxId || selected.info.selectionId !== selectionId) throw new Error('PTY selection changed')
    const state = sandboxPtyFailure(selected.info.state)
    if (state || entry?.core.isTerminal) throw new Error('PTY is unavailable or terminal: ' + (state ?? entry?.core.state))
  }
  private assertAttempt(entry: PtyEntry, attempt: number): void {
    if (entry.connectionAttempt !== attempt || this.entries.get(entry.ptyId) !== entry || this.disposed) throw new Error('PTY connection attempt became stale')
  }
  private async watchFailure(entry: PtyEntry, signal: AbortSignal): Promise<WatchFailure | undefined> {
    const selected = await this.resolve(entry.identity.sessionId, signal).catch(() => undefined)
    if (signal.aborted) return
    if (!selected || selected.connection !== entry.identity.connection) {
      return { code: 'credential-revoked', reason: 'Credential connection changed or was revoked' }
    }
    if (selected.lifecycleActive) return { lifecycleActive: true }
    if (selected.info.sandboxId !== entry.identity.sandboxId || selected.info.selectionId !== entry.identity.selectionId) {
      return { code: 'invalid-selection', reason: 'Sandbox selection changed' }
    }
    const state = sandboxPtyFailure(selected.info.state)
    if (state) return { code: state, reason: 'Sandbox state changed to ' + selected.info.state }
  }
  private async reconnectAfterLifecycle(entry: PtyEntry): Promise<void> {
    if (this.disposed || this.entries.get(entry.ptyId) !== entry || entry.core.isTerminal) return
    const selected = await this.resolve(entry.identity.sessionId, new AbortController().signal).catch(() => undefined)
    if (!selected || selected.connection !== entry.identity.connection || selected.info.sandboxId !== entry.identity.sandboxId
      || selected.info.selectionId !== entry.identity.selectionId) return
    if (selected.lifecycleActive) {
      const timer = setTimeout(() => { void this.reconnectAfterLifecycle(entry) }, 50)
      timer.unref?.()
      return
    }
    await this.connect(entry.identity.sessionId, entry.ptyId, new AbortController().signal).catch(() => {})
  }
  private invalidateEntry(entry: PtyEntry, reason: PtyResult, message?: string): CoreFrame[] {
    const nextState = reason === 'sandbox-paused' ? 'paused' : reason === 'sandbox-expired' ? 'expired' : 'invalid'
    if (entry.core.closedFrame && (entry.core.isTerminal || entry.core.state === nextState)) return [entry.core.closedFrame]
    entry.connectionAttempt += 1
    const changed = reason === 'sandbox-paused' ? entry.core.markPaused(message)
      : reason === 'sandbox-expired' ? entry.core.markExpired(message) : entry.core.markInvalid(message)
    const status = changed.ok ? changed.value : entry.core.emitSnapshot()
    const closed = entry.core.close(message ?? reason)
    const connection = entry.connection
    entry.connection = undefined
    if (connection) void entry.provider.disconnect(connection)
    return [status, closed]
  }
  private serialize<T>(entry: PtyEntry, operation: () => Promise<T>): Promise<T> {
    const next = entry.write.catch(() => {}).then(operation)
    entry.write = next.then(() => undefined, () => undefined)
    return next
  }
  private monitor(entry: PtyEntry, connection: PtyConnection): void {
    void connection.completion?.then(result => {
      if (entry.connection !== connection) return
      entry.connection = undefined
      if (result.state === 'exited') {
        entry.connectionAttempt += 1
        entry.exitCode = result.exitCode
        const reason = result.exitCode === undefined ? 'PTY exited' : 'PTY exited with code ' + result.exitCode
        entry.core.markExited(reason)
        entry.core.close(reason)
      }
      else entry.core.markDisconnected('PTY output connection closed')
    })
  }
  private track(entry: PtyEntry): void {
    entry.core.subscribe(source => {
      if (source.kind !== 'data' || !source.data) return
      entry.history.push(source)
      entry.historyBytes += source.data.byteLength
      while (entry.historyBytes > MAX_REPLAY_BYTES && entry.history.length) {
        const removed = entry.history.shift()!
        entry.historyBytes -= removed.data?.byteLength ?? 0
        entry.droppedThrough = removed.sequence
      }
    })
  }
}
