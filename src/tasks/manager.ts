/** Durable background processes are independent of short-lived tool and UI subscriptions. */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { posix } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { Sandbox } from 'e2b'
import { TaskRegistry } from './registry.js'
import { projectTask, verifySnapshot } from './identity.js'
import { createProcess, TaskIdentityError } from './process.js'
import { TaskOutput } from './output.js'
import {
  TERMINAL_TASK_STATES, type RunnerSnapshot, type TaskAction, type TaskListResult, type TaskOutputFrame,
  type TaskRecord, type TaskResult, type TaskSnapshot,
} from './types.js'

export interface TaskContext {
  sandbox: Sandbox
  connection: string
  selectionId: string
  endAt: string
  isCurrent(): boolean
  redact(error: unknown): Error
}

export interface StartTaskOptions {
  command: string
  cwd?: string
  stdin?: boolean
  taskTimeoutMs?: number
}

const MAX_TASKS_PER_SESSION = 16
const MAX_WAIT_MS = 25_000

type Guard = () => boolean

function validateStart(options: StartTaskOptions): void {
  if (typeof options.command !== 'string' || !options.command.trim() || options.command.length > 8192 || options.command.includes('\0')) {
    throw new TypeError('command must contain 1–8192 characters without NUL')
  }
  if (options.cwd !== undefined && (!posix.isAbsolute(options.cwd) || options.cwd.includes('\0')
    || posix.normalize(options.cwd) !== options.cwd)) throw new TypeError('cwd must be a normalized absolute sandbox path')
  if (options.stdin !== undefined && typeof options.stdin !== 'boolean') throw new TypeError('stdin must be a boolean')
  const timeout = options.taskTimeoutMs ?? 0
  if (!Number.isSafeInteger(timeout) || timeout < 0) throw new TypeError('task_timeout_ms must be a nonnegative safe integer')
}

function identityFailure(error: unknown) {
  return error instanceof TaskIdentityError || (error instanceof Error && error.name === 'TaskIdentityError')
}

/** Serialize only the work that touches a particular task. A long wait never owns the control lock. */
export class BackgroundTaskManager {
  private readonly locks = new Map<string, Promise<unknown>>()
  private readonly subscribers = new Map<string, Set<AbortController>>()
  private disposed = false

  constructor(
    private readonly resolve: (sessionId: string, signal: AbortSignal) => Promise<TaskContext>,
    private readonly registry = new TaskRegistry(),
    private readonly output = new TaskOutput(),
  ) {}

  async start(sessionId: string, options: StartTaskOptions, signal: AbortSignal): Promise<TaskResult> {
    validateStart(options)
    return this.serial('start:' + sessionId, async () => {
      const context = await this.context(sessionId, signal)
      const records = await this.registry.list(sessionId)
      if (records.filter(record => !TERMINAL_TASK_STATES.has(record.status)).length >= MAX_TASKS_PER_SESSION) {
        throw new Error('Too many background tasks are still running in this session')
      }
      const record: TaskRecord = {
        version: 1, owner: await this.registry.owner(), sessionId, taskId: randomUUID(),
        nonce: randomBytes(32).toString('base64url'), connection: context.connection, sandboxId: context.sandbox.sandboxId,
        command: options.command, commandDigest: createHash('sha256').update(options.command).digest('hex'),
        ...(options.cwd ? { requestedCwd: options.cwd } : {}), kind: 'command',
        stdinEnabled: options.stdin ?? false, taskTimeoutMs: options.taskTimeoutMs ?? 0,
        startedAt: Date.now(), status: 'starting', historyGap: false,
      }
      return this.serial(record.taskId, async () => {
        await this.registry.save(record)
        try {
          this.assertCurrent(context, signal)
          const started = await createProcess(context.sandbox).start(record, signal, context.isCurrent)
          record.launchPid = started.launchPid
          record.sdkCommandDigest = started.sdkCommandDigest
          if (started.snapshot) {
            await this.accept(record, context, started.snapshot, true, signal)
          } else {
            // A delayed receipt is recoverable. The launch PID alone never grants control.
            record.historyGap = true
            await this.registry.save(record)
            this.assertCurrent(context, signal)
          }
          return { task: projectTask(record, context.endAt) }
        } catch (error) {
          // A lost acknowledgement may leave a running supervisor. Keep its nonce for verified recovery.
          record.status = identityFailure(error) ? 'invalid' : 'disconnected'
          record.historyGap = true
          await this.registry.save(record)
          throw context.redact(error)
        }
      })
    })
  }

  async list(sessionId: string, signal: AbortSignal, allowed?: Guard): Promise<TaskListResult> {
    const context = await this.context(sessionId, signal, allowed)
    const scan = await this.registry.scan(sessionId)
    const records = scan.records.filter(record => record.sandboxId === context.sandbox.sandboxId)
    const results = await Promise.all(records.map(record => this.serial(record.taskId, async () => {
      // A task from an older deployment connection remains visible as an unverified
      // history entry. It never reaches lookup, refresh, or a control helper.
      if (record.connection !== context.connection) {
        const stale = {
          ...record,
          status: TERMINAL_TASK_STATES.has(record.status) ? record.status : 'disconnected' as const,
          historyGap: true,
        }
        const message = record.status === 'invalid' ? 'identity_unconfirmed'
          : record.status === 'expired' ? 'sandbox_expired' : 'connection_lost'
        return { task: projectTask(stale, context.endAt, message), issue: { reason: 'connection_lost', taskId: record.taskId } }
      }
      try {
        const latest = await this.lookup(sessionId, record.taskId, context)
        if (!TERMINAL_TASK_STATES.has(latest.status)) await this.refresh(latest, context, signal)
        return { task: this.view(latest, context) }
      } catch (error) {
        // A record can become unreadable between scan and control. Preserve the
        // bounded historical projection and report the gap instead of dropping the
        // rest of the list. Authorization and cancellation errors still propagate.
        this.assertCurrent(context, signal)
        const message = identityFailure(error) ? 'identity_unconfirmed' : 'result_unavailable'
        const fallback = {
          ...record,
          status: TERMINAL_TASK_STATES.has(record.status) ? record.status : 'invalid' as const,
          historyGap: true,
        }
        return { task: projectTask(fallback, context.endAt, message), issue: { reason: 'record_unavailable', taskId: record.taskId } }
      }
    })))
    const tasks = results.map(result => result.task)
    this.assertCurrent(context, signal)
    return {
      tasks: tasks.sort((left, right) => right.startedAt - left.startedAt),
      issues: [...scan.issues.map(issue => ({ reason: issue.reason })), ...results.flatMap(result => result.issue ? [result.issue] : [])],
    }
  }

  async manage(
    sessionId: string, taskRef: string, action: TaskAction, input: string, waitTimeoutMs: number, signal: AbortSignal, allowed?: Guard,
  ): Promise<TaskResult> {
    if (!['connect', 'wait', 'sendStdin', 'kill'].includes(action)) throw new TypeError('Invalid background task action')
    if (!Number.isSafeInteger(waitTimeoutMs) || waitTimeoutMs < 0 || waitTimeoutMs > MAX_WAIT_MS) {
      throw new TypeError('wait_timeout_ms must be between 0 and 25000')
    }
    if (typeof input !== 'string' || Buffer.byteLength(input) > 16_384) throw new TypeError('stdin data exceeds 16384 bytes')
    const context = await this.context(sessionId, signal, allowed)
    const deadline = Date.now() + waitTimeoutMs
    while (true) {
      const result = await this.serial(taskRef, async () => {
        const record = await this.lookup(sessionId, taskRef, context)
        return this.control(record, context, action, input, signal)
      })
      this.assertCurrent(context, signal)
      if (result.cleanup) {
        // Release the target lock before inspecting peers so simultaneous stops cannot deadlock.
        const { tasks } = await this.list(sessionId, signal, context.isCurrent)
        result.cleanup.others = tasks.filter(task => task.taskRef !== taskRef).map(({ taskRef, status }) => ({ taskRef, status }))
      }
      if (action !== 'wait' || TERMINAL_TASK_STATES.has(result.task.status) || result.task.status === 'disconnected') return result
      const remaining = deadline - Date.now()
      if (remaining <= 0) return { ...result, waitTimedOut: true }
      await delay(Math.min(750, remaining), undefined, { signal })
    }
  }

  /** A watcher owns its requests, never the remote process. The UI list also refreshes idle tasks. */
  async *watch(sessionId: string, taskRef: string, signal: AbortSignal, allowed?: Guard): AsyncGenerator<TaskOutputFrame> {
    const context = await this.context(sessionId, signal, allowed)
    const owners = this.subscribers.get(sessionId) ?? new Set<AbortController>()
    if (owners.size >= 4) throw new Error('Too many background task subscriptions')
    const owner = new AbortController()
    owners.add(owner)
    this.subscribers.set(sessionId, owners)
    const lifetime = AbortSignal.any([signal, owner.signal])
    let poll: Promise<void> | undefined
    let failure: unknown
    try {
      const initial = await this.manage(sessionId, taskRef, 'wait', '', 0, lifetime, context.isCurrent)
      if (!initial.output) return
      if (initial.task.status === 'invalid' || initial.task.status === 'disconnected' || initial.task.status === 'expired') {
        yield initial.output
        return
      }
      poll = (async () => {
        while (!lifetime.aborted && !initial.output?.ended) {
          await delay(1000, undefined, { signal: lifetime })
          const next = await this.manage(sessionId, taskRef, 'wait', '', 0, lifetime, context.isCurrent)
          if (next.output?.ended) return
          if (next.task.status === 'disconnected' || next.task.status === 'invalid') {
            throw new Error('Background output requires a verified reconnect')
          }
        }
      })().catch(error => { failure = error; owner.abort() })
      for await (const frame of this.output.watch(sessionId, context.selectionId, taskRef, lifetime)) {
        this.assertCurrent(context, lifetime)
        yield frame
      }
      if (failure && !signal.aborted) throw failure
    } finally {
      owner.abort()
      await poll
      owners.delete(owner)
      if (!owners.size && this.subscribers.get(sessionId) === owners) this.subscribers.delete(sessionId)
    }
  }

  releaseSession(sessionId: string): void {
    for (const owner of this.subscribers.get(sessionId) ?? []) owner.abort()
    this.subscribers.delete(sessionId)
    this.output.releaseSession(sessionId)
  }

  releaseAll(): void {
    for (const sessionId of [...this.subscribers.keys()]) this.releaseSession(sessionId)
  }

  dispose(): void {
    this.disposed = true
    for (const sessionId of this.subscribers.keys()) this.releaseSession(sessionId)
    this.output.dispose()
  }

  private async context(sessionId: string, signal: AbortSignal, allowed?: Guard): Promise<TaskContext> {
    signal.throwIfAborted()
    if (this.disposed || (allowed && !allowed())) throw new Error('Background task authorization expired')
    const resolved = await this.resolve(sessionId, signal)
    const context = { ...resolved, isCurrent: () => resolved.isCurrent() && (!allowed || allowed()) }
    this.assertCurrent(context, signal)
    return context
  }

  private assertCurrent(context: TaskContext, signal: AbortSignal): void {
    signal.throwIfAborted()
    if (this.disposed || !context.isCurrent()) throw new Error('Background task selection or authorization changed')
  }

  private async lookup(sessionId: string, taskRef: string, context: TaskContext): Promise<TaskRecord> {
    const record = await this.registry.read(taskRef, sessionId)
    if (!record || record.sessionId !== sessionId || record.taskId !== taskRef || record.kind !== 'command'
          || record.owner !== await this.registry.owner() || record.connection !== context.connection
      || record.sandboxId !== context.sandbox.sandboxId) {
      throw new Error('This task reference is unavailable in the selected session and sandbox')
    }
    return record
  }

  private view(record: TaskRecord, context: TaskContext): TaskSnapshot {
    const reason = record.status === 'invalid' ? 'identity_unconfirmed' : record.status === 'disconnected' ? 'connection_lost' : undefined
    return projectTask(record, context.endAt, reason)
  }

  /** Host-only port query with process identity and authorization checks under the task lock. */
  async ports(sessionId: string, taskRef: string, selectionId: string, signal: AbortSignal, allowed?: Guard) {
    const context = await this.context(sessionId, signal, allowed)
    if (context.selectionId !== selectionId) throw new Error('Preview selection is no longer current')
    return this.serial(taskRef, async () => {
      const record = await this.lookup(sessionId, taskRef, context)
      this.assertCurrent(context, signal)
      if (TERMINAL_TASK_STATES.has(record.status) || record.status === 'stopping' || !record.identity) {
        return { status: record.status, ports: [], portsVerified: false }
      }
      const snapshot = await createProcess(context.sandbox).inspect(record, 'snapshot', undefined, signal, context.isCurrent)
      this.assertCurrent(context, signal)
      verifySnapshot(record, snapshot)
      const portsVerified = snapshot.status === 'running' && snapshot.portsVerified === true
      return {
        status: snapshot.status,
        ports: portsVerified ? snapshot.ports ?? [] : [],
        portsVerified,
      }
    })
  }

  private async control(
    record: TaskRecord, context: TaskContext, action: TaskAction, input: string, signal: AbortSignal,
  ): Promise<TaskResult> {
    if (action === 'connect') record.historyGap = true
    const ready = await this.refresh(record, context, signal)
    if (!ready) {
      const output = this.output.snapshot(record, context.selectionId)
      return { task: this.view(record, context), ...(output ? { output } : {}) }
    }
    let cleanup: TaskResult['cleanup']
    if (record.status === 'running' && (action === 'kill' || action === 'sendStdin')) {
      if (action === 'sendStdin' && !record.stdinEnabled) {
        throw new Error('This task is not accepting stdin')
      }
      this.assertCurrent(context, signal)
      try {
        let snapshot = await createProcess(context.sandbox).inspect(record, action === 'kill' ? 'kill' : 'stdin', input, signal, context.isCurrent)
        this.assertCurrent(context, signal)
        await this.accept(record, context, snapshot, false, signal)
        if (action === 'kill') {
          const deadline = Date.now() + 5000
          while (snapshot.status === 'stopping' && Date.now() < deadline) {
            await delay(100, undefined, { signal })
            this.assertCurrent(context, signal)
            snapshot = await createProcess(context.sandbox).inspect(record, 'snapshot', undefined, signal, context.isCurrent)
            await this.accept(record, context, snapshot, false, signal)
          }
          cleanup = { ports: snapshot.ports ?? [], portsVerified: snapshot.portsVerified ?? false, others: [] }
        }
      } catch (error) {
        this.assertCurrent(context, signal)
        if (!identityFailure(error)) throw context.redact(error)
        await this.lost(record, error, context.selectionId)
        return { task: this.view(record, context) }
      }
    }
    const output = this.output.snapshot(record, context.selectionId)
    return { task: this.view(record, context), ...(output ? { output } : {}), ...(cleanup ? { cleanup } : {}) }
  }

  private async refresh(record: TaskRecord, context: TaskContext, signal: AbortSignal): Promise<boolean> {
    this.assertCurrent(context, signal)
    if (record.status === 'invalid' || record.status === 'expired') return false
    if (TERMINAL_TASK_STATES.has(record.status) && this.output.has(record, context.selectionId)) return true
    try {
      const current = await this.resolve(record.sessionId, signal)
      if (current.connection !== context.connection || current.selectionId !== context.selectionId) {
        throw new Error('Background task connection or selection changed')
      }
      this.assertCurrent(context, signal)
      const snapshot = await createProcess(context.sandbox).inspect(record, 'snapshot', undefined, signal, context.isCurrent)
      this.assertCurrent(context, signal)
      await this.accept(record, context, snapshot, false, signal)
      return true
    } catch (error) {
      this.assertCurrent(context, signal)
      await this.lost(record, error, context.selectionId)
      return false
    }
  }

  private async lost(record: TaskRecord, error: unknown, selectionId: string): Promise<void> {
    if (TERMINAL_TASK_STATES.has(record.status)) return
    record.status = identityFailure(error) ? 'invalid' : 'disconnected'
    record.historyGap = true
    // Keep the manager compatible with lightweight output adapters used by
    // callers that only implement the stable #2 snapshot/watch surface.
    this.output.markGap?.(record, selectionId)
    await this.registry.save(record)
  }

  private async accept(
    record: TaskRecord, context: TaskContext, snapshot: RunnerSnapshot, starting: boolean, signal: AbortSignal,
  ): Promise<void> {
    verifySnapshot(record, snapshot)
    const previous = JSON.stringify(record)
    Object.assign(record, {
      cwd: snapshot.cwd, identity: snapshot.identity, status: snapshot.status, startedAt: snapshot.startedAt,
      ...(snapshot.sdkCommandDigest ? { sdkCommandDigest: snapshot.sdkCommandDigest } : {}),
      ...(snapshot.endedAt !== undefined ? { endedAt: snapshot.endedAt } : {}),
      ...(snapshot.exitCode !== undefined ? { exitCode: snapshot.exitCode } : {}),
    })
    if (snapshot.stdout.offset || snapshot.stderr.offset || (!starting && !this.output.has(record, context.selectionId))) {
      record.historyGap = true
    }
    if (starting || previous !== JSON.stringify(record)) await this.registry.save(record)
    this.assertCurrent(context, signal)
    this.output.sync(record, context.selectionId, snapshot, starting)
  }

  private async serial<T>(key: string, run: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve()
    const pending = previous.catch(() => {}).then(run)
    this.locks.set(key, pending)
    try { return await pending }
    finally { if (this.locks.get(key) === pending) this.locks.delete(key) }
  }
}
