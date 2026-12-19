/** Independent PTY runtime with persistent handles and single-writer leases. */
import { randomUUID } from 'node:crypto'

export type PtyState = 'connecting' | 'running' | 'disconnected' | 'exited' | 'closed' | 'invalid'
export type PtyController = 'agent' | 'user' | 'none'
export interface PtyTarget { readonly sessionId: string; readonly sandboxId: string; readonly ptyId: string }
export interface PtyCreateOptions { cols: number; rows: number; cwd?: string; timeoutMs?: number; envs?: Record<string, string>; user?: string; signal?: AbortSignal }
export interface PtyProviderHandle { readonly pid: number; disconnect?(): Promise<void> | void; kill?(): Promise<boolean> | boolean; wait?(): Promise<{ exitCode?: number }> }
export interface PtyProvider {
  create(options: PtyCreateOptions & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle>
  connect(pid: number, options: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'> & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle>
  sendInput(pid: number, data: Uint8Array, options?: Pick<PtyCreateOptions, 'signal'>): Promise<void>
  resize(pid: number, size: { cols: number; rows: number }, options?: Pick<PtyCreateOptions, 'signal'>): Promise<void>
  kill(pid: number, options?: Pick<PtyCreateOptions, 'signal'>): Promise<boolean>
}
export interface PtySnapshot { readonly sessionId: string; readonly sandboxId: string; readonly ptyId: string; readonly pid: number; readonly cwd?: string; readonly cols: number; readonly rows: number; readonly state: PtyState; readonly controller: PtyController; readonly sequence: number; readonly exitCode?: number; readonly connected: boolean; readonly createdAt: string; readonly updatedAt: string }
export interface PtyDataFrame { readonly type: 'data'; readonly sequence: number; readonly data: Uint8Array }
export interface PtyStateFrame { readonly type: 'state'; readonly snapshot: PtySnapshot }
export type PtyFrame = PtyDataFrame | PtyStateFrame
export interface PtyControlLease extends PtyTarget { readonly source: string; readonly token: string; readonly generation: number }
interface Entry { readonly key: string; readonly target: PtyTarget; readonly provider: PtyProvider; readonly createdAt: string; readonly chunks: PtyDataFrame[]; readonly listeners: Set<() => void>; handle?: PtyProviderHandle; pid?: number; cwd?: string; cols: number; rows: number; state: PtyState; connected: boolean; controller: PtyController; lease?: PtyControlLease; generation: number; sequence: number; exitCode?: number; updatedAt: string }
function identifier(value: string, label: string): string { if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing PTY ' + label); return value }
function dimension(value: number, label: string): number { if (!Number.isSafeInteger(value) || value < 1 || value > 1000) throw new RangeError('Invalid PTY ' + label); return value }
function key(target: PtyTarget): string { return target.sessionId + '\u0000' + target.sandboxId + '\u0000' + target.ptyId }
function timestamp(): string { return new Date().toISOString() }
function copy(data: Uint8Array): Uint8Array { return new Uint8Array(data) }

export class PtyRuntime {
  private readonly entries = new Map<string, Entry>()
  private disposed = false
  constructor(private readonly defaultProvider?: PtyProvider) {}

  async create(target: Omit<PtyTarget, 'ptyId'> & { ptyId?: string }, options: PtyCreateOptions, provider = this.provider()): Promise<PtySnapshot> {
    this.active()
    const descriptor: PtyTarget = { sessionId: identifier(target.sessionId, 'session'), sandboxId: identifier(target.sandboxId, 'sandbox'), ptyId: identifier(target.ptyId || randomUUID(), 'id') }
    const entry: Entry = { key: key(descriptor), target: descriptor, provider, createdAt: timestamp(), chunks: [], listeners: new Set(), cols: dimension(options.cols, 'columns'), rows: dimension(options.rows, 'rows'), cwd: options.cwd, state: 'connecting', connected: false, controller: 'none', generation: 0, sequence: 0, updatedAt: timestamp() }
    if (this.entries.has(entry.key)) throw new Error('PTY already exists')
    this.entries.set(entry.key, entry)
    try {
      const handle = await provider.create({ ...options, cols: entry.cols, rows: entry.rows, onData: data => this.data(entry, data) })
      if (this.entries.get(entry.key) !== entry || this.disposed) { await handle.disconnect?.(); throw new Error('PTY was closed while connecting') }
      entry.handle = handle; entry.pid = handle.pid; entry.connected = true; entry.state = 'running'; this.changed(entry); this.watchExit(entry, handle); return this.snapshotEntry(entry)
    } catch (error) { this.entries.delete(entry.key); throw error }
  }

  async reconnect(target: PtyTarget, options: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'> = {}, provider?: PtyProvider): Promise<PtySnapshot> {
    const entry = this.entry(target); this.active(); if (!entry.pid) throw new Error('PTY has no valid PID')
    const handle = await (provider || entry.provider).connect(entry.pid, { ...options, onData: data => this.data(entry, data) })
    if (this.entries.get(entry.key) !== entry || this.disposed) { await handle.disconnect?.(); throw new Error('PTY was closed while reconnecting') }
    await entry.handle?.disconnect?.(); entry.handle = handle; entry.pid = handle.pid; entry.connected = true; entry.state = 'running'; entry.generation++; this.revokeLease(entry); this.changed(entry); this.watchExit(entry, handle); return this.snapshotEntry(entry)
  }
  /** Replace the provider's current Sandbox SDK handle without dropping PTYs. */
  list(sessionId?: string, sandboxId?: string): PtySnapshot[] { return Array.from(this.entries.values()).filter(item => (sessionId === undefined || item.target.sessionId === sessionId) && (sandboxId === undefined || item.target.sandboxId === sandboxId)).map(item => this.snapshotEntry(item)) }
  snapshot(target: PtyTarget): PtySnapshot { return this.snapshotEntry(this.entry(target)) }

  async *watch(target: PtyTarget, signal?: AbortSignal): AsyncGenerator<PtyFrame> {
    const entry = this.entry(target); if (signal?.aborted) return
    let cursor = 0; let stateSent = false; let resolve: (() => void) | undefined
    // A watcher that attaches after buffered output starts at the beginning of
    // the bounded in-memory byte log, preserving sequence order for reconnects.
    const notify = () => { resolve?.(); resolve = undefined }; const abort = () => notify(); entry.listeners.add(notify); signal?.addEventListener('abort', abort, { once: true })
    try {
      while (!signal?.aborted && this.entries.get(entry.key) === entry) {
        if (!stateSent) { stateSent = true; yield { type: 'state', snapshot: this.snapshotEntry(entry) }; continue }
        if (cursor < entry.chunks.length) { yield entry.chunks[cursor++]; continue }
        if (entry.state === 'exited' || entry.state === 'closed' || entry.state === 'invalid') return
        await new Promise<void>(done => { resolve = done })
      }
    } finally { signal?.removeEventListener('abort', abort); entry.listeners.delete(notify) }
  }

  async sendInput(target: PtyTarget, lease: PtyControlLease, data: Uint8Array, signal?: AbortSignal): Promise<void> {
    const entry = this.authorized(target, lease); if (!(data instanceof Uint8Array)) throw new TypeError('PTY input must be bytes'); if (!entry.connected || entry.state !== 'running' || entry.pid === undefined) throw new Error('PTY is not connected'); await entry.provider.sendInput(entry.pid, copy(data), { signal }); this.assertLease(entry, lease)
  }
  async resize(target: PtyTarget, cols: number, rows: number, signal?: AbortSignal): Promise<PtySnapshot> {
    const entry = this.entry(target); cols = dimension(cols, 'columns'); rows = dimension(rows, 'rows'); if (!entry.connected || entry.state !== 'running' || entry.pid === undefined) throw new Error('PTY is not connected'); await entry.provider.resize(entry.pid, { cols, rows }, { signal }); entry.cols = cols; entry.rows = rows; this.changed(entry); return this.snapshotEntry(entry)
  }
  requestControl(target: PtyTarget, source: string): PtyControlLease {
    const entry = this.entry(target); identifier(source, 'control source'); if (entry.state !== 'running') throw new Error('PTY is not running'); if (entry.lease) throw new Error('PTY input is already controlled'); const lease: PtyControlLease = { ...entry.target, source, token: randomUUID(), generation: entry.generation }; entry.lease = lease; entry.controller = source === 'agent' ? 'agent' : source === 'user' ? 'user' : 'none'; this.changed(entry); return { ...lease }
  }
  releaseControl(target: PtyTarget, lease: PtyControlLease): void { const entry = this.authorized(target, lease); this.revokeLease(entry); this.changed(entry) }
  revoke(sessionId: string, sandboxId?: string): void { for (const entry of this.entries.values()) { if (entry.target.sessionId !== sessionId || (sandboxId !== undefined && entry.target.sandboxId !== sandboxId)) continue; entry.generation++; this.revokeLease(entry); this.changed(entry) } }
  async disconnect(target: PtyTarget): Promise<PtySnapshot> { const entry = this.entry(target); await entry.handle?.disconnect?.(); entry.handle = undefined; entry.connected = false; if (entry.state === 'running') entry.state = 'disconnected'; entry.generation++; this.revokeLease(entry); this.changed(entry); return this.snapshotEntry(entry) }
  async kill(target: PtyTarget, signal?: AbortSignal): Promise<boolean> { const entry = this.entry(target); if (entry.pid === undefined) return false; const killed = await entry.provider.kill(entry.pid, { signal }); entry.connected = false; entry.state = killed ? 'exited' : 'invalid'; entry.generation++; this.revokeLease(entry); this.changed(entry); return killed }
  async close(target: PtyTarget, signal?: AbortSignal): Promise<boolean> { const entry = this.entry(target); const killed = entry.state === 'exited' || entry.state === 'invalid' ? false : await this.kill(target, signal); await entry.handle?.disconnect?.(); entry.handle = undefined; entry.state = 'closed'; entry.connected = false; entry.generation++; this.revokeLease(entry); this.changed(entry); this.entries.delete(entry.key); return killed }
  dispose(): void { this.disposed = true; for (const entry of this.entries.values()) { void entry.handle?.disconnect?.(); entry.state = 'closed'; entry.connected = false; this.revokeLease(entry); this.changed(entry) } this.entries.clear() }

  private watchExit(entry: Entry, handle: PtyProviderHandle): void {
    if (!handle.wait) return
    void handle.wait().then(result => {
      if (this.entries.get(entry.key) !== entry || entry.handle !== handle) return
      entry.connected = false
      entry.state = 'exited'
      entry.exitCode = result.exitCode
      entry.generation++
      this.revokeLease(entry)
      this.changed(entry)
    }).catch(error => {
      if (this.entries.get(entry.key) !== entry || entry.handle !== handle) return
      entry.connected = false
      const exitCode = (error as { exitCode?: unknown })?.exitCode
      if (Number.isSafeInteger(exitCode)) {
        entry.state = 'exited'
        entry.exitCode = exitCode as number
      } else {
        entry.state = 'invalid'
      }
      this.revokeLease(entry)
      this.changed(entry)
    })
  }
  private data(entry: Entry, bytes: Uint8Array): void { if (this.entries.get(entry.key) !== entry || !(bytes instanceof Uint8Array)) return; entry.chunks.push({ type: 'data', sequence: ++entry.sequence, data: copy(bytes) }); entry.updatedAt = timestamp(); this.notify(entry) }
  private changed(entry: Entry): void { entry.updatedAt = timestamp(); this.notify(entry) }
  private notify(entry: Entry): void { for (const listener of Array.from(entry.listeners)) listener() }
  private snapshotEntry(entry: Entry): PtySnapshot { return { ...entry.target, pid: entry.pid || 0, cwd: entry.cwd, cols: entry.cols, rows: entry.rows, state: entry.state, controller: entry.controller, sequence: entry.sequence, ...(entry.exitCode === undefined ? {} : { exitCode: entry.exitCode }), connected: entry.connected, createdAt: entry.createdAt, updatedAt: entry.updatedAt } }
  private entry(target: PtyTarget): Entry { const found = this.entries.get(key({ sessionId: identifier(target.sessionId, 'session'), sandboxId: identifier(target.sandboxId, 'sandbox'), ptyId: identifier(target.ptyId, 'id') })); if (!found) throw new Error('PTY was not found'); return found }
  private authorized(target: PtyTarget, lease: PtyControlLease): Entry { const entry = this.entry(target); this.assertLease(entry, lease); return entry }
  private assertLease(entry: Entry, lease: PtyControlLease): void { if (!lease || lease.token !== entry.lease?.token || lease.source !== entry.lease?.source || lease.generation !== entry.generation || lease.sessionId !== entry.target.sessionId || lease.sandboxId !== entry.target.sandboxId || lease.ptyId !== entry.target.ptyId) throw new Error('PTY control lease is stale or unauthorized') }
  private revokeLease(entry: Entry): void { entry.lease = undefined; entry.controller = 'none' }
  private provider(): PtyProvider { if (!this.defaultProvider) throw new Error('A PTY provider is required'); return this.defaultProvider }
  private active(): void { if (this.disposed) throw new Error('PTY runtime has been disposed') }
}
