export interface CommandChunk {
  /** First output callback represented by this retained chunk. */
  readonly sequence: number
  /** Last output callback represented by this retained chunk. */
  readonly lastSequence: number
  readonly stream: 'stdout' | 'stderr'
  readonly text: string
}

export type CommandStatus = 'running' | 'stopping' | 'done' | 'failed' | 'canceled'

/** Session-authorized view of one bounded command history. */
export interface CommandSnapshot {
  readonly sessionId: string
  readonly sandboxId: string
  readonly selectionId: string
  readonly commandId: string
  readonly status: CommandStatus
  readonly startedAt: number
  readonly endedAt?: number
  readonly exitCode?: number
  readonly firstSequence: number
  readonly nextSequence: number
  readonly chunks: readonly CommandChunk[]
  readonly historyTruncated: boolean
}

/** Detect output callbacks missing from the retained sequence ranges. */
export function hasCommandOutputGap(frame: Pick<CommandSnapshot, 'firstSequence' | 'nextSequence' | 'chunks'>): boolean {
  if (frame.firstSequence > 0) return true
  let expected = frame.firstSequence
  for (const chunk of frame.chunks) {
    if (chunk.sequence > expected) return true
    expected = Math.max(expected, chunk.lastSequence + 1)
  }
  return expected < frame.nextSequence
}

export interface CommandTarget {
  readonly sessionId: string
  readonly sandboxId: string
  readonly selectionId: string
  readonly commandId: string
}
