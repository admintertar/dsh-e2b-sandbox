/** Per-selection PTY pool. Provider handles stay isolated from wire and client code. */
import { randomUUID } from 'node:crypto'
import { PtyCore, type PtyIdentity, type PtyFrame as CoreFrame, type PtyLease as CoreLease, type PtyResult as CoreResult } from './pty-core.js'
import { e2bPtyProvider, type PtyConnection, type PtyProvider } from './pty-provider.js'
import { encodePtyBytes, type PtyDescriptor, type PtyFrame, type PtyLease, type PtyLeaseOwner, type PtyResult } from '../pty-wire.js'

export interface PtySelection {
  readonly sandbox: unknown
  readonly connection: string
  readonly info: { readonly sandboxId: string; readonly selectionId?: string; readonly state: string }
}
interface PtyEntry {
  readonly ptyId: string
  readonly identity: PtyIdentity
  readonly core: PtyCore
  readonly provider: PtyProvider
  connection?: PtyConnection
  readonly createdAt: number
  write: Promise<void>
}
type ResolveSelection = (sessionId: string, signal: AbortSignal) => Promise<PtySelection>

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
  }
}
function descriptor(entry: PtyEntry): PtyDescriptor {
  const snapshot = entry.core.snapshot()
  return {
    sessionId: entry.identity.sessionId, ptyId: entry.ptyId, sandboxId: entry.identity.sandboxId,
    selectionId: entry.identity.selectionId, pid: entry.identity.pid, cwd: entry.identity.cwd,
    state: snapshot.state, sequence: snapshot.sequence, leaseGeneration: snapshot.lease?.generation ?? 0,
    ...(snapshot.lease ? { leaseOwner: snapshot.lease.owner as PtyLeaseOwner } : {}),
    createdAt: entry.createdAt,
    ...(snapshot.reason ? { reason: snapshot.reason } : {}),
  }
}
function lease(value: CoreLease): PtyLease { return { token: value.token, owner: value.owner as PtyLeaseOwner, generation: value.generation } }
function result<T>(value: CoreResult<T>): T | PtyResult {
  return value.ok ? value.value : failure(value.code)
}
function selectedState(info: PtySelection['info']): PtyResult | undefined {
  if (info.state === 'paused') return 'sandbox-paused'
  if (info.state === 'expired' || info.state === 'deleted') return 'sandbox-expired'
  if (info.state !== 'running') return 'invalid-selection'
}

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
    let core: PtyCore | undefined
    const pending: Uint8Array[] = []
    const connection = await provider.create({ ...(cwd ? { cwd } : {}), cols, rows, signal }, bytes => {
      if (core) core.appendData(bytes)
      else pending.push(new Uint8Array(bytes))
    })
    const process = await provider.inspect(connection.pid, signal).catch(() => undefined)
    const identity: PtyIdentity = { sessionId, connection: selected.connection, sandboxId, selectionId, pid: connection.pid, cwd: process?.cwd ?? cwd ?? '/' }
    core = new PtyCore(identity)
    const entry: PtyEntry = { ptyId: randomUUID(), identity, core, provider, connection, createdAt: Date.now(), write: Promise.resolve() }
    this.entries.set(entry.ptyId, entry)
    core.markConnected()
    for (const bytes of pending) core.appendData(bytes)
    return descriptor(entry)
  }

  async connect(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyDescriptor> {
    const entry = this.entry(sessionId, ptyId)
    const selected = await this.resolve(sessionId, signal)
    this.assertSelection(selected, entry.identity.sandboxId, entry.identity.selectionId)
    if (selected.connection !== entry.identity.connection) { entry.core.markInvalid('credential connection changed'); throw new Error('PTY credential connection changed') }
    const state = selectedState(selected.info)
    if (state) { this.invalidateEntry(entry, state); throw new Error('PTY cannot connect: ' + state) }
    const process = await entry.provider.inspect(entry.identity.pid, signal)
    if (!process || (process.cwd && process.cwd !== entry.identity.cwd)) {
      entry.core.markInvalid('PID or cwd identity could not be verified')
      throw new Error('PTY PID or cwd identity could not be verified')
    }
    if (entry.connection) await entry.provider.disconnect(entry.connection)
    entry.connection = await entry.provider.connect(entry.identity.pid, bytes => { entry.core.appendData(bytes) }, signal)
    entry.core.markConnected()
    return descriptor(entry)
  }

  async *watch(sessionId: string, ptyId: string, signal: AbortSignal): AsyncIterable<PtyFrame> {
    const entry = this.entry(sessionId, ptyId)
    if (entry.identity.sessionId !== sessionId) return
    const queue: PtyFrame[] = []
    let wake: (() => void) | undefined
    const push = (source: CoreFrame) => { queue.push(frame(entry, source)); wake?.(); wake = undefined }
    const off = entry.core.subscribe(push)
    const heartbeat = setInterval(() => push(entry.core.emitHeartbeat()), 15_000)
    heartbeat.unref?.()
    queue.push({ sessionId, ptyId, sequence: entry.core.sequence, kind: 'status', state: entry.core.state, reason: entry.core.snapshot().reason })
    try {
      while (!signal.aborted) {
        if (!queue.length) await new Promise<void>(resolve => { wake = resolve })
        while (queue.length) { const next = queue.shift()!; yield next }
      }
    } finally { clearInterval(heartbeat); off(); wake?.() }
  }

  async acquireInput(sessionId: string, ptyId: string, owner: PtyLeaseOwner, takeover: boolean, signal: AbortSignal): Promise<PtyLease> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    const acquired = takeover ? entry.core.takeoverInput(owner) : entry.core.acquireInput(owner)
    if (!acquired.ok) throw new Error(acquired.reason)
    return lease(acquired.value)
  }
  async releaseInput(sessionId: string, ptyId: string, token: string, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    return result(entry.core.releaseInput(token)) as PtyResult
  }
  async sendInput(sessionId: string, ptyId: string, token: string, bytes: Uint8Array, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    const valid = entry.core.validateInput(token)
    if (!valid.ok) return failure(valid.code)
    const write = entry.write.catch(() => {}).then(() => entry.provider.sendInput(entry.identity.pid, bytes, signal))
    entry.write = write.catch(() => {})
    try { await write; return 'ok' } catch { return 'offline' }
  }
  async resize(sessionId: string, ptyId: string, cols: number, rows: number, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    try { await entry.provider.resize(entry.identity.pid, cols, rows, signal); return 'ok' } catch { return 'offline' }
  }
  async kill(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyResult> {
    const entry = await this.authorized(sessionId, ptyId, signal)
    try {
      await entry.provider.kill(entry.identity.pid, signal)
      entry.core.markExited('PTY killed')
      if (entry.connection) await entry.provider.disconnect(entry.connection)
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
    for (const entry of this.entries.values()) {
      if (entry.identity.connection !== connection || entry.identity.sandboxId !== sandboxId
        || (entry.core.state !== 'disconnected' && entry.core.state !== 'paused')) continue
      void this.connect(entry.identity.sessionId, entry.ptyId, new AbortController().signal).catch(() => {})
    }
  }
  invalidateSession(sessionId: string, reason = 'session disposed'): void {
    for (const entry of this.entries.values()) {
      if (entry.identity.sessionId === sessionId) this.invalidateEntry(entry, 'credential-revoked', reason)
    }
  }
  reconnectSession(sessionId: string): void {
    for (const entry of this.entries.values()) {
      if (entry.identity.sessionId !== sessionId
        || (entry.core.state !== 'disconnected' && entry.core.state !== 'paused')) continue
      void this.connect(sessionId, entry.ptyId, new AbortController().signal).catch(() => {})
    }
  }
  dispose(): void {
    this.disposed = true
    for (const entry of this.entries.values()) {
      entry.core.revokeInput()
      if (entry.connection) void entry.provider.disconnect(entry.connection)
    }
    this.entries.clear()
  }

  private async authorized(sessionId: string, ptyId: string, signal: AbortSignal): Promise<PtyEntry> {
    const entry = this.entry(sessionId, ptyId)
    const selected = await this.resolve(sessionId, signal).catch(() => undefined)
    if (!selected || selected.connection !== entry.identity.connection) { this.invalidateEntry(entry, 'credential-revoked'); throw new Error('PTY credential connection changed') }
    this.assertSelection(selected, entry.identity.sandboxId, entry.identity.selectionId)
    const state = selectedState(selected.info)
    if (state) { this.invalidateEntry(entry, state); throw new Error('PTY is unavailable: ' + state) }
    return entry
  }
  private entry(sessionId: string, ptyId: string): PtyEntry {
    if (this.disposed) throw new Error('PTY pool disposed')
    const entry = this.entries.get(ptyId)
    if (!entry || entry.identity.sessionId !== sessionId) throw new Error('PTY is not selected in this session')
    return entry
  }
  private assertSelection(selected: PtySelection, sandboxId: string, selectionId: string): void {
    if (selected.info.sandboxId !== sandboxId || selected.info.selectionId !== selectionId) throw new Error('PTY selection changed')
    const state = selectedState(selected.info)
    if (state) throw new Error('PTY cannot be used: ' + state)
  }
  private invalidateEntry(entry: PtyEntry, reason: PtyResult, message?: string): void {
    entry.core.revokeInput()
    if (reason === 'sandbox-paused') entry.core.markPaused(message)
    else if (reason === 'sandbox-expired') entry.core.markExpired(message)
    else entry.core.markInvalid(message)
    if (entry.connection) void entry.provider.disconnect(entry.connection)
    entry.connection = undefined
  }
}
