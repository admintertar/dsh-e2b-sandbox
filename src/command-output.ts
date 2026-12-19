/** Wire values for a separate, session-authorized subscription. */
export interface CommandChunk {
  sequence: number
  stream: 'stdout' | 'stderr'
  text: string
  at: number
}

export interface CommandView {
  id: string
  callId: string
  commandPreview?: string
  status: 'starting' | 'running' | 'stopping' | 'stopped' | 'done' | 'failed' | 'disconnected' | 'canceled'
  startedAt: number
  endedAt?: number
  exitCode?: number
  truncated: boolean
  chunks: readonly CommandChunk[]
  stderrTail?: string
}

export interface CommandSnapshot {
  sessionId: string
  sandboxId: string
  selectionId: string
  commands: CommandView[]
}
