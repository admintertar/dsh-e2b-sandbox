/** Host-only output retention and command control for one sandbox selection. */
import { randomUUID } from 'node:crypto'
import { CommandExitError, type CommandHandle, type Sandbox } from 'e2b'
import type { CommandChunk, CommandView } from './command-output.js'
import type { PanelResult } from './panel-wire.js'

const RESULT_LIMIT = 100_000
const LOG_LIMIT = 32_768
const CHUNK_LIMIT = 256
const HISTORY_LIMIT = 3

// Copy slices so a short prefix or tail cannot keep a multi-megabyte source string alive.
function copy(text: string): string {
  return Buffer.from(text).toString()
}

function tail(text: string, limit: number): string {
  if (text.length <= limit) return text
  const start = text.length - limit
  const code = text.charCodeAt(start)
  return copy(text.slice(code >= 0xdc00 && code <= 0xdfff ? start + 1 : start))
}

/** 2.51 appends decoded text before invoking each callback. Drop its duplicate
 * storage on this handle only. Our callbacks own the tool prefix and panel tail. */
function discardSdkBuffers(handle: CommandHandle) {
  for (const field of ['_stdout', '_stderr']) {
    if (!Object.hasOwn(handle, field)) continue
    Object.defineProperty(handle, field, { get: () => '', set: () => {}, configurable: true })
  }
}

export class CommandTask {
  readonly view: CommandView
  private handle?: CommandHandle
  private chars = 0
  private sequence = 0
  private finishStop?: () => void

  constructor(callId: string, preview: string | undefined, private readonly notify: () => void) {
    this.view = {
      id: randomUUID(), callId, commandPreview: preview, status: 'starting', startedAt: Date.now(),
      truncated: false, chunks: [],
    }
  }

  private append(stream: CommandChunk['stream'], text: string) {
    if (!text) return
    const chunk = { sequence: ++this.sequence, stream, at: Date.now(), text: tail(text, LOG_LIMIT) }
    const chunks = [...this.view.chunks, chunk]
    this.chars += chunk.text.length
    if (text.length > LOG_LIMIT) this.view.truncated = true
    while (chunks.length > CHUNK_LIMIT || this.chars > LOG_LIMIT) {
      this.chars -= chunks.shift()!.text.length
      this.view.truncated = true
    }
    this.view.chunks = chunks
    this.notify()
  }

  /** The end event may precede the response to the kill request. */
  private complete(exitCode: number) {
    this.view.exitCode = exitCode
    if (this.view.status !== 'stopping') this.view.status = exitCode === 0 ? 'done' : 'failed'
  }

  async run(sandbox: Sandbox, command: string, cwd: string | undefined, signal: AbortSignal) {
    // Preserve the tool's stdout-first budget, independently of the viewer's rolling log.
    const prefix = { stdout: '', stderr: '' }
    let truncated = false
    let errorTail = ''
    const receive = (stream: CommandChunk['stream'], text: string) => {
      const remaining = RESULT_LIMIT - prefix[stream].length
      if (text.length > remaining) truncated = true
      if (remaining > 0) prefix[stream] += text.length > remaining ? copy(text.slice(0, remaining)) : text
      if (stream === 'stderr') errorTail = tail(errorTail + text, 4096)
      this.append(stream, text)
    }
    try {
      const handle = await sandbox.commands.run(command, {
        cwd, signal, background: true, timeoutMs: 115_000,
        onStdout: text => receive('stdout', text), onStderr: text => receive('stderr', text),
      })
      discardSdkBuffers(handle)
      this.handle = handle
      this.view.status = 'running'
      this.notify()
      const result = await handle.wait().catch(error => {
        if (error instanceof CommandExitError) return error
        throw error
      })
      this.complete(result.exitCode)
      const stdout = prefix.stdout
      const stderr = prefix.stderr.slice(0, RESULT_LIMIT - stdout.length)
      return { exitCode: result.exitCode, stdout, stderr, truncated: truncated || stderr.length < prefix.stderr.length }
    } catch (error) {
      this.view.status = signal.aborted ? 'canceled' : this.handle ? 'disconnected' : 'failed'
      throw error
    } finally {
      this.handle = undefined
      this.view.endedAt = Date.now()
      if (this.view.truncated && errorTail && this.view.status !== 'done') this.view.stderrTail = errorTail
      this.finishStop?.()
      this.notify()
    }
  }

  async stop(sandbox: Sandbox, signal: AbortSignal): Promise<PanelResult> {
    if (this.view.status === 'stopping') return 'busy'
    if (!this.handle || this.handle.exitCode !== undefined || signal.aborted) return 'stale'
    this.view.status = 'stopping'
    this.notify()
    try {
      const sent = await sandbox.commands.kill(this.handle.pid, { signal, requestTimeoutMs: 10_000 })
      if (!sent) return 'failed'
      // Wait for the remote end event even if the signal RPC completed first.
      if (this.view.endedAt === undefined) {
        await new Promise<void>(resolve => {
          this.finishStop = resolve
          signal.addEventListener('abort', this.finishStop, { once: true })
          if (signal.aborted) resolve()
        })
      }
      if (this.view.exitCode === undefined) return 'failed'
      this.view.status = 'stopped'
      return 'ok'
    } catch {
      return 'failed'
    } finally {
      if (this.finishStop) signal.removeEventListener('abort', this.finishStop)
      this.finishStop = undefined
      if (this.view.status === 'stopping') {
        const code = this.view.exitCode
        this.view.status = code === undefined ? 'running' : code === 0 ? 'done' : 'failed'
      }
      this.notify()
    }
  }
}

/** Active calls remain independently addressable, even when DSH reuses a call ID. */
export class CommandStore {
  private readonly tasks = new Map<string, CommandTask>()
  private readonly listeners = new Set<() => void>()
  private readonly history: string[] = []
  closed = false

  snapshot(): CommandView[] {
    return Array.from(this.tasks.values(), task => ({ ...task.view }))
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private notify = () => {
    for (const listener of this.listeners) listener()
  }

  async run(sandbox: Sandbox, callId: string, command: string, cwd: string | undefined, signal: AbortSignal, preview?: string) {
    signal.throwIfAborted()
    if (this.closed) throw new Error('Sandbox selection changed')
    const task = new CommandTask(callId, preview, this.notify)
    this.tasks.set(task.view.id, task)
    this.notify()
    try {
      return await task.run(sandbox, command, cwd, signal)
    } finally {
      if (!this.closed) {
        this.history.push(task.view.id)
        if (this.history.length > HISTORY_LIMIT) this.tasks.delete(this.history.shift()!)
        this.notify()
      }
    }
  }

  async stop(id: string, sandbox: Sandbox, signal: AbortSignal): Promise<PanelResult> {
    return this.tasks.get(id)?.stop(sandbox, signal) ?? 'stale'
  }

  close() {
    this.closed = true
    this.tasks.clear()
    this.notify()
    this.listeners.clear()
  }
}
