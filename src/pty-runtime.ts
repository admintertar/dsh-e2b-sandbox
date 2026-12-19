/** Independent PTY runtime with persistent handles and single-writer leases. */
import { randomUUID } from 'node:crypto'

export type PtyState = 'connecting' | 'running' | 'disconnected' | 'exited' | 'closed' | 'invalid'
export type PtyController = 'agent' | 'user' | 'none'

export interface PtyTarget {
  readonly sessionId: string
  readonly sandboxId: string
  readonly ptyId: string
}

export interface PtyCreateOptions {
  cols: number
  rows: number
  cwd?: string
  timeoutMs?: number
  envs?: Record<string, string>
  user?: string
  signal?: AbortSignal
}

export interface PtyProviderHandle {
  readonly pid: number
  disconnect?(): Promise<void> | void
  kill?(): Promise<boolean> | boolean
  wait?(): Promise<{ exitCode?: number }>
}

export interface PtyProvider {
  create(options: PtyCreateOptions & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle>
  connect(pid: number, options: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'> & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle>
  sendInput(pid: number, data: Uint8Array, options?: Pick<PtyCreateOptions, 'signal'>): Promise<void>
  resize(pid: number, size: { cols: number; rows: number }, options?: Pick<PtyCreateOptions, 'signal'>): Promise<void>
  kill(pid: number, options?: Pick<PtyCreateOptions, 'signal'>): Promise<boolean>
}

export interface PtySnapshot extends PtyTarget {
  readonly pid: number
  readonly cwd?: string
  readonly cols: number
  readonly rows: number
  readonly state: PtyState
  readonly controller: PtyController
  readonly sequence: number
  readonly outputTruncated: boolean
  readonly exitCode?: number
  readonly connected: boolean
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PtyDataFrame {
  readonly type: 'data'
  readonly sequence: number
  readonly data: Uint8Array
}

export interface PtyStateFrame {
  readonly type: 'state'
  readonly snapshot: PtySnapshot
}

export type PtyFrame = PtyDataFrame | PtyStateFrame

export interface PtyOutputCursor {
  readonly sequence: number
  readonly offset: number
}

export interface PtyOutputChunk {
  readonly sequence: number
  readonly offset: number
  readonly data: Uint8Array
}

export interface PtyOutputRead {
  readonly chunks: PtyOutputChunk[]
  readonly cursor: PtyOutputCursor
  readonly more: boolean
  readonly truncated: boolean
}

const MAX_RETAINED_FRAMES = 1024
const MAX_RETAINED_OUTPUT_BYTES = 2 * 1024 * 1024
const MAX_LIVE_QUEUE_BYTES = 2 * 1024 * 1024
const OUTPUT_FRAME_BYTES = 64 * 1024

export interface PtyControlLease extends PtyTarget {
  readonly source: string
  readonly token: string
  readonly generation: number
}

interface Connection {
  readonly provider: PtyProvider
  readonly kind: 'create' | 'reconnect'
  readonly controller: AbortController
  readonly ready: Promise<PtyProviderHandle>
  handle?: PtyProviderHandle
  retired: boolean
  killOnArrival: boolean
  preserveProcess: boolean
  cleanup?: Promise<boolean>
  finalized: boolean
}

interface Entry {
  readonly key: string
  readonly target: PtyTarget
  readonly createdAt: string
  readonly frames: PtyFrame[]
  readonly listeners: Set<(frame: PtyFrame) => void>
  readonly connections: Set<Connection>
  provider: PtyProvider
  connection?: Connection
  pid?: number
  cwd?: string
  cols: number
  rows: number
  state: PtyState
  connected: boolean
  controller: PtyController
  lease?: PtyControlLease
  leaseLifetime?: AbortController
  handoffToAgent: boolean
  generation: number
  operation: number
  sequence: number
  retainedBytes: number
  outputTruncated: boolean
  exitCode?: number
  updatedAt: string
  inputTail: Promise<void>
  killTask?: Promise<boolean>
  closeTask?: Promise<boolean>
  closing: boolean
  removed: boolean
}

function identifier(value: string, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing PTY ' + label)
  return value
}

function dimension(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > 1000) throw new RangeError('Invalid PTY ' + label)
  return value
}

function key(target: PtyTarget): string {
  return JSON.stringify([target.sessionId, target.sandboxId, target.ptyId])
}

function timestamp(): string {
  return new Date().toISOString()
}

function validPid(pid: number): boolean {
  return Number.isSafeInteger(pid) && pid > 0
}

function missingPid(error: unknown): boolean {
  const details = error as { name?: string; statusCode?: number; code?: string } | undefined
  return details?.statusCode === 404 || details?.statusCode === 410
    || details?.name === 'NotFoundError' || details?.name === 'ProcessNotFoundError'
    || details?.name === 'PtyPidError' || details?.code === 'NOT_FOUND' || details?.code === 'not_found'
}

function invalidPid(): Error {
  const error = new Error('PTY returned an invalid or unexpected PID')
  error.name = 'PtyPidError'
  return error
}

/** Cancel the caller's wait without retaining its signal on a long-lived SDK handle. */
function withSignal<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const aborted = () => reject(signal.reason)
    signal.addEventListener('abort', aborted, { once: true })
    operation.then(
      value => {
        signal.removeEventListener('abort', aborted)
        resolve(value)
      },
      error => {
        signal.removeEventListener('abort', aborted)
        reject(error)
      },
    )
  })
}

export class PtyRuntime {
  private readonly entries = new Map<string, Entry>()
  private readonly lifetime = new AbortController()
  private disposed = false

  constructor(private readonly defaultProvider?: PtyProvider) {}

  async create(
    target: Omit<PtyTarget, 'ptyId'> & { ptyId?: string },
    options: PtyCreateOptions,
    provider = this.provider(),
  ): Promise<PtySnapshot> {
    this.active()
    options.signal?.throwIfAborted()
    const descriptor: PtyTarget = {
      sessionId: identifier(target.sessionId, 'session'),
      sandboxId: identifier(target.sandboxId, 'sandbox'),
      ptyId: identifier(target.ptyId ?? randomUUID(), 'id'),
    }
    const entry: Entry = {
      key: key(descriptor),
      target: descriptor,
      provider,
      createdAt: timestamp(),
      frames: [],
      listeners: new Set(),
      connections: new Set(),
      cols: dimension(options.cols, 'columns'),
      rows: dimension(options.rows, 'rows'),
      cwd: options.cwd,
      state: 'connecting',
      connected: false,
      controller: 'none',
      generation: 0,
      operation: 0,
      sequence: 0,
      retainedBytes: 0,
      outputTruncated: false,
      updatedAt: timestamp(),
      inputTail: Promise.resolve(),
      handoffToAgent: false,
      closing: false,
      removed: false,
    }
    if (this.entries.has(entry.key)) throw new Error('PTY already exists')
    this.entries.set(entry.key, entry)
    this.changed(entry)
    const connection = this.startConnection(entry, provider, 'create', options)
    try {
      const handle = await withSignal(connection.ready, this.operationSignal(options.signal))
      options.signal?.throwIfAborted()
      this.assertConnection(entry, connection)
      if (!validPid(handle.pid)) throw invalidPid()
      entry.pid = handle.pid
      this.connected(entry, connection, handle)
      return this.snapshotEntry(entry)
    } catch (error) {
      if (options.signal?.aborted && this.currentConnection(entry, connection)) {
        this.finishAfterCallerLeaves(entry, connection)
        throw error
      }
      if (this.disposed) throw error
      const current = this.entries.get(entry.key) === entry && entry.connection === connection
      if (current) {
        entry.connection = undefined
        entry.state = 'closed'
        entry.removed = true
        this.invalidateControl(entry)
        this.changed(entry)
        this.entries.delete(entry.key)
      }
      this.retire(entry, connection, current)
      throw error
    }
  }

  async reconnect(
    target: PtyTarget,
    options: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'> = {},
    provider?: PtyProvider,
  ): Promise<PtySnapshot> {
    this.active()
    options.signal?.throwIfAborted()
    const entry = this.entry(target)
    if (entry.closing || entry.killTask) throw new Error('PTY is being closed or stopped')
    if (!entry.pid || entry.state === 'invalid' || entry.state === 'exited') throw new Error('PTY has no live PID')
    this.invalidateControl(entry)
    entry.operation++
    const previous = entry.connection
    entry.connection = undefined
    if (previous) this.retire(entry, previous)
    entry.connected = false
    entry.state = 'connecting'
    this.changed(entry)
    const connection = this.startConnection(entry, provider ?? entry.provider, 'reconnect')
    try {
      const handle = await withSignal(connection.ready, this.operationSignal(options.signal))
      options.signal?.throwIfAborted()
      this.assertConnection(entry, connection)
      if (!validPid(handle.pid) || handle.pid !== entry.pid) throw invalidPid()
      this.connected(entry, connection, handle)
      return this.snapshotEntry(entry)
    } catch (error) {
      if (options.signal?.aborted && this.currentConnection(entry, connection)) {
        this.finishAfterCallerLeaves(entry, connection)
        throw error
      }
      if (this.disposed) throw error
      if (this.entries.get(entry.key) === entry && entry.connection === connection) {
        entry.connection = undefined
        entry.connected = false
        entry.state = missingPid(error) ? 'invalid' : 'disconnected'
        this.invalidateControl(entry)
        this.changed(entry)
      }
      this.retire(entry, connection)
      throw error
    }
  }

  list(sessionId?: string, sandboxId?: string): PtySnapshot[] {
    return Array.from(this.entries.values())
      .filter(entry => (sessionId === undefined || entry.target.sessionId === sessionId)
        && (sandboxId === undefined || entry.target.sandboxId === sandboxId))
      .map(entry => this.snapshotEntry(entry))
  }

  snapshot(target: PtyTarget): PtySnapshot {
    return this.snapshotEntry(this.entry(target))
  }

  readOutput(target: PtyTarget, cursor: PtyOutputCursor = { sequence: 0, offset: 0 }, maxBytes = 32_768): PtyOutputRead {
    const entry = this.entry(target)
    if (!Number.isSafeInteger(cursor.sequence) || cursor.sequence < 0
      || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0) throw new RangeError('Invalid PTY output cursor')
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 256 * 1024) throw new RangeError('Invalid PTY output limit')

    const firstSequence = entry.frames.find((frame): frame is PtyDataFrame => frame.type === 'data')?.sequence
      ?? entry.sequence + 1
    const truncated = entry.outputTruncated && cursor.sequence < firstSequence
    const chunks: PtyOutputChunk[] = []
    let remaining = maxBytes
    let next = { ...(truncated ? { sequence: firstSequence, offset: 0 } : cursor) }
    const effectiveCursor = truncated ? { sequence: firstSequence, offset: 0 } : cursor
    const frames = entry.frames.filter((frame): frame is PtyDataFrame => frame.type === 'data' && frame.sequence >= effectiveCursor.sequence)
    for (const frame of frames) {
      if (frame.sequence === effectiveCursor.sequence && effectiveCursor.offset >= frame.data.byteLength) {
        next = { sequence: frame.sequence + 1, offset: 0 }
        continue
      }
      const offset = frame.sequence === effectiveCursor.sequence ? effectiveCursor.offset : 0
      const length = Math.min(remaining, frame.data.byteLength - offset)
      if (length > 0) chunks.push({ sequence: frame.sequence, offset, data: frame.data.slice(offset, offset + length) })
      remaining -= length
      next = length < frame.data.byteLength - offset
        ? { sequence: frame.sequence, offset: offset + length }
        : { sequence: frame.sequence + 1, offset: 0 }
      if (remaining === 0) break
    }
    return { chunks, cursor: next, more: frames.some(frame => frame.sequence >= next.sequence), truncated }
  }

  /** Replay retained bytes and send every subsequent state or byte frame in order. */
  async *watch(target: PtyTarget, signal?: AbortSignal): AsyncGenerator<PtyFrame> {
    const entry = this.entry(target)
    if (signal?.aborted) return
    let resolve: (() => void) | undefined
    let pending: PtyFrame[] = []
    let pendingBytes = 0
    const attachedAt = entry.sequence
    const notify = () => {
      resolve?.()
      resolve = undefined
    }
    const replay = entry.frames.filter((frame): frame is PtyDataFrame => frame.type === 'data')
    const listener = (frame: PtyFrame) => {
      if (frame.type === 'data' && frame.sequence <= attachedAt) return
      if (frame.type === 'data') {
        pendingBytes += frame.data.byteLength
        if (pendingBytes > MAX_LIVE_QUEUE_BYTES) {
          const currentBytes = frame.data.byteLength
          entry.outputTruncated = true
          pending = pending.filter(item => item.type === 'state')
          pendingBytes = 0
          pending.push({ type: 'state', snapshot: { ...this.snapshotEntry(entry), outputTruncated: true } })
          if (currentBytes > MAX_LIVE_QUEUE_BYTES) {
            notify()
            return
          }
          pendingBytes = currentBytes
        }
      }
      pending.push(frame)
      if (pending.length > MAX_RETAINED_FRAMES) {
        pending = pending.filter(item => item.type === 'state').slice(-(MAX_RETAINED_FRAMES - 1))
        entry.outputTruncated = true
        pending.push({ type: 'state', snapshot: { ...this.snapshotEntry(entry), outputTruncated: true } })
        pendingBytes = 0
      }
      notify()
    }
    entry.listeners.add(listener)
    signal?.addEventListener('abort', notify, { once: true })
    try {
      yield { type: 'state', snapshot: this.snapshotEntry(entry) }
      for (const frame of replay) yield { ...frame, data: new Uint8Array(frame.data) }
      while (!signal?.aborted) {
        if (pending.length) {
          const frame = pending.shift()!
          if (frame.type === 'data') pendingBytes -= frame.data.byteLength
          yield frame.type === 'data' ? { ...frame, data: new Uint8Array(frame.data) } : frame
          continue
        }
        if (entry.removed || entry.state === 'exited' || entry.state === 'invalid') return
        await new Promise<void>(done => { resolve = done })
      }
    } finally {
      signal?.removeEventListener('abort', notify)
      entry.listeners.delete(listener)
    }
  }

  async sendInput(target: PtyTarget, lease: PtyControlLease, data: Uint8Array, signal?: AbortSignal): Promise<void> {
    const entry = this.authorized(target, lease)
    if (!(data instanceof Uint8Array)) throw new TypeError('PTY input must be bytes')
    const connection = entry.connection
    const lifetime = this.inputSignal(entry, signal, connection)
    lifetime.throwIfAborted()
    const bytes = new Uint8Array(data)
    const input = entry.inputTail.then(async () => {
      lifetime.throwIfAborted()
      this.assertLease(entry, lease)
      this.assertRunning(entry)
      try {
        await withSignal(entry.provider.sendInput(entry.pid!, bytes, { signal: lifetime }), lifetime)
      } catch (error) {
        if (!lifetime.aborted) this.connectionFailure(entry, connection, error)
        throw error
      }
      lifetime.throwIfAborted()
      this.assertLease(entry, lease)
    })
    entry.inputTail = input.catch(() => undefined)
    return withSignal(input, lifetime)
  }

  async sendAgentInput(target: PtyTarget, data: Uint8Array, signal?: AbortSignal): Promise<void> {
    const entry = this.entry(target)
    const lease = entry.lease
    if (!lease || lease.source !== 'agent') throw new Error('PTY input is not controlled by the Agent')
    await this.sendInput(target, lease, data, signal)
  }

  async resizeAsAgent(target: PtyTarget, cols: number, rows: number, signal?: AbortSignal): Promise<PtySnapshot> {
    const entry = this.entry(target)
    const lease = entry.lease
    if (!lease || lease.source !== 'agent') throw new Error('PTY resize is not authorized while the Agent does not own input')
    return this.resize(target, cols, rows, signal, lease)
  }

  async resize(
    target: PtyTarget,
    cols: number,
    rows: number,
    signal?: AbortSignal,
    lease?: PtyControlLease,
  ): Promise<PtySnapshot> {
    const entry = lease ? this.authorized(target, lease) : this.entry(target)
    cols = dimension(cols, 'columns')
    rows = dimension(rows, 'rows')
    this.assertRunning(entry)
    const connection = entry.connection
    const lifetime = lease
      ? this.inputSignal(entry, signal, connection)
      : this.connectionSignal(connection, signal)
    lifetime.throwIfAborted()
    try {
      await withSignal(entry.provider.resize(entry.pid!, { cols, rows }, { signal: lifetime }), lifetime)
    } catch (error) {
      if (!lifetime.aborted) this.connectionFailure(entry, connection, error)
      throw error
    }
    lifetime.throwIfAborted()
    if (lease) this.assertLease(entry, lease)
    if (entry.connection !== connection) throw new Error('PTY connection changed while resizing')
    entry.cols = cols
    entry.rows = rows
    this.changed(entry)
    return this.snapshotEntry(entry)
  }

  requestControl(target: PtyTarget, source: string): PtyControlLease {
    const entry = this.entry(target)
    identifier(source, 'control source')
    if (source !== 'agent' && source !== 'user') throw new TypeError('Invalid PTY control source')
    this.assertRunning(entry)
    if (source === 'agent' && entry.lease?.source === 'agent') return { ...entry.lease }
    if (source === 'user' && entry.lease?.source === 'agent') {
      this.invalidateControl(entry, true, false)
      entry.handoffToAgent = true
    } else if (entry.lease) {
      throw new Error('PTY input is already controlled')
    }
    return this.issueLease(entry, source)
  }

  releaseUserControlToAgent(target: PtyTarget, lease: PtyControlLease): PtyControlLease {
    const entry = this.authorized(target, lease)
    if (lease.source !== 'user') throw new Error('Only the user control lease can be returned to the Agent')
    this.invalidateControl(entry, false, false)
    return this.issueLease(entry, 'agent')
  }

  private issueLease(entry: Entry, source: 'agent' | 'user'): PtyControlLease {
    const lease: PtyControlLease = { ...entry.target, source, token: randomUUID(), generation: entry.generation }
    entry.lease = lease
    entry.leaseLifetime = new AbortController()
    entry.controller = source
    this.changed(entry)
    return { ...lease }
  }

  releaseControl(target: PtyTarget, lease: PtyControlLease): void {
    const entry = this.authorized(target, lease)
    const returnToAgent = lease.source === 'user' && entry.handoffToAgent
    this.invalidateControl(entry, false, false)
    entry.handoffToAgent = false
    if (returnToAgent && !entry.closing) this.issueLease(entry, 'agent')
    else this.changed(entry)
  }

  /** Revoke one peer's current lease without clearing a newer owner's lease. */
  revokeControl(target: PtyTarget, lease: PtyControlLease): boolean {
    const entry = this.entries.get(key(target))
    if (!entry || !this.matchesLease(entry, lease)) return false
    const returnToAgent = lease.source === 'user' && entry.handoffToAgent
    this.invalidateControl(entry, false, false)
    if (returnToAgent && !entry.closing) this.issueLease(entry, 'agent')
    else this.changed(entry)
    return true
  }

  revoke(sessionId: string, sandboxId?: string): void {
    for (const entry of this.entries.values()) {
      if (entry.target.sessionId !== sessionId || (sandboxId !== undefined && entry.target.sandboxId !== sandboxId)) continue
      this.invalidateControl(entry)
      this.changed(entry)
    }
  }

  async disconnect(target: PtyTarget): Promise<PtySnapshot> {
    const entry = this.entry(target)
    if (entry.closing) throw new Error('PTY is being closed')
    this.invalidateControl(entry)
    entry.closing = true
    entry.operation++
    const connection = entry.connection
    entry.connection = undefined
    entry.connected = false
    if (entry.state === 'running' || entry.state === 'connecting') entry.state = 'disconnected'
    this.changed(entry)
    if (connection) {
      const preserveProcess = connection.kind === 'create'
      const cleanup = this.retire(entry, connection, false, preserveProcess)
      if (preserveProcess) await cleanup
    }
    entry.closing = false
    this.changed(entry)
    return this.snapshotEntry(entry)
  }

  async kill(target: PtyTarget, signal?: AbortSignal): Promise<boolean> {
    const entry = this.entry(target)
    signal?.throwIfAborted()
    if (entry.closeTask) return entry.closeTask
    if (entry.killTask) return entry.killTask
    const task = this.stop(entry, signal)
    entry.killTask = task
    try {
      return await task
    } finally {
      if (entry.killTask === task) entry.killTask = undefined
    }
  }

  async close(target: PtyTarget, signal?: AbortSignal): Promise<boolean> {
    const entry = this.entry(target)
    signal?.throwIfAborted()
    if (entry.closeTask) return entry.closeTask
    entry.closing = true
    entry.operation++
    this.invalidateControl(entry)
    this.changed(entry)
    const task = this.closeEntry(entry, signal)
    entry.closeTask = task
    try {
      return await task
    } finally {
      if (entry.closeTask === task) entry.closeTask = undefined
    }
  }

  /** Release Host resources while remote PTYs remain available until their sandbox ends. */
  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    this.lifetime.abort()
    const entries = Array.from(this.entries.values())
    const cleanups: Promise<boolean>[] = []
    for (const entry of entries) {
      entry.operation++
      entry.connection = undefined
      entry.connected = false
      entry.state = 'closed'
      entry.removed = true
      this.invalidateControl(entry)
      for (const connection of entry.connections) {
        const cleanup = this.retire(entry, connection, connection.kind === 'create' && entry.pid === undefined)
        cleanups.push(cleanup)
      }
      this.changed(entry)
    }
    this.entries.clear()
    await Promise.allSettled(cleanups)
  }

  private startConnection(entry: Entry, provider: PtyProvider, kind: Connection['kind'], options?: PtyCreateOptions): Connection {
    const controller = new AbortController()
    let connection: Connection
    const ready = Promise.resolve().then(() => {
      const onData = (bytes: Uint8Array) => this.data(entry, connection, bytes)
      if (kind === 'create') {
        return provider.create({
          cols: entry.cols, rows: entry.rows, cwd: options?.cwd, envs: options?.envs, user: options?.user,
          timeoutMs: 0, signal: controller.signal, onData,
        })
      }
      return provider.connect(entry.pid!, { timeoutMs: 0, signal: controller.signal, onData })
    })
    connection = { provider, kind, controller, ready, retired: false, killOnArrival: false, preserveProcess: false, finalized: false }
    entry.connection = connection
    entry.connections.add(connection)
    ready.then(handle => { connection.handle = handle }, () => undefined)
    return connection
  }

  private connected(entry: Entry, connection: Connection, handle: PtyProviderHandle): void {
    if (connection.finalized) return
    connection.finalized = true
    entry.provider = connection.provider
    entry.connected = true
    entry.state = 'running'
    entry.exitCode = undefined
    this.changed(entry)
    if (!entry.lease) this.issueLease(entry, 'agent')
    if (handle.wait) {
      void Promise.resolve().then(() => handle.wait!()).then(
        result => this.finished(entry, connection, result.exitCode),
        error => this.finished(entry, connection, (error as { exitCode?: number })?.exitCode, error),
      )
    }
  }

  private finishAfterCallerLeaves(entry: Entry, connection: Connection): void {
    void connection.ready.then(handle => {
      if (!this.currentConnection(entry, connection) || this.disposed) {
        this.retire(entry, connection, connection.kind === 'create' && entry.pid === undefined && this.disposed)
        return
      }
      if (!validPid(handle.pid) || (connection.kind === 'reconnect' && handle.pid !== entry.pid)) {
        this.connectionFailure(entry, connection, invalidPid())
        return
      }
      if (connection.kind === 'create') entry.pid = handle.pid
      this.connected(entry, connection, handle)
    }, error => {
      this.connectionFailure(entry, connection, error)
    })
  }

  private finished(entry: Entry, connection: Connection, exitCode: unknown, error?: unknown): void {
    if (!this.currentConnection(entry, connection)) return
    if (Number.isSafeInteger(exitCode)) {
      entry.connection = undefined
      entry.connected = false
      entry.state = 'exited'
      entry.exitCode = exitCode as number
      this.invalidateControl(entry)
      this.retire(entry, connection)
      this.changed(entry)
      return
    }
    this.connectionFailure(entry, connection, error)
  }

  private connectionFailure(entry: Entry, connection: Connection | undefined, error: unknown): void {
    if (!connection || !this.currentConnection(entry, connection)) return
    entry.connection = undefined
    entry.connected = false
    entry.state = missingPid(error) ? 'invalid' : 'disconnected'
    this.invalidateControl(entry)
    this.retire(entry, connection)
    this.changed(entry)
  }

  private retire(entry: Entry, connection: Connection, killOnArrival = false, preserveProcess = false): Promise<boolean> {
    connection.retired = true
    connection.killOnArrival ||= killOnArrival
    connection.preserveProcess ||= preserveProcess
    if (!connection.preserveProcess && !connection.killOnArrival) connection.controller.abort()
    if (!connection.cleanup) {
      connection.cleanup = this.cleanupConnection(entry, connection)
      void connection.cleanup.catch(() => undefined)
    }
    return connection.cleanup
  }

  private async cleanupConnection(entry: Entry, connection: Connection): Promise<boolean> {
    let killed = false
    try {
      const handle = await connection.ready
      if (connection.killOnArrival && validPid(handle.pid)) {
        killed = await connection.provider.kill(handle.pid, { signal: AbortSignal.timeout(10_000) })
      } else if (connection.preserveProcess && validPid(handle.pid) && connection.kind === 'create'
        && entry.pid === undefined && this.entries.get(entry.key) === entry) {
        entry.pid = handle.pid
        this.changed(entry)
      }
      await handle.disconnect?.()
      if (connection.preserveProcess || connection.killOnArrival) connection.controller.abort()
      return killed
    } catch {
      return killed
    } finally {
      entry.connections.delete(connection)
    }
  }

  private async stop(entry: Entry, signal?: AbortSignal): Promise<boolean> {
    const operation = ++entry.operation
    const wasGone = entry.state === 'exited' || entry.state === 'invalid'
    this.invalidateControl(entry)
    entry.connection = undefined
    entry.connected = false
    if (!wasGone && (entry.state === 'running' || entry.state === 'connecting')) entry.state = 'disconnected'
    this.changed(entry)
    const cleanups = Array.from(entry.connections, connection => this.retire(
      entry, connection, entry.pid === undefined && connection.kind === 'create',
    ))
    try {
      let killed: boolean
      if (entry.pid === undefined) {
        killed = (await Promise.all(cleanups)).some(Boolean)
      } else if (wasGone) {
        killed = false
        await Promise.all(cleanups)
      } else {
        const lifetime = this.operationSignal(signal)
        lifetime.throwIfAborted()
        killed = await withSignal(entry.provider.kill(entry.pid, { signal: lifetime }), lifetime)
        await Promise.all(cleanups)
      }
      if (this.entries.get(entry.key) === entry && entry.operation === operation && !entry.closing) {
        entry.state = killed ? 'exited' : 'invalid'
        this.changed(entry)
      }
      return killed
    } catch (error) {
      if (this.entries.get(entry.key) === entry && entry.operation === operation && !entry.closing) {
        entry.state = missingPid(error) ? 'invalid' : 'disconnected'
        this.changed(entry)
      }
      throw error
    }
  }

  private async closeEntry(entry: Entry, signal?: AbortSignal): Promise<boolean> {
    try {
      let killed: boolean
      if (entry.killTask) {
        killed = await entry.killTask
      } else {
        const task = this.stop(entry, signal)
        entry.killTask = task
        try {
          killed = await task
        } finally {
          if (entry.killTask === task) entry.killTask = undefined
        }
      }
      await Promise.all(Array.from(entry.connections, connection => this.retire(entry, connection)))
      entry.state = 'closed'
      entry.connected = false
      entry.removed = true
      this.changed(entry)
      if (this.entries.get(entry.key) === entry) this.entries.delete(entry.key)
      return killed
    } catch (error) {
      entry.closing = false
      throw error
    }
  }

  private data(entry: Entry, connection: Connection, bytes: Uint8Array): void {
    if (!this.currentConnection(entry, connection) || !(bytes instanceof Uint8Array)) return
    for (let offset = 0; offset < bytes.byteLength; offset += OUTPUT_FRAME_BYTES) {
      const frame: PtyDataFrame = { type: 'data', sequence: ++entry.sequence, data: bytes.slice(offset, offset + OUTPUT_FRAME_BYTES) }
      this.retain(entry, frame)
      entry.updatedAt = timestamp()
      this.notify(entry, frame)
    }
  }

  private changed(entry: Entry): void {
    entry.updatedAt = timestamp()
    const frame: PtyStateFrame = { type: 'state', snapshot: this.snapshotEntry(entry) }
    this.retain(entry, frame)
    this.notify(entry, frame)
  }

  private retain(entry: Entry, frame: PtyFrame): void {
    entry.frames.push(frame)
    if (frame.type === 'data') entry.retainedBytes += frame.data.byteLength
    while (entry.frames.length > MAX_RETAINED_FRAMES || entry.retainedBytes > MAX_RETAINED_OUTPUT_BYTES) {
      const removed = entry.frames.shift()!
      if (removed.type === 'data') {
        entry.retainedBytes -= removed.data.byteLength
        entry.outputTruncated = true
      }
    }
  }

  private notify(entry: Entry, frame: PtyFrame): void {
    for (const listener of Array.from(entry.listeners)) listener(frame)
  }

  private snapshotEntry(entry: Entry): PtySnapshot {
    return {
      ...entry.target, pid: entry.pid ?? 0, cwd: entry.cwd, cols: entry.cols, rows: entry.rows,
      state: entry.state, controller: entry.controller, sequence: entry.sequence,
      outputTruncated: entry.outputTruncated,
      ...(entry.exitCode === undefined ? {} : { exitCode: entry.exitCode }),
      connected: entry.connected, createdAt: entry.createdAt, updatedAt: entry.updatedAt,
    }
  }

  private entry(target: PtyTarget): Entry {
    const validated = {
      sessionId: identifier(target.sessionId, 'session'),
      sandboxId: identifier(target.sandboxId, 'sandbox'),
      ptyId: identifier(target.ptyId, 'id'),
    }
    const entry = this.entries.get(key(validated))
    if (!entry) throw new Error('PTY was not found')
    return entry
  }

  has(target: PtyTarget): boolean {
    try {
      this.entry(target)
      return true
    } catch {
      return false
    }
  }

  private assertRunning(entry: Entry): void {
    this.active()
    if (entry.closing || !entry.connected || entry.state !== 'running' || !entry.pid) throw new Error('PTY is not connected')
  }

  private currentConnection(entry: Entry, connection: Connection): boolean {
    return this.entries.get(entry.key) === entry && entry.connection === connection && !connection.retired
  }

  private assertConnection(entry: Entry, connection: Connection): void {
    this.active()
    if (!this.currentConnection(entry, connection) || entry.closing) throw new Error('PTY connection is stale')
  }

  private authorized(target: PtyTarget, lease: PtyControlLease): Entry {
    const entry = this.entry(target)
    this.assertLease(entry, lease)
    this.assertRunning(entry)
    return entry
  }

  private matchesLease(entry: Entry, lease: PtyControlLease): boolean {
    return !!lease && !!entry.lease && lease.token === entry.lease.token && lease.source === entry.lease.source
      && lease.generation === entry.generation && lease.sessionId === entry.target.sessionId
      && lease.sandboxId === entry.target.sandboxId && lease.ptyId === entry.target.ptyId
  }

  private assertLease(entry: Entry, lease: PtyControlLease): void {
    if (!this.matchesLease(entry, lease)) throw new Error('PTY control lease is stale or unauthorized')
  }

  private invalidateControl(entry: Entry, preserveHandoff = false, publish = true): void {
    const lifetime = entry.leaseLifetime
    entry.generation++
    entry.lease = undefined
    entry.leaseLifetime = undefined
    entry.controller = 'none'
    if (!preserveHandoff) entry.handoffToAgent = false
    lifetime?.abort(new Error('PTY control lease was revoked'))
    if (!publish) return
    this.changed(entry)
  }

  private inputSignal(entry: Entry, signal?: AbortSignal, connection?: Connection): AbortSignal {
    if (!entry.leaseLifetime) throw new Error('PTY control lease is stale or unauthorized')
    return AbortSignal.any([entry.leaseLifetime.signal, this.connectionSignal(connection, signal)])
  }

  private connectionSignal(connection?: Connection, signal?: AbortSignal): AbortSignal {
    const signals = [this.operationSignal(signal)]
    if (connection) signals.push(connection.controller.signal)
    return AbortSignal.any(signals)
  }

  private operationSignal(signal?: AbortSignal): AbortSignal {
    return signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal
  }

  private provider(): PtyProvider {
    if (!this.defaultProvider) throw new Error('A PTY provider is required')
    return this.defaultProvider
  }

  private active(): void {
    if (this.disposed) throw new Error('PTY runtime has been disposed')
  }
}
