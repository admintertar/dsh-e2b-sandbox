import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import type { ProcessIdentity, RunnerSnapshot, TaskRecord, TaskSnapshot } from './types.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const DIGEST = /^[0-9a-f]{64}$/u
const NONCE = /^[A-Za-z0-9_-]{43}$/u
const RECORD_FIELDS = new Set([
  'version', 'owner', 'sessionId', 'taskId', 'nonce', 'connection', 'sandboxId', 'command',
  'commandDigest', 'requestedCwd', 'stdinEnabled', 'taskTimeoutMs', 'kind', 'cwd', 'identity',
  'launchPid', 'sdkCommandDigest', 'startedAt', 'endedAt', 'status', 'exitCode', 'historyGap',
])
const TASK_STATES = new Set<TaskRecord['status']>([
  'starting', 'running', 'stopping', 'completed', 'failed', 'timed_out', 'stopped',
  'disconnected', 'invalid', 'expired',
])
const RUNNER_STATES = new Set<RunnerSnapshot['status']>([
  'running', 'stopping', 'completed', 'failed', 'timed_out', 'stopped',
])
const IDENTITY_FIELDS = new Set(['pid', 'bootId', 'startTicks', 'uid', 'executable', 'cmdlineDigest'])
const RUNNER_FIELDS = new Set([
  'sdkCommandDigest', 'owner', 'sessionId', 'taskId', 'nonce', 'connection', 'sandboxId', 'commandDigest',
  'cwd', 'kind', 'stdinEnabled', 'taskTimeoutMs', 'identity', 'startedAt', 'endedAt', 'status', 'exitCode',
  'stdout', 'stderr', 'ports', 'portsVerified',
])
const LOG_FIELDS = new Set(['offset', 'total', 'text'])
const PORT_FIELDS = new Set(['port', 'state'])

export class TaskIdentityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TaskIdentityError'
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function onlyFields(value: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(value).every(key => allowed.has(key))
}

function boundedText(value: unknown, label: string, max: number): asserts value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new TaskIdentityError(`Invalid task ${label}`)
  }
}

function commandText(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 8192 || value.includes('\0')) {
    throw new TaskIdentityError('Invalid task command')
  }
}

function absoluteCwd(value: unknown, label: string): asserts value is string {
  boundedText(value, label, 4096)
  if (!posix.isAbsolute(value) || posix.normalize(value) !== value) throw new TaskIdentityError(`Invalid task ${label}`)
}

function uuid(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new TaskIdentityError(`Invalid task ${label}`)
}

function digest(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !DIGEST.test(value)) throw new TaskIdentityError(`Invalid task ${label}`)
}

function nonce(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !NONCE.test(value) || Buffer.from(value, 'base64url').toString('base64url') !== value) {
    throw new TaskIdentityError('Invalid task nonce')
  }
}

function timestamp(value: unknown, label: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new TaskIdentityError(`Invalid task ${label}`)
}

export function validatePid(pid: unknown): asserts pid is number {
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0 || pid > 2_147_483_647) {
    throw new TaskIdentityError('Invalid process identity')
  }
}

function processIdentity(value: unknown): asserts value is ProcessIdentity {
  if (!object(value) || !onlyFields(value, IDENTITY_FIELDS)) throw new TaskIdentityError('Invalid process identity')
  validatePid(value.pid)
  uuid(value.bootId, 'boot identifier')
  if (typeof value.startTicks !== 'string' || !/^[1-9][0-9]{0,19}$/u.test(value.startTicks)) {
    throw new TaskIdentityError('Invalid process start time')
  }
  if (!Number.isSafeInteger(value.uid) || (value.uid as number) < 0 || (value.uid as number) > 4_294_967_295) {
    throw new TaskIdentityError('Invalid process identity')
  }
  absoluteCwd(value.executable, 'executable')
  digest(value.cmdlineDigest, 'process command digest')
}

/** Validate persisted host-private state and discard object prototypes at the boundary. */
export function validateRecord(value: unknown): TaskRecord {
  if (!object(value) || !onlyFields(value, RECORD_FIELDS)) throw new TaskIdentityError('Invalid task record fields')
  if (value.version !== 1 || value.kind !== 'command') throw new TaskIdentityError('Unsupported task record version or kind')
  uuid(value.owner, 'owner')
  boundedText(value.sessionId, 'session ID', 256)
  uuid(value.taskId, 'task ID')
  nonce(value.nonce)
  digest(value.connection, 'connection digest')
  boundedText(value.sandboxId, 'sandbox ID', 256)
  commandText(value.command)
  digest(value.commandDigest, 'command digest')
  if (createHash('sha256').update(value.command).digest('hex') !== value.commandDigest) {
    throw new TaskIdentityError('Task command digest does not match its command')
  }
  if (value.requestedCwd !== undefined) absoluteCwd(value.requestedCwd, 'requested cwd')
  if (typeof value.stdinEnabled !== 'boolean') throw new TaskIdentityError('Invalid stdin setting')
  timestamp(value.taskTimeoutMs, 'timeout')
  if (value.cwd !== undefined) absoluteCwd(value.cwd, 'cwd')
  if (value.identity !== undefined) processIdentity(value.identity)
  if (value.sdkCommandDigest !== undefined) digest(value.sdkCommandDigest, 'SDK command digest')
  if (value.launchPid !== undefined) {
    validatePid(value.launchPid)
    if (!value.sdkCommandDigest || (value.identity && value.identity.pid !== value.launchPid)) {
      throw new TaskIdentityError('Inconsistent SDK launch identity')
    }
  }
  timestamp(value.startedAt, 'start time')
  if (value.endedAt !== undefined) {
    timestamp(value.endedAt, 'end time')
    if ((value.endedAt as number) < (value.startedAt as number)) throw new TaskIdentityError('Task end precedes task start')
  }
  if (typeof value.status !== 'string' || !TASK_STATES.has(value.status as TaskRecord['status'])) {
    throw new TaskIdentityError('Invalid task status')
  }
  if (value.exitCode !== undefined && !Number.isSafeInteger(value.exitCode)) throw new TaskIdentityError('Invalid task exit code')
  if (typeof value.historyGap !== 'boolean') throw new TaskIdentityError('Invalid task history marker')
  if (value.identity === undefined && value.cwd !== undefined) throw new TaskIdentityError('Incomplete registered process identity')
  if (value.identity !== undefined && value.cwd === undefined) throw new TaskIdentityError('Incomplete registered process identity')
  if (['completed', 'failed', 'timed_out', 'stopped'].includes(value.status as string) && value.endedAt === undefined) {
    throw new TaskIdentityError('Terminal task has no end time')
  }
  return {
    version: 1, owner: value.owner, sessionId: value.sessionId, taskId: value.taskId, nonce: value.nonce,
    connection: value.connection, sandboxId: value.sandboxId, command: value.command, commandDigest: value.commandDigest,
    ...(value.requestedCwd === undefined ? {} : { requestedCwd: value.requestedCwd }),
    stdinEnabled: value.stdinEnabled, taskTimeoutMs: value.taskTimeoutMs, kind: 'command',
    ...(value.cwd === undefined ? {} : { cwd: value.cwd }),
    ...(value.launchPid === undefined ? {} : { launchPid: value.launchPid }),
    ...(value.identity === undefined ? {} : { identity: { ...value.identity } }),
    ...(value.sdkCommandDigest === undefined ? {} : { sdkCommandDigest: value.sdkCommandDigest }),
    startedAt: value.startedAt, ...(value.endedAt === undefined ? {} : { endedAt: value.endedAt }),
    status: value.status as TaskRecord['status'], ...(value.exitCode === undefined ? {} : { exitCode: value.exitCode as number }),
    historyGap: value.historyGap,
  }
}

function validateRunner(value: unknown): asserts value is RunnerSnapshot {
  if (!object(value)) throw new TaskIdentityError('Invalid runner snapshot')
  if (!onlyFields(value, RUNNER_FIELDS)) throw new TaskIdentityError('Invalid runner snapshot fields')
  uuid(value.owner, 'runner owner')
  boundedText(value.sessionId, 'runner session ID', 256)
  uuid(value.taskId, 'runner task ID')
  nonce(value.nonce)
  digest(value.connection, 'runner connection digest')
  boundedText(value.sandboxId, 'runner sandbox ID', 256)
  digest(value.commandDigest, 'runner command digest')
  absoluteCwd(value.cwd, 'runner cwd')
  if (value.kind !== 'command' || typeof value.stdinEnabled !== 'boolean') {
    throw new TaskIdentityError('Invalid runner task kind or stdin setting')
  }
  if (!Number.isSafeInteger(value.taskTimeoutMs) || (value.taskTimeoutMs as number) < 0) {
    throw new TaskIdentityError('Invalid runner task timeout')
  }
  processIdentity(value.identity)
  timestamp(value.startedAt, 'runner start time')
  if (value.endedAt !== undefined) {
    timestamp(value.endedAt, 'runner end time')
    if ((value.endedAt as number) < (value.startedAt as number)) throw new TaskIdentityError('Runner end precedes runner start')
  }
  if (typeof value.status !== 'string' || !RUNNER_STATES.has(value.status as RunnerSnapshot['status'])) {
    throw new TaskIdentityError('Invalid runner status')
  }
  if (value.status !== 'running' && value.status !== 'stopping'
    && (value.endedAt === undefined || value.exitCode === undefined)) {
    throw new TaskIdentityError('Runner terminal result is incomplete')
  }
  if (value.exitCode !== undefined && !Number.isSafeInteger(value.exitCode)) throw new TaskIdentityError('Invalid runner exit code')
  if (value.sdkCommandDigest !== undefined) digest(value.sdkCommandDigest, 'SDK command digest')
  if (value.ports !== undefined && (!Array.isArray(value.ports) || value.ports.length > 256 || value.ports.some(port =>
    !object(port) || !onlyFields(port, PORT_FIELDS) || !Number.isSafeInteger(port.port) || (port.port as number) < 1 || (port.port as number) > 65535
      || !['closed', 'listening', 'unverified'].includes(port.state as string)))) {
    throw new TaskIdentityError('Invalid runner ports')
  }
  if (value.portsVerified !== undefined && typeof value.portsVerified !== 'boolean') {
    throw new TaskIdentityError('Invalid port verification state')
  }
  if (value.portsVerified === true && value.ports === undefined) throw new TaskIdentityError('Verified ports are missing')
  const log = (candidate: unknown, limit: number) => {
    if (!object(candidate) || !onlyFields(candidate, LOG_FIELDS) || !Number.isSafeInteger(candidate.offset) || (candidate.offset as number) < 0
      || !Number.isSafeInteger(candidate.total) || (candidate.total as number) < (candidate.offset as number)
      || typeof candidate.text !== 'string' || Buffer.byteLength(candidate.text, 'utf8') > limit
      || (candidate.offset as number) + Buffer.byteLength(candidate.text, 'utf8') !== (candidate.total as number)) {
      throw new TaskIdentityError('Invalid runner output window')
    }
  }
  log(value.stdout, 16 * 1024)
  log(value.stderr, 8 * 1024)
}

/** Reject snapshots that do not prove the recorded command and OS process are the same task. */
export function verifySnapshot(recordValue: TaskRecord, snapshotValue: RunnerSnapshot): void {
  const record = validateRecord(recordValue)
  validateRunner(snapshotValue)
  const snapshot = snapshotValue
  if (record.owner !== snapshot.owner || record.sessionId !== snapshot.sessionId || record.taskId !== snapshot.taskId
    || record.nonce !== snapshot.nonce || record.connection !== snapshot.connection || record.sandboxId !== snapshot.sandboxId
    || record.commandDigest !== snapshot.commandDigest || record.kind !== snapshot.kind
    || record.stdinEnabled !== snapshot.stdinEnabled || record.taskTimeoutMs !== snapshot.taskTimeoutMs) {
    throw new TaskIdentityError('Runner task binding does not match the host record')
  }
  if (record.requestedCwd !== undefined && posix.resolve(record.requestedCwd) !== posix.resolve(snapshot.cwd)) {
    throw new TaskIdentityError('Runner cwd does not match the requested cwd')
  }
  if (record.launchPid !== undefined && record.launchPid !== snapshot.identity.pid) {
    throw new TaskIdentityError('Runner PID does not match its SDK launch')
  }
  if (record.sdkCommandDigest !== undefined && record.sdkCommandDigest !== snapshot.sdkCommandDigest
    && (snapshot.sdkCommandDigest !== undefined || snapshot.status === 'running' || snapshot.status === 'stopping')) {
    throw new TaskIdentityError('Runner SDK command identity does not match the host record')
  }
  if (record.identity === undefined) return
  if (record.cwd !== snapshot.cwd || record.startedAt !== snapshot.startedAt
    || record.identity.pid !== snapshot.identity.pid || record.identity.bootId !== snapshot.identity.bootId
    || record.identity.startTicks !== snapshot.identity.startTicks || record.identity.uid !== snapshot.identity.uid
    || record.identity.executable !== snapshot.identity.executable
    || record.identity.cmdlineDigest !== snapshot.identity.cmdlineDigest) {
    throw new TaskIdentityError('Runner process identity does not match the host record')
  }
}

/** Keep host credentials and process fingerprints out of the session-facing snapshot. */
export function projectTask(recordValue: TaskRecord, sandboxEndAt: string, message?: TaskSnapshot['message']): TaskSnapshot {
  const record = validateRecord(recordValue)
  const end = record.endedAt ?? Date.now()
  return {
    taskRef: record.taskId, sandboxId: record.sandboxId, ...(record.identity ? { pid: record.identity.pid } : {}),
    kind: record.kind, command: record.command, ...(record.cwd ? { cwd: record.cwd } : {}), status: record.status,
    startedAt: record.startedAt, ...(record.endedAt === undefined ? {} : { endedAt: record.endedAt }),
    elapsedMs: Math.max(0, end - record.startedAt), ...(record.exitCode === undefined ? {} : { exitCode: record.exitCode }),
    stdinEnabled: record.stdinEnabled, taskTimeoutMs: record.taskTimeoutMs, sandboxEndAt,
    historyGap: record.historyGap, ...(message ? { message } : {}),
  }
}
