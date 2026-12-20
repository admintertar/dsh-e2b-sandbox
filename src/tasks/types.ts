/** Host-only task bindings are kept apart from the authorized public projection. */
export type TaskStatus = 'starting' | 'running' | 'stopping' | 'completed' | 'failed'
  | 'timed_out' | 'stopped' | 'disconnected' | 'invalid' | 'expired'

export interface ProcessIdentity {
  pid: number
  bootId: string
  startTicks: string
  uid: number
  executable: string
  cmdlineDigest: string
}

export interface TaskSpec {
  version: 1
  owner: string
  sessionId: string
  taskId: string
  nonce: string
  connection: string
  sandboxId: string
  command: string
  commandDigest: string
  requestedCwd?: string
  stdinEnabled: boolean
  taskTimeoutMs: number
  kind: 'command'
}

export interface TaskRecord extends TaskSpec {
  /** PID acknowledged by the SDK, even if the runner's first frame is delayed. */
  launchPid?: number
  cwd?: string
  identity?: ProcessIdentity
  sdkCommandDigest?: string
  startedAt: number
  endedAt?: number
  status: TaskStatus
  exitCode?: number
  historyGap: boolean
}

export interface TaskPort {
  port: number
  state: 'closed' | 'listening' | 'unverified'
}

/** Byte positions describe the bounded retained UTF-8 output window. */
export interface TaskLogWindow {
  offset: number
  total: number
  text: string
}

export interface RunnerSnapshot {
  sdkCommandDigest?: string
  owner: string
  sessionId: string
  taskId: string
  nonce: string
  connection: string
  sandboxId: string
  commandDigest: string
  cwd: string
  kind: 'command'
  stdinEnabled: boolean
  taskTimeoutMs: number
  identity: ProcessIdentity
  startedAt: number
  endedAt?: number
  status: 'running' | 'stopping' | 'completed' | 'failed' | 'timed_out' | 'stopped'
  exitCode?: number
  stdout: TaskLogWindow
  stderr: TaskLogWindow
  ports?: TaskPort[]
  portsVerified?: boolean
}

export interface TaskSnapshot {
  taskRef: string
  sandboxId: string
  pid?: number
  kind: 'command'
  command: string
  cwd?: string
  status: TaskStatus
  startedAt: number
  endedAt?: number
  elapsedMs: number
  exitCode?: number
  stdinEnabled: boolean
  taskTimeoutMs: number
  sandboxEndAt: string
  historyGap: boolean
  message?: 'identity_unconfirmed' | 'connection_lost' | 'sandbox_expired' | 'result_unavailable'
}

export type TaskAction = 'connect' | 'wait' | 'sendStdin' | 'kill'
export interface TaskCleanup {
  ports: TaskPort[]
  portsVerified: boolean
  others: { taskRef: string; status: TaskStatus }[]
}

export interface TaskResult {
  task: TaskSnapshot
  output?: TaskOutputFrame
  waitTimedOut?: boolean
  cleanup?: TaskCleanup
}

export interface TaskOutputFrame {
  taskRef: string
  nextSequence: number
  historyGap: boolean
  stdout: string
  stderr: string
  ended: boolean
}

export interface TaskListResult {
  tasks: TaskSnapshot[]
  issues: { reason: string; taskId?: string }[]
}

export const TERMINAL_TASK_STATES = new Set<TaskStatus>([
  'completed', 'failed', 'timed_out', 'stopped', 'invalid', 'expired',
])
