/** Verified runner windows use their own instance of the shared command output store. */
import { CommandOutputStore } from '../commands/output-store.js'
import { hasCommandOutputGap, type CommandSnapshot, type CommandTarget } from '../commands/types.js'
import { TERMINAL_TASK_STATES, type RunnerSnapshot, type TaskLogWindow, type TaskOutputFrame, type TaskRecord } from './types.js'

interface Cursor {
  target: CommandTarget
  stdout: number
  stderr: number
  historyGap: boolean
}

export class TaskOutput {
  private readonly store = new CommandOutputStore()
  private readonly cursors = new Map<string, Cursor>()

  has(record: TaskRecord, selectionId: string): boolean {
    return this.snapshot(record, selectionId) !== undefined
  }

  sync(record: TaskRecord, selectionId: string, snapshot: RunnerSnapshot, starting: boolean): void {
    const { sessionId, sandboxId, taskId } = record
    const target = { sessionId, sandboxId, selectionId, commandId: taskId }
    let cursor = this.cursors.get(taskId)
    if (!cursor || cursor.target.selectionId !== selectionId || !this.store.snapshot(target)) {
      this.store.begin(target)
      for (const [id, entry] of this.cursors) if (!this.store.snapshot(entry.target)) this.cursors.delete(id)
      cursor = { target, stdout: 0, stderr: 0, historyGap: !starting }
      this.cursors.set(taskId, cursor)
    }
    cursor.historyGap ||= record.historyGap
    this.append(cursor, 'stdout', snapshot.stdout)
    this.append(cursor, 'stderr', snapshot.stderr)
    const cached = this.store.snapshot(target)
    if (TERMINAL_TASK_STATES.has(record.status) && cached?.endedAt === undefined) {
      const status = record.status === 'completed' ? 'done' : record.status === 'stopped' ? 'canceled' : 'failed'
      this.store.status(target, status, record.exitCode)
    } else if (record.status === 'stopping' && cached?.status !== 'stopping') this.store.status(target, 'stopping')
  }

  snapshot(record: TaskRecord, selectionId: string): TaskOutputFrame | undefined {
    const cursor = this.cursors.get(record.taskId)
    if (!cursor || cursor.target.selectionId !== selectionId || cursor.target.sessionId !== record.sessionId
      || cursor.target.sandboxId !== record.sandboxId) return
    const frame = this.store.snapshot(cursor.target)
    if (frame) return this.frame(frame, cursor)
  }

  markGap(record: TaskRecord, selectionId: string): void {
    const cursor = this.cursors.get(record.taskId)
    if (cursor?.target.selectionId === selectionId) cursor.historyGap = true
  }

  async *watch(sessionId: string, selectionId: string, taskRef: string, signal: AbortSignal): AsyncGenerator<TaskOutputFrame> {
    const cursor = this.cursors.get(taskRef)
    if (!cursor || cursor.target.sessionId !== sessionId || cursor.target.selectionId !== selectionId) return
    for await (const snapshot of this.store.watch(cursor.target, signal)) {
      if (this.cursors.get(taskRef) !== cursor || signal.aborted) return
      const frame = this.frame(snapshot, cursor)
      yield frame
      if (frame.ended) return
    }
  }

  releaseSession(sessionId: string): void {
    this.store.clearSession(sessionId)
    for (const [id, entry] of this.cursors) if (entry.target.sessionId === sessionId) this.cursors.delete(id)
  }

  dispose(): void {
    for (const { target } of [...this.cursors.values()]) this.releaseSession(target.sessionId)
  }

  private append(cursor: Cursor, stream: 'stdout' | 'stderr', window: TaskLogWindow): void {
    if (window.total <= cursor[stream]) return
    if (window.offset > cursor[stream]) cursor.historyGap = true
    const skip = Math.max(0, cursor[stream] - window.offset)
    const increment = Buffer.from(window.text).subarray(skip).toString('utf8')
    if (increment) this.store.append(cursor.target, stream, increment)
    cursor[stream] = window.total
  }

  private frame(snapshot: CommandSnapshot, cursor: Cursor): TaskOutputFrame {
    return {
      taskRef: snapshot.commandId, nextSequence: snapshot.nextSequence,
      historyGap: cursor.historyGap || snapshot.historyTruncated || hasCommandOutputGap(snapshot),
      stdout: snapshot.chunks.filter(chunk => chunk.stream === 'stdout').map(chunk => chunk.text).join(''),
      stderr: snapshot.chunks.filter(chunk => chunk.stream === 'stderr').map(chunk => chunk.text).join(''),
      ended: snapshot.endedAt !== undefined,
    }
  }
}
