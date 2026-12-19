/** Session-authorized registry for ordinary background processes. */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import type { ProcessInfo, Sandbox } from 'e2b'
import type { CommandStore } from './commands.js'
import type { CommandView } from './command-output.js'
import type { PanelResult } from './panel-wire.js'

const ROOT = '/home/user/.dsh-e2b/background-tasks'
const OWNER_KEY = 'DSH_E2B_BACKGROUND_TASK'
const NONCE_KEY = 'DSH_E2B_BACKGROUND_NONCE'
const MAX_TASKS = 64

export interface BackgroundContext {
  sessionId: string
  connection: string
  sandboxId: string
  selectionId: string
  selectionOwner: string
  sandboxEndAt?: number
  sandbox: Sandbox
  commands: CommandStore
  isCurrent: () => boolean
}

export interface BackgroundTaskView {
  id: string
  callId: string
  commandPreview?: string
  status: 'starting' | 'running' | 'waiting' | 'stopping' | 'stopped' | 'done' | 'failed' | 'unknown' | 'timed-out'
  startedAt: number
  endedAt?: number
  exitCode?: number
  stdinOpen: boolean
  identityVerified: boolean
  historyGap: boolean
  timeoutAt?: number
  sandboxEndAt?: number
  truncated: boolean
  chunks: CommandView['chunks']
  stderrTail?: string
}

export interface StartBackgroundOptions {
  stdinOpen?: boolean
  timeoutMs?: number
}

interface BackgroundRecord {
  version: 1
  id: string
  callId: string
  pid: number
  owner: string
  /** Identifies the selection that launched the task. A clean selection release marks it closed. */
  selectionOwner?: string
  nonce: string
  commandHash: string
  commandPreview?: string
  cwd?: string
  stdinOpen: boolean
  startedAt: number
  processStartTicks?: string
  signature: string
  timeoutAt?: number
  sandboxEndAt?: number
  status: BackgroundTaskView['status']
  selectionClosed?: boolean
  endedAt?: number
  exitCode?: number
  historyGap?: boolean
}

interface BackgroundReference {
  record: BackgroundRecord
  context: BackgroundContext
  commandTaskId: string
  command: string
  attached: boolean
  timer?: NodeJS.Timeout
  stopping?: Promise<PanelResult>
  stopConfirmed?: boolean
  ownerKey: string
  timedOut?: boolean
}

interface PendingStart {
  context: BackgroundContext
  ownerKey: string
  taskId?: string
  settled: Promise<void>
  resolve: () => void
}

/** The background additions supplied by the shared CommandStore implementation. */
interface BackgroundCommands {
  startBackground: (
    sandbox: Sandbox, callId: string, command: string, cwd: string | undefined, signal: AbortSignal,
    preview?: string, options?: { stdinOpen?: boolean, envs?: Record<string, string> },
  ) => Promise<{ taskId: string, pid: number, taskRef: unknown, wait: Promise<{ exitCode: number, stdout: string, stderr: string, truncated: boolean }> }>
  adoptBackground: (
    sandbox: Sandbox, pid: number, options: { taskId: string, callId: string, preview?: string, stdinOpen?: boolean, startedAt?: number }, signal: AbortSignal,
  ) => Promise<{ taskId: string, pid: number, taskRef: unknown, wait: Promise<{ exitCode: number, stdout: string, stderr: string, truncated: boolean }> }>
  sendStdin: (taskId: string, sandbox: Sandbox, data: string | Uint8Array, signal: AbortSignal) => Promise<boolean>
  stop: (taskId: string, sandbox: Sandbox, signal: AbortSignal) => Promise<PanelResult>
}

type BackgroundStart = Awaited<ReturnType<BackgroundCommands['startBackground']>>

function backgroundCommands(store: CommandStore): BackgroundCommands {
  return store as unknown as BackgroundCommands
}

/** Persists identity metadata only. Command output remains in CommandStore. */
export class BackgroundTaskStore {
  private readonly records = new Map<string, BackgroundRecord>()
  private readonly references = new Map<string, BackgroundReference>()
  private readonly contexts = new Map<string, BackgroundContext>()
  private readonly loaded = new Set<string>()
  private readonly listeners = new Map<string, Set<() => void>>()
  private readonly writes = new Map<string, Promise<void>>()
  private readonly loading = new Map<string, Promise<void>>()
  private readonly outputCache = new Map<string, Pick<CommandView, 'chunks' | 'truncated' | 'stderrTail'>>()
  private readonly directories = new Set<string>()
  private readonly pendingStarts = new Map<string, PendingStart>()
  private closed = false

  constructor(private readonly onChange: (sessionId: string) => void = () => {}) {}

  subscribe(sessionId: string, listener: () => void): () => void {
    if (this.closed) return () => {}
    let listeners = this.listeners.get(sessionId)
    if (!listeners) this.listeners.set(sessionId, listeners = new Set())
    listeners.add(listener)
    return () => {
      listeners?.delete(listener)
      if (listeners?.size === 0) this.listeners.delete(sessionId)
    }
  }

  async list(context: BackgroundContext, signal: AbortSignal): Promise<BackgroundTaskView[]> {
    this.assertCurrent(context, signal)
    await this.loadAndReconcile(context, signal)
    return this.views(context)
  }

  async start(
    context: BackgroundContext,
    callId: string,
    command: string,
    cwd: string | undefined,
    preview: string | undefined,
    options: StartBackgroundOptions,
    signal: AbortSignal,
  ): Promise<BackgroundTaskView> {
    this.assertCurrent(context, signal)
    if (typeof command !== 'string' || !command.trim() || command.length > 32_768) throw new TypeError('command must contain 1 to 32768 characters')
    if (cwd !== undefined && (!cwd.startsWith('/') || cwd.includes('\u0000'))) throw new TypeError('cwd must be an absolute sandbox path')
    if (options.timeoutMs !== undefined && (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1000 || options.timeoutMs > 604_800_000)) {
      throw new TypeError('timeoutMs must be an integer from 1000 to 604800000')
    }
    await this.loadAndReconcile(context, signal)
    const id = randomUUID()
    const owner = this.owner(context)
    const activeCount = Array.from(this.records.values()).filter(record => record.owner === owner
      && record.selectionClosed !== true
      && record.endedAt === undefined && (this.references.has(record.id) || record.status === 'starting'
        || record.status === 'running' || record.status === 'waiting' || record.status === 'stopping'
        || record.status === 'unknown')).length
    if (activeCount >= MAX_TASKS) throw new Error(`Too many active background tasks (limit ${MAX_TASKS})`)
    const record: BackgroundRecord = {
      version: 1, id, callId: callId || randomUUID(), pid: 0, owner, nonce: randomUUID(),
      selectionOwner: context.selectionOwner,
      commandHash: commandHash(command), commandPreview: preview, cwd,
      stdinOpen: options.stdinOpen === true, startedAt: Date.now(), status: 'starting',
      signature: '',
      ...(options.timeoutMs ? { timeoutAt: Date.now() + options.timeoutMs } : {}),
      ...(context.sandboxEndAt ? { sandboxEndAt: context.sandboxEndAt } : {}),
    }
    record.signature = this.signature(context, record)
    this.records.set(id, record)
    let resolveStart!: () => void
    const pending: PendingStart = {
      context, ownerKey: owner, settled: new Promise<void>(resolve => { resolveStart = resolve }), resolve: () => resolveStart(),
    }
    this.pendingStarts.set(id, pending)
    let started: BackgroundStart | undefined
    try {
      await this.ensureDirectory(context, owner, signal)
      await this.persistRecord(context.sandbox, record, signal)
      this.notify(context.sessionId)
      started = await backgroundCommands(context.commands).startBackground(
        context.sandbox, record.callId, command, cwd, signal, preview,
        { stdinOpen: record.stdinOpen, envs: this.processMarker(record) },
      )
      pending.taskId = started.taskId
      this.assertCurrent(context, signal)
      record.pid = started.pid
      const identity = await this.verifyStartedProcess(context, record, signal)
      if (!identity) {
        throw new Error('Started process identity could not be verified')
      }
      record.processStartTicks = identity
      record.status = record.stdinOpen ? 'waiting' : 'running'
      const reference: BackgroundReference = { record, context, commandTaskId: started.taskId, command, attached: true, ownerKey: owner }
      this.references.set(id, reference)
      await this.persistRecord(context.sandbox, record, signal)
      this.watchReference(reference, started.wait)
      this.scheduleTimeout(reference)
      this.notify(context.sessionId)
      return this.view(record, reference)
    } catch (error) {
      if (started) {
        const result = await backgroundCommands(context.commands).stop(
          started.taskId, context.sandbox, AbortSignal.timeout(15_000),
        ).catch(() => 'failed' as PanelResult)
        if (result !== 'ok') {
          record.status = 'unknown'
          record.historyGap = true
          const reference: BackgroundReference = {
            record, context, commandTaskId: started.taskId, command, attached: true, ownerKey: owner,
          }
          this.references.set(id, reference)
          this.watchReference(reference, started.wait)
          await this.persistRecord(context.sandbox, record, AbortSignal.timeout(5_000)).catch(() => {})
          this.notify(context.sessionId)
          throw error
        }
      }
      this.records.delete(id)
      await context.sandbox.files.remove(this.recordPath(owner, id), { signal: AbortSignal.timeout(5_000) }).catch(() => {})
      this.notify(context.sessionId)
      throw error
    } finally {
      this.pendingStarts.delete(id)
      pending.resolve()
    }
  }

  async input(id: string, value: unknown, context: BackgroundContext, signal: AbortSignal): Promise<PanelResult> {
    if (typeof value !== 'string' || value.length === 0 || value.length > 16_384) {
      throw new TypeError('input must be a non-empty string up to 16384 characters')
    }
    this.assertCurrent(context, signal)
    await this.loadAndReconcile(context, signal)
    const record = this.records.get(id)
    if (!record) return 'stale'
    if (!record.stdinOpen) return 'unsupported'
    const reference = await this.controlReference(id, context, signal)
    if (!reference) return record.status === 'unknown' ? 'unverified' : 'stale'
    try {
      const sent = await backgroundCommands(reference.context.commands).sendStdin(
        reference.commandTaskId, reference.context.sandbox, value, signal,
      )
      if (sent) reference.record.status = 'running'
      return sent ? 'ok' : 'stale'
    } catch {
      return signal.aborted ? 'stale' : 'failed'
    }
  }

  async stop(id: string, context: BackgroundContext, signal: AbortSignal): Promise<PanelResult> {
    this.assertCurrent(context, signal)
    await this.loadAndReconcile(context, signal)
    const record = this.records.get(id)
    if (!record) return 'stale'
    const reference = await this.controlReference(id, context, signal)
    if (!reference) return record.status === 'unknown' ? 'unverified' : 'stale'
    if (reference.stopping) return 'busy'
    reference.record.status = 'stopping'
    reference.stopping = backgroundCommands(reference.context.commands).stop(reference.commandTaskId, reference.context.sandbox, signal)
    await this.persistRecord(reference.context.sandbox, reference.record, signal).catch(() => {})
    this.notify(context.sessionId)
    try {
      const result = await reference.stopping
      if (result === 'ok') {
        reference.stopConfirmed = true
        reference.record.status = 'stopped'
      } else if (reference.record.endedAt === undefined) {
        reference.record.status = reference.record.stdinOpen ? 'waiting' : 'running'
      }
      await this.persistRecord(reference.context.sandbox, reference.record, AbortSignal.timeout(5_000)).catch(() => {})
      return result
    } catch (error) {
      if (reference.record.endedAt === undefined) reference.record.status = reference.record.stdinOpen ? 'waiting' : 'running'
      await this.persistRecord(reference.context.sandbox, reference.record, AbortSignal.timeout(5_000)).catch(() => {})
      throw error
    } finally {
      reference.stopping = undefined
      this.notify(context.sessionId)
    }
  }

  async *watch(context: BackgroundContext, signal: AbortSignal): AsyncGenerator<BackgroundTaskView[]> {
    this.assertCurrent(context, signal)
    const loadedKey = this.contextKey(context)
    if (Array.from(this.records.values()).some(record => record.owner === this.owner(context)
      && record.status === 'unknown' && !this.references.has(record.id))) this.loaded.delete(loadedKey)
    await this.loadAndReconcile(context, signal)
    let dirty = true
    let wake: (() => void) | undefined
    const listener = () => { dirty = true; wake?.() }
    const unsubscribe = this.subscribe(context.sessionId, listener)
    const subscribeCommands = (context.commands as CommandStore & { subscribe?: (listener: () => void) => () => void }).subscribe
    const unsubscribeCommands = subscribeCommands?.call(context.commands, listener) ?? (() => {})
    signal.addEventListener('abort', listener, { once: true })
    try {
      while (!signal.aborted && !this.closed && this.isCurrent(context)) {
        if (!dirty) await new Promise<void>(resolve => { wake = resolve })
        wake = undefined
        if (signal.aborted || this.closed || !this.isCurrent(context)) return
        await this.loadAndReconcile(context, signal)
        dirty = false
        yield this.views(context)
      }
    } finally {
      signal.removeEventListener('abort', listener)
      unsubscribe()
      unsubscribeCommands()
    }
  }

  async closeContext(context: BackgroundContext, signal: AbortSignal): Promise<void> {
    const owner = this.owner(context)
    this.contexts.set(owner, context)
    const pending = Array.from(this.pendingStarts.values()).filter(item => item.ownerKey === owner)
    await Promise.all(pending.map(item => this.waitForPendingStart(item, signal)))
    const references = Array.from(this.references.values()).filter(item => item.ownerKey === owner)
    await Promise.all(references.map(async reference => {
      if (reference.timer) clearTimeout(reference.timer)
      try {
        if (reference.attached) {
          const verified = await this.identityMatches(reference, signal).catch(() => false)
          if (verified) {
            const result = await backgroundCommands(reference.context.commands).stop(reference.commandTaskId, reference.context.sandbox, signal)
            if (result === 'ok') {
              reference.stopConfirmed = true
              reference.record.status = 'stopped'
              reference.record.endedAt ??= Date.now()
              const command = reference.context.commands.snapshot().find(task => task.id === reference.commandTaskId)
              if (command?.exitCode !== undefined) reference.record.exitCode = command.exitCode
            } else {
              reference.record.status = 'unknown'
              reference.record.historyGap = true
            }
            reference.record.selectionClosed = true
          } else {
            reference.record.status = 'unknown'
            reference.record.historyGap = true
            reference.record.selectionClosed = true
          }
          await this.persistRecord(reference.context.sandbox, reference.record, AbortSignal.timeout(5_000)).catch(() => {})
        }
        this.cacheOutput(reference)
      } catch {
        reference.record.status = 'unknown'
        reference.record.historyGap = true
        reference.record.selectionClosed = true
        await this.persistRecord(reference.context.sandbox, reference.record, AbortSignal.timeout(5_000)).catch(() => {})
      } finally {
        this.references.delete(reference.record.id)
      }
    }))
    for (const record of this.records.values()) {
      if (record.owner !== owner || record.selectionOwner !== context.selectionOwner || this.references.has(record.id)) continue
      if (record.endedAt === undefined && ['starting', 'running', 'waiting', 'stopping', 'timed-out', 'unknown'].includes(record.status)) {
        record.status = 'unknown'
        record.historyGap = true
        record.selectionClosed = true
        await this.persistRecord(context.sandbox, record, AbortSignal.timeout(5_000)).catch(() => {})
      }
    }
    this.contexts.delete(owner)
    this.loaded.delete(this.contextKey(context))
    this.directories.delete(this.ownerPath(owner))
    this.notify(context.sessionId)
  }

  async close(signal: AbortSignal): Promise<void> {
    if (this.closed) return
    const contexts = new Map(this.contexts)
    for (const reference of this.references.values()) contexts.set(reference.ownerKey, reference.context)
    for (const context of contexts.values()) await this.closeContext(context, signal).catch(() => {})
    this.closed = true
    for (const reference of this.references.values()) if (reference.timer) clearTimeout(reference.timer)
    this.references.clear()
    this.contexts.clear()
    this.loaded.clear()
    this.loading.clear()
    this.outputCache.clear()
    this.pendingStarts.clear()
    this.directories.clear()
    this.listeners.clear()
  }

  private async loadAndReconcile(context: BackgroundContext, signal: AbortSignal): Promise<void> {
    const owner = this.owner(context)
    this.contexts.set(owner, context)
    const loadedKey = this.contextKey(context)
    if (this.loaded.has(loadedKey)) return
    const pending = this.loading.get(loadedKey)
    if (pending) return pending
    const load = this.reconcile(context, signal, owner, loadedKey)
    this.loading.set(loadedKey, load)
    try {
      await load
      this.loaded.add(loadedKey)
    } finally {
      if (this.loading.get(loadedKey) === load) this.loading.delete(loadedKey)
    }
  }

  private async reconcile(context: BackgroundContext, signal: AbortSignal, owner: string, loadedKey: string): Promise<void> {
    await this.ensureDirectory(context, owner, signal)
    const entries = await context.sandbox.files.list(this.ownerPath(owner), { signal })
    const loaded: BackgroundRecord[] = []
    for (const entry of entries.filter(item => item.type === 'file')) {
      const record = await context.sandbox.files.read(entry.path, { signal })
        .then(value => this.decryptRecord(context, value)).catch(() => undefined)
      if (this.validRecord(record) && record.owner === owner) loaded.push(record)
    }
    loaded.sort((a, b) => a.startedAt - b.startedAt)
    for (const record of loaded.slice(-MAX_TASKS)) this.records.set(record.id, record)
    for (const record of loaded.slice(0, -MAX_TASKS)) {
      this.records.delete(record.id)
      await context.sandbox.files.remove(this.recordPath(owner, record.id), { signal: AbortSignal.timeout(5_000) }).catch(() => {})
    }
    const processes = await context.sandbox.commands.list({ signal, requestTimeoutMs: 10_000 })
    for (const record of this.records.values()) {
      if (record.owner !== owner || this.references.has(record.id)) continue
      if (record.selectionClosed === true) continue
      if (record.selectionOwner !== context.selectionOwner) {
        record.status = 'unknown'
        record.historyGap = true
        record.selectionClosed = true
        await this.persistRecord(context.sandbox, record, AbortSignal.timeout(5_000)).catch(() => {})
        continue
      }
      if (record.selectionOwner === undefined) {
        if (record.endedAt === undefined && ['starting', 'running', 'waiting', 'stopping', 'timed-out', 'unknown'].includes(record.status)) {
          record.status = 'unknown'
          record.historyGap = true
          record.selectionClosed = true
          await this.persistRecord(context.sandbox, record, AbortSignal.timeout(5_000)).catch(() => {})
        }
        continue
      }
      const process = processes.find(item => this.matches(context, record, item, false))
      if (!process || !['starting', 'running', 'waiting', 'stopping', 'timed-out', 'unknown'].includes(record.status)) {
        if (['starting', 'running', 'waiting', 'stopping', 'timed-out'].includes(record.status)) {
          record.status = 'unknown'
          record.historyGap = true
          await this.persistRecord(context.sandbox, record, signal).catch(() => {})
        }
        continue
      }
      try {
        record.pid = process.pid
        const identity = await this.readProcessIdentity(context.sandbox, record.pid, signal)
        if (!identity || !record.processStartTicks || identity !== record.processStartTicks
          || !this.matches(context, record, process, true)
          || !await this.findMatchingProcess(context.sandbox, record, signal)) {
          await this.markUnknown(context, record)
          continue
        }
        const adopted = await backgroundCommands(context.commands).adoptBackground(context.sandbox, record.pid, {
          taskId: record.id, callId: record.callId, preview: record.commandPreview,
          stdinOpen: record.stdinOpen, startedAt: record.startedAt,
        }, signal)
        const secondIdentity = await this.readProcessIdentity(context.sandbox, record.pid, signal)
        if (!secondIdentity || secondIdentity !== identity || !await this.findMatchingProcess(context.sandbox, record, signal)) {
          await this.markUnknown(context, record)
          this.detach(adopted.taskRef)
          continue
        }
        record.processStartTicks = identity
        record.selectionOwner = context.selectionOwner
        const reference: BackgroundReference = { record, context, commandTaskId: adopted.taskId, command: '', attached: true, ownerKey: owner }
        record.status = record.stdinOpen ? 'waiting' : 'running'
        record.historyGap = true
        this.references.set(record.id, reference)
        this.watchReference(reference, adopted.wait)
        this.scheduleTimeout(reference)
        await this.persistRecord(context.sandbox, record, signal).catch(() => {})
      } catch {
        await this.markUnknown(context, record)
      }
    }
    await this.prune(context, owner)
    this.notify(context.sessionId)
  }

  private async ensureDirectory(context: BackgroundContext, owner: string, signal: AbortSignal): Promise<void> {
    const path = this.ownerPath(owner)
    if (this.directories.has(path)) return
    const base = '/home/user/.dsh-e2b'
    if (!await context.sandbox.files.exists(base, { signal })) await context.sandbox.files.makeDir(base, { signal })
    if (!await context.sandbox.files.exists(ROOT, { signal })) await context.sandbox.files.makeDir(ROOT, { signal })
    if (!await context.sandbox.files.exists(path, { signal })) await context.sandbox.files.makeDir(path, { signal })
    this.directories.add(path)
  }

  private async waitForPendingStart(item: PendingStart, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return
    let timer: NodeJS.Timeout | undefined
    let abort: (() => void) | undefined
    const deadline = new Promise<void>(resolve => {
      timer = setTimeout(resolve, 5_000)
      abort = () => resolve()
      signal.addEventListener('abort', abort, { once: true })
    })
    try { await Promise.race([item.settled, deadline]) }
    finally {
      if (timer) clearTimeout(timer)
      if (abort) signal.removeEventListener('abort', abort)
    }
  }

  private async controlReference(id: string, context: BackgroundContext, signal: AbortSignal): Promise<BackgroundReference | undefined> {
    this.assertCurrent(context, signal)
    await this.loadAndReconcile(context, signal)
    const record = this.records.get(id)
    const reference = this.references.get(id)
    if (!record || !reference || reference.record.owner !== this.owner(context)
      || this.contextKey(reference.context) !== this.contextKey(context)) return
    reference.context = context
    if (!reference.attached || !await this.identityMatches(reference, signal).catch(() => false)) {
      record.status = 'unknown'
      record.historyGap = true
      reference.attached = false
      await this.persistRecord(context.sandbox, record, signal).catch(() => {})
      this.notify(context.sessionId)
      return
    }
    return reference
  }

  private async identityMatches(reference: BackgroundReference, signal: AbortSignal): Promise<boolean> {
    const processes = await reference.context.sandbox.commands.list({ signal, requestTimeoutMs: 10_000 })
    const first = processes.find(process => this.matches(reference.context, reference.record, process, true))
    if (!first) return false
    const identity = await this.readProcessIdentity(reference.context.sandbox, reference.record.pid, signal)
    return !!reference.record.processStartTicks && !!identity && identity === reference.record.processStartTicks
  }

  private matches(_context: BackgroundContext, record: BackgroundRecord, process: ProcessInfo, requirePid = true): boolean {
    return (!requirePid || process.pid === record.pid) && process.cmd === '/bin/bash'
      && process.args.length === 3 && process.args[0] === '-l' && process.args[1] === '-c'
      && commandHash(process.args[2] ?? '') === record.commandHash
      && process.envs[OWNER_KEY] === record.owner && process.envs[NONCE_KEY] === record.nonce
      && process.envs.DSH_E2B_BACKGROUND_SIGNATURE === record.signature
      && process.envs.DSH_E2B_BACKGROUND_TASK_ID === record.id
      && process.envs.DSH_E2B_BACKGROUND_STARTED_AT === String(record.startedAt)
      && process.envs.DSH_E2B_BACKGROUND_STDIN === (record.stdinOpen ? '1' : '0')
      && (record.cwd === undefined || process.cwd === record.cwd)
  }

  private processMarker(record: BackgroundRecord): Record<string, string> {
    return {
      [OWNER_KEY]: record.owner,
      [NONCE_KEY]: record.nonce,
      DSH_E2B_BACKGROUND_SIGNATURE: record.signature,
      DSH_E2B_BACKGROUND_TASK_ID: record.id,
      DSH_E2B_BACKGROUND_STARTED_AT: String(record.startedAt),
      DSH_E2B_BACKGROUND_STDIN: record.stdinOpen ? '1' : '0',
    }
  }

  private watchReference(reference: BackgroundReference, wait: Promise<unknown>): void {
    void wait.then(result => {
      const value = result as { exitCode: number }
      reference.record.exitCode = value.exitCode
      reference.record.status = reference.timedOut ? 'timed-out' : reference.stopConfirmed ? 'stopped' : value.exitCode === 0 ? 'done' : 'failed'
      reference.record.endedAt = Date.now()
    }, () => {
      reference.record.status = 'unknown'
      reference.record.historyGap = true
    }).finally(async () => {
      reference.attached = false
      if (reference.timer) clearTimeout(reference.timer)
      this.cacheOutput(reference)
      if (this.closed || this.references.get(reference.record.id) !== reference) return
      this.references.delete(reference.record.id)
      if (reference.record.status === 'unknown') this.loaded.delete(this.contextKey(reference.context))
      await this.persistRecord(reference.context.sandbox, reference.record, AbortSignal.timeout(5000)).catch(() => {})
      await this.prune(reference.context, reference.record.owner)
      if (reference.record.status === 'unknown') this.loaded.delete(this.contextKey(reference.context))
      this.notify(reference.context.sessionId)
    })
  }

  private scheduleTimeout(reference: BackgroundReference): void {
    const deadline = reference.record.timeoutAt
    if (deadline === undefined) return
    reference.timer = setTimeout(() => {
      reference.timedOut = true
      reference.record.status = 'timed-out'
      this.notify(reference.context.sessionId)
      void this.identityMatches(reference, AbortSignal.timeout(10_000)).then(verified => {
        if (!verified) {
          reference.record.status = 'unknown'
          reference.record.historyGap = true
          return
        }
        return backgroundCommands(reference.context.commands).stop(reference.commandTaskId, reference.context.sandbox, AbortSignal.timeout(15_000))
          .then(result => { if (result !== 'ok') { reference.record.status = 'unknown'; reference.record.historyGap = true } })
      }).catch(() => {
        reference.record.status = 'unknown'
        reference.record.historyGap = true
      }).finally(() => this.notify(reference.context.sessionId))
    }, Math.max(0, Math.min(deadline - Date.now(), 2_147_483_647))).unref()
  }

  private view(record: BackgroundRecord, reference: BackgroundReference | undefined): BackgroundTaskView {
    const command = reference?.attached
      ? reference.context.commands.snapshot().find(task => task.id === reference.commandTaskId)
      : this.outputCache.get(record.id)
    return {
      id: record.id, callId: record.callId,
      commandPreview: record.commandPreview, status: record.status, startedAt: record.startedAt,
      ...(record.endedAt === undefined ? {} : { endedAt: record.endedAt }),
      ...(record.exitCode === undefined ? {} : { exitCode: record.exitCode }),
      stdinOpen: record.stdinOpen, identityVerified: reference?.attached === true,
      historyGap: record.historyGap === true, ...(record.timeoutAt === undefined ? {} : { timeoutAt: record.timeoutAt }),
      ...(record.sandboxEndAt === undefined ? {} : { sandboxEndAt: record.sandboxEndAt }),
      truncated: command?.truncated ?? record.historyGap === true, chunks: command?.chunks ?? [],
      ...(command?.stderrTail ? { stderrTail: command.stderrTail } : {}),
    }
  }

  private views(context: BackgroundContext): BackgroundTaskView[] {
    const owner = this.owner(context)
    return Array.from(this.records.values()).filter(record => record.owner === owner)
      .map(record => this.view(record, this.references.get(record.id))).sort((a, b) => a.startedAt - b.startedAt)
  }

  private cacheOutput(reference: BackgroundReference): void {
    const command = reference.context.commands.snapshot().find(task => task.id === reference.commandTaskId)
    if (!command) return
    this.outputCache.set(reference.record.id, {
      chunks: command.chunks.slice(-256), truncated: command.truncated,
      ...(command.stderrTail ? { stderrTail: command.stderrTail } : {}),
    })
  }

  private async prune(context: BackgroundContext, owner: string): Promise<void> {
    const records = Array.from(this.records.values()).filter(record => record.owner === owner)
      .sort((a, b) => a.startedAt - b.startedAt)
    const excess = records.filter(record => !this.references.has(record.id)).slice(0, Math.max(0, records.length - MAX_TASKS))
    for (const record of excess) {
      this.records.delete(record.id)
      this.outputCache.delete(record.id)
      await context.sandbox.files.remove(this.recordPath(owner, record.id), { signal: AbortSignal.timeout(5_000) }).catch(() => {})
    }
  }

  private async markUnknown(context: BackgroundContext, record: BackgroundRecord): Promise<void> {
    record.status = 'unknown'
    record.historyGap = true
    await this.persistRecord(context.sandbox, record, AbortSignal.timeout(5_000)).catch(() => {})
  }

  private detach(taskRef: unknown): void {
    if (taskRef && typeof taskRef === 'object' && 'disconnect' in taskRef
      && typeof (taskRef as { disconnect?: unknown }).disconnect === 'function') {
      try { (taskRef as { disconnect: () => void }).disconnect() } catch { /* best effort */ }
    }
  }

  private validRecord(value: unknown): value is BackgroundRecord {
    if (!value || typeof value !== 'object') return false
    const record = value as Partial<BackgroundRecord>
    return record.version === 1 && typeof record.id === 'string' && typeof record.callId === 'string'
      && Number.isSafeInteger(record.pid) && typeof record.owner === 'string' && typeof record.nonce === 'string'
      && typeof record.commandHash === 'string' && /^[a-f0-9]{64}$/u.test(record.commandHash)
      && typeof record.nonce === 'string' && typeof record.signature === 'string'
      && typeof record.stdinOpen === 'boolean' && Number.isFinite(record.startedAt) && typeof record.status === 'string'
  }

  private async persistRecord(sandbox: Sandbox, record: BackgroundRecord, signal: AbortSignal): Promise<void> {
    const reference = this.references.get(record.id)
    const context = reference?.context ?? this.contexts.get(record.owner)
    if (!context) throw new Error('Background task context was released before its identity could be saved')
    const path = this.recordPath(record.owner, record.id)
    const previous = this.writes.get(path) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>(resolve => { release = resolve })
    this.writes.set(path, current)
    await previous.catch(() => {})
    try {
      signal.throwIfAborted()
      await sandbox.files.write(path, this.encryptRecord(context, record), { signal })
    } finally {
      release()
      if (this.writes.get(path) === current) this.writes.delete(path)
    }
  }

  private owner(context: BackgroundContext): string {
    return createHash('sha256').update(JSON.stringify([context.sessionId, context.connection, context.sandboxId])).digest('hex')
  }

  private signature(context: BackgroundContext, record: BackgroundRecord): string {
    return createHmac('sha256', context.connection).update(JSON.stringify([
      record.owner, record.id, record.nonce, record.commandHash, record.cwd ?? null,
      record.stdinOpen, record.startedAt,
    ])).digest('hex')
  }

  private contextKey(context: BackgroundContext): string {
    return JSON.stringify([context.sessionId, context.connection, context.sandboxId, context.selectionId])
  }

  private encryptionKey(context: BackgroundContext): Buffer {
    return createHash('sha256').update('dsh-e2b-background-manifest\0').update(context.connection).digest()
  }

  private encryptRecord(context: BackgroundContext, record: BackgroundRecord): string {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(context), iv)
    cipher.setAAD(Buffer.from(record.owner))
    const data = Buffer.concat([cipher.update(JSON.stringify(record)), cipher.final()])
    return JSON.stringify({ version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') })
  }

  private decryptRecord(context: BackgroundContext, value: string): BackgroundRecord | undefined {
    const envelope = JSON.parse(value) as { version?: number, iv?: string, tag?: string, data?: string }
    if (envelope.version !== 1 || !envelope.iv || !envelope.tag || !envelope.data) return
    const owner = this.owner(context)
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(context), Buffer.from(envelope.iv, 'base64'))
    decipher.setAAD(Buffer.from(owner))
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'))
    const plain = Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString()
    const record = JSON.parse(plain) as BackgroundRecord
    return record.owner === owner && record.signature === this.signature(context, record) ? record : undefined
  }

  private async findMatchingProcess(sandbox: Sandbox, record: BackgroundRecord, signal: AbortSignal): Promise<boolean> {
    const processes = await sandbox.commands.list({ signal, requestTimeoutMs: 10_000 })
    return processes.some(process => process.pid === record.pid && process.cmd === '/bin/bash'
      && process.args.length === 3 && process.args[0] === '-l' && process.args[1] === '-c'
      && commandHash(process.args[2] ?? '') === record.commandHash
      && process.envs[OWNER_KEY] === record.owner && process.envs[NONCE_KEY] === record.nonce
      && process.envs.DSH_E2B_BACKGROUND_SIGNATURE === record.signature
      && process.envs.DSH_E2B_BACKGROUND_TASK_ID === record.id
      && process.envs.DSH_E2B_BACKGROUND_STARTED_AT === String(record.startedAt)
      && process.envs.DSH_E2B_BACKGROUND_STDIN === (record.stdinOpen ? '1' : '0')
      && (record.cwd === undefined || process.cwd === record.cwd))
  }

  /** The provider can expose the process a few milliseconds after the SDK
   * handshake resolves. Retry the identity pair briefly before rejecting the
   * launch, while keeping the caller's cancellation and lease bounds. */
  private async verifyStartedProcess(
    context: BackgroundContext, record: BackgroundRecord, signal: AbortSignal,
  ): Promise<string | undefined> {
    const deadline = Date.now() + 5_000
    let delay = 50
    while (!signal.aborted && Date.now() <= deadline) {
      const identity = await this.readProcessIdentity(context.sandbox, record.pid, signal)
      if (identity && await this.findMatchingProcess(context.sandbox, record, signal)) return identity
      await new Promise<void>(resolve => {
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const timer = setTimeout(finish, Math.min(delay, Math.max(0, deadline - Date.now())))
        signal.addEventListener('abort', finish, { once: true })
        timer.unref()
      })
      delay = Math.min(delay * 2, 500)
    }
    return
  }

  private async readProcessIdentity(sandbox: Sandbox, pid: number, signal: AbortSignal): Promise<string | undefined> {
    if (!Number.isSafeInteger(pid) || pid < 1) return
    const command = 'cat /proc/' + pid + '/stat'
    const result = await sandbox.commands.run(command, { signal, requestTimeoutMs: 5000, timeoutMs: 5000 }).catch(() => undefined)
    if (!result || result.exitCode !== 0) return
    const close = result.stdout.lastIndexOf(')')
    if (close < 0) return
    const startTicks = result.stdout.slice(close + 1).trim().split(/\s+/u)[19]
    return /^\d+$/u.test(startTicks ?? '') ? startTicks : undefined
  }

  private ownerPath(owner: string): string { return ROOT + '/' + owner }
  private recordPath(owner: string, id: string): string { return this.ownerPath(owner) + '/' + id + '.json' }
  private isCurrent(context: BackgroundContext): boolean { return !this.closed && context.isCurrent() }

  private assertCurrent(context: BackgroundContext, signal: AbortSignal): void {
    signal.throwIfAborted()
    if (this.closed || !context.isCurrent()) throw new Error('Background task manager is unavailable for this sandbox selection')
  }

  private notify(sessionId: string): void {
    for (const listener of this.listeners.get(sessionId) ?? []) listener()
    this.onChange(sessionId)
  }
}

function commandHash(command: string): string {
  return createHash('sha256').update(command).digest('hex')
}
