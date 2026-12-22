import type { CommandChunk, CommandSnapshot, CommandStatus, CommandTarget } from './types.js'

export const MAX_COMMAND_HISTORY_CHARS = 24_000
export const MAX_COMMAND_STDOUT_CHARS = 16_000
export const MAX_COMMAND_STDERR_CHARS = MAX_COMMAND_HISTORY_CHARS - MAX_COMMAND_STDOUT_CHARS
export const MAX_COMMAND_SESSIONS = 16
export const MAX_COMMAND_ENTRIES = 128
export const MAX_COMMAND_CHUNKS = 256
export const MAX_COMMAND_WATCHERS_PER_ENTRY = 4
const COMPLETED_TTL_MS = 4 * 60_000

interface RetainedChunk {
  sequence: number
  lastSequence: number
  stream: CommandChunk['stream']
  text: string
}

interface Entry extends CommandTarget {
  status: CommandStatus
  startedAt: number
  endedAt?: number
  exitCode?: number
  firstSequence: number
  nextSequence: number
  lastOutputSequence?: number
  chunks: RetainedChunk[]
  listeners: Set<() => void>
  retainedStdoutChars: number
  retainedStderrChars: number
  historyTruncated: boolean
  cleanup?: NodeJS.Timeout
}

/** Keeps a recent, ordered output window. Slow or disconnected readers never buffer frames. */
export class CommandOutputStore {
  private readonly entries = new Map<string, Entry>()
  private changeListener: (sessionId: string) => void = () => {}

  onChange(listener: (sessionId: string) => void): void {
    this.changeListener = listener
  }

  begin(target: CommandTarget): CommandSnapshot {
    while ((this.count(target.sessionId) >= MAX_COMMAND_SESSIONS || this.entries.size >= MAX_COMMAND_ENTRIES)
      && this.removeOldestCompleted(this.count(target.sessionId) >= MAX_COMMAND_SESSIONS ? target.sessionId : undefined)) {
      // Drop the oldest completed record to make bounded room for a new command.
    }
    if (this.count(target.sessionId) >= MAX_COMMAND_SESSIONS || this.entries.size >= MAX_COMMAND_ENTRIES) {
      throw new Error('Too many commands are still running in this session')
    }
    const entry: Entry = {
      ...target, status: 'running', startedAt: Date.now(), firstSequence: 0, nextSequence: 0,
      chunks: [], listeners: new Set(), retainedStdoutChars: 0, retainedStderrChars: 0, historyTruncated: false,
    }
    this.entries.set(this.key(target), entry)
    this.notify(target.sessionId)
    return this.snapshotEntry(entry)
  }

  append(target: CommandTarget, stream: CommandChunk['stream'], text: string): void {
    const entry = this.entries.get(this.key(target))
    if (!entry || (entry.status !== 'running' && entry.status !== 'stopping')) return
    const value = stream === 'stdout' ? text.slice(-MAX_COMMAND_STDOUT_CHARS) : text.slice(-MAX_COMMAND_STDERR_CHARS)
    if (value.length < text.length) entry.historyTruncated = true
    const sequence = entry.nextSequence++
    const last = entry.chunks.at(-1)
    if (last?.stream === stream && last.text.length < 4096 && entry.lastOutputSequence === sequence - 1) {
      const available = 4096 - last.text.length
      const appended = value.slice(0, available)
      last.text += appended
      last.lastSequence = sequence
      this.addChars(entry, stream, appended.length)
      if (appended.length < value.length) {
        entry.chunks.push({ sequence, lastSequence: sequence, stream, text: value.slice(appended.length) })
        this.addChars(entry, stream, value.length - appended.length)
      }
    } else {
      entry.chunks.push({ sequence, lastSequence: sequence, stream, text: value })
      this.addChars(entry, stream, value.length)
    }
    entry.lastOutputSequence = sequence
    this.trimStream(entry, stream)
    while (entry.chunks.length > MAX_COMMAND_CHUNKS) {
      const stdoutIndex = entry.chunks.findIndex(chunk => chunk.stream === 'stdout')
      this.dropChunk(entry, stdoutIndex < 0 ? 0 : stdoutIndex)
    }
    entry.firstSequence = entry.chunks[0]?.sequence ?? entry.nextSequence
    this.changed(entry)
  }

  status(target: CommandTarget, status: CommandStatus, exitCode?: number): void {
    const entry = this.entries.get(this.key(target))
    if (!entry) return
    entry.status = status
    if (exitCode !== undefined) entry.exitCode = exitCode
    if (status === 'done' || status === 'failed' || status === 'canceled') {
      entry.endedAt = Date.now()
      clearTimeout(entry.cleanup)
      entry.cleanup = setTimeout(() => this.delete(target), COMPLETED_TTL_MS).unref()
    }
    this.changed(entry)
  }

  snapshot(target: CommandTarget): CommandSnapshot | undefined {
    const entry = this.entries.get(this.key(target))
    return entry && this.snapshotEntry(entry)
  }

  list(sessionId: string, selectionId?: string): CommandSnapshot[] {
    return [...this.entries.values()]
      .filter(entry => entry.sessionId === sessionId && (!selectionId || entry.selectionId === selectionId))
      .sort((left, right) => right.startedAt - left.startedAt)
      .map(entry => this.snapshotEntry(entry))
  }

  summaries(sessionId: string, selectionId?: string) {
    return [...this.entries.values()]
      .filter(entry => entry.sessionId === sessionId && (!selectionId || entry.selectionId === selectionId))
      .sort((left, right) => right.startedAt - left.startedAt)
      .map(({ commandId, status, startedAt, endedAt, exitCode, historyTruncated }) => ({
        commandId, status, startedAt, endedAt, exitCode, historyTruncated,
      }))
  }

  summary(sessionId: string, selectionId: string, commandId: string) {
    const entry = this.entries.get(this.key({ sessionId, selectionId, commandId, sandboxId: '' }))
    if (!entry) return undefined
    const { status, historyTruncated } = entry
    return { status, historyTruncated }
  }

  async *watch(target: CommandTarget, signal: AbortSignal): AsyncGenerator<CommandSnapshot> {
    if (signal.aborted) return
    const entry = this.entries.get(this.key(target))
    if (!entry) return
    if (entry.listeners.size >= MAX_COMMAND_WATCHERS_PER_ENTRY) throw new Error('Too many command output subscribers')
    let dirty = true
    let wake: (() => void) | undefined
    let pending: ReturnType<typeof setTimeout> | undefined
    const notify = () => {
      dirty = true
      if (!pending) pending = setTimeout(() => { pending = undefined; wake?.() }, 40)
    }
    const abort = () => { clearTimeout(pending); pending = undefined; wake?.() }
    entry.listeners.add(notify)
    signal.addEventListener('abort', abort, { once: true })
    try {
      while (!signal.aborted && this.entries.get(this.key(target)) === entry) {
        if (!dirty) await new Promise<void>(resolve => { wake = resolve })
        wake = undefined
        if (signal.aborted) return
        dirty = false
        yield this.snapshotEntry(entry)
      }
    } finally {
      clearTimeout(pending)
      signal.removeEventListener('abort', abort)
      entry.listeners.delete(notify)
    }
  }

  clearSession(sessionId: string): void {
    for (const entry of this.entries.values()) {
      if (entry.sessionId === sessionId) this.remove(entry)
    }
  }

  clearOtherSelections(sessionId: string, selectionId: string): void {
    for (const entry of this.entries.values()) {
      if (entry.sessionId === sessionId && entry.selectionId !== selectionId) this.remove(entry)
    }
  }

  private removeCompleted(sessionId: string): void {
    const completed = [...this.entries.values()]
      .filter(entry => entry.sessionId === sessionId && entry.status !== 'running' && entry.status !== 'stopping')
      .sort((left, right) => (left.endedAt ?? 0) - (right.endedAt ?? 0))
    while (this.count(sessionId) >= MAX_COMMAND_SESSIONS && completed.length) this.remove(completed.shift()!)
  }

  private removeOldestCompleted(sessionId?: string): boolean {
    const oldest = [...this.entries.values()]
      .filter(entry => (!sessionId || entry.sessionId === sessionId)
        && entry.status !== 'running' && entry.status !== 'stopping')
      .sort((left, right) => (left.endedAt ?? 0) - (right.endedAt ?? 0))[0]
    if (!oldest) return false
    this.remove(oldest)
    return true
  }

  private count(sessionId: string): number {
    let count = 0
    for (const entry of this.entries.values()) if (entry.sessionId === sessionId) count++
    return count
  }

  private addChars(entry: Entry, stream: CommandChunk['stream'], count: number): void {
    if (stream === 'stdout') entry.retainedStdoutChars += count
    else entry.retainedStderrChars += count
  }

  private trimStream(entry: Entry, stream: CommandChunk['stream']): void {
    const limit = stream === 'stdout' ? MAX_COMMAND_STDOUT_CHARS : MAX_COMMAND_STDERR_CHARS
    const retained = () => stream === 'stdout' ? entry.retainedStdoutChars : entry.retainedStderrChars
    while (retained() > limit) {
      const index = entry.chunks.findIndex(chunk => chunk.stream === stream)
      const chunk = entry.chunks[index]
      if (!chunk) return
      const excess = retained() - limit
      if (chunk.text.length <= excess) {
        this.dropChunk(entry, index)
      } else {
        chunk.text = chunk.text.slice(excess)
        this.addChars(entry, stream, -excess)
        entry.historyTruncated = true
      }
    }
  }

  private dropChunk(entry: Entry, index: number): void {
    const removed = entry.chunks.splice(index, 1)[0]
    if (!removed) return
    this.addChars(entry, removed.stream, -removed.text.length)
    entry.historyTruncated = true
  }

  private delete(target: CommandTarget): void {
    const entry = this.entries.get(this.key(target))
    if (entry) this.remove(entry)
  }

  private remove(entry: Entry): void {
    clearTimeout(entry.cleanup)
    this.entries.delete(this.key(entry))
    for (const listener of [...entry.listeners]) listener()
    entry.listeners.clear()
    this.notify(entry.sessionId)
  }

  private changed(entry: Entry): void {
    for (const listener of [...entry.listeners]) listener()
    this.notify(entry.sessionId)
  }

  private notify(sessionId: string): void {
    this.changeListener(sessionId)
  }

  private snapshotEntry(entry: Entry): CommandSnapshot {
    return {
      sessionId: entry.sessionId, sandboxId: entry.sandboxId, selectionId: entry.selectionId,
      commandId: entry.commandId, status: entry.status, startedAt: entry.startedAt,
      ...(entry.endedAt !== undefined ? { endedAt: entry.endedAt } : {}),
      ...(entry.exitCode !== undefined ? { exitCode: entry.exitCode } : {}),
      firstSequence: entry.firstSequence, nextSequence: entry.nextSequence,
      chunks: entry.chunks.map(chunk => ({ ...chunk })), historyTruncated: entry.historyTruncated,
    }
  }

  private key(target: CommandTarget): string {
    return `${target.sessionId}\0${target.selectionId}\0${target.commandId}`
  }
}
