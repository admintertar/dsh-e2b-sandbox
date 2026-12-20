/** Host adapter for a remotely supervised ordinary process. */
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { CommandExitError, type ProcessInfo, type Sandbox } from 'e2b'
import { TaskIdentityError, validatePid, validateRecord, verifySnapshot } from './identity.js'
import { probeScript } from './probe-script.js'
import { runnerScript } from './runner-script.js'
import type { RunnerSnapshot, TaskRecord, TaskSpec } from './types.js'

export { TaskIdentityError } from './identity.js'
const MARKERS = { owner: 'DSH_E2B_TASK_OWNER', sessionId: 'DSH_E2B_TASK_SESSION', taskId: 'DSH_E2B_TASK_ID',
  nonce: 'DSH_E2B_TASK_NONCE', connection: 'DSH_E2B_TASK_CONNECTION', sandboxId: 'DSH_E2B_TASK_SANDBOX',
  commandDigest: 'DSH_E2B_TASK_COMMAND' } as const
const MAX_FRAME = 196608
const START_RECEIPT_MS = 1000

interface TaskLaunch {
  launchPid: number
  sdkCommandDigest: string
  snapshot?: RunnerSnapshot
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function taskSpec(value: TaskSpec): TaskSpec {
  return { version: value.version, owner: value.owner, sessionId: value.sessionId, taskId: value.taskId,
    nonce: value.nonce, connection: value.connection, sandboxId: value.sandboxId,
    command: value.command, commandDigest: value.commandDigest,
    ...(value.requestedCwd === undefined ? {} : { requestedCwd: value.requestedCwd }),
    stdinEnabled: value.stdinEnabled, taskTimeoutMs: value.taskTimeoutMs, kind: value.kind }
}

function markers(spec: TaskSpec): Record<string, string> {
  return Object.fromEntries(Object.entries(MARKERS).map(([field, marker]) => [marker, String(spec[field as keyof typeof MARKERS])]))
}

function pythonCommand(script: string, value: unknown): string {
  const encoded = Buffer.from(JSON.stringify(value)).toString('base64url')
  return 'exec python3 -c "import base64;exec(base64.b64decode(\'' + Buffer.from(script).toString('base64') + '\'))" \'' + encoded + '\''
}

function sdkDigest(command: string): string {
  return sha256(JSON.stringify(['/bin/bash', ['-l', '-c', command]]))
}

function processSdkDigest(process: ProcessInfo): string {
  if (typeof process.cmd !== 'string' || !Array.isArray(process.args) || process.args.some(arg => typeof arg !== 'string')) {
    throw new TaskIdentityError('SDK returned an invalid process command identity')
  }
  return sha256(JSON.stringify([process.cmd, process.args]))
}

function verifySdkProcess(process: ProcessInfo, spec: TaskSpec, digest: string): void {
  for (const [field, marker] of Object.entries(MARKERS)) {
    if (process.envs?.[marker] !== spec[field as keyof typeof MARKERS]) {
      throw new TaskIdentityError('SDK task environment identity mismatch')
    }
  }
  if (!Number.isSafeInteger(process.pid) || process.pid <= 0 || processSdkDigest(process) !== digest) {
    throw new TaskIdentityError('SDK command or PID identity mismatch')
  }
  if (spec.requestedCwd !== undefined && process.cwd !== spec.requestedCwd) {
    throw new TaskIdentityError('SDK process cwd does not match the task request')
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function fields(value: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  return required.every(key => Object.hasOwn(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key))
}

function boundedLog(value: unknown, cap: number): boolean {
  if (!object(value) || !fields(value, ['offset', 'total', 'text']) || typeof value.text !== 'string') return false
  const bytes = Buffer.byteLength(value.text)
  return Number.isSafeInteger(value.offset) && Number.isSafeInteger(value.total)
    && (value.offset as number) >= 0 && (value.total as number) >= (value.offset as number)
    && bytes <= cap && bytes === (value.total as number) - (value.offset as number)
}

function parseSnapshot(value: unknown): RunnerSnapshot {
  if (!object(value) || !fields(value, ['owner', 'sessionId', 'taskId', 'nonce', 'connection', 'sandboxId',
    'commandDigest', 'cwd', 'kind', 'stdinEnabled', 'taskTimeoutMs', 'identity', 'startedAt', 'status', 'stdout', 'stderr'],
  ['endedAt', 'exitCode', 'ports', 'portsVerified'])) throw new TaskIdentityError('Runner snapshot has an invalid schema')
  if (!boundedLog(value.stdout, 16384) || !boundedLog(value.stderr, 8192)) {
    throw new TaskIdentityError('Runner output window exceeds its retention limit or has invalid offsets')
  }
  const terminal = ['completed', 'failed', 'timed_out', 'stopped'].includes(String(value.status))
  if (terminal && (value.endedAt === undefined || value.exitCode === undefined)) {
    throw new TaskIdentityError('Terminal runner snapshot has no confirmed exit result')
  }
  if (value.ports !== undefined && (!Array.isArray(value.ports) || value.ports.length > 65535
    || value.ports.some(port => !object(port) || !fields(port, ['port', 'state'])
      || !Number.isSafeInteger(port.port) || (port.port as number) < 1 || (port.port as number) > 65535
      || !['closed', 'listening', 'unverified'].includes(String(port.state))))) {
    throw new TaskIdentityError('Runner port verification result is invalid')
  }
  if (value.portsVerified !== undefined && typeof value.portsVerified !== 'boolean') {
    throw new TaskIdentityError('Runner port verification flag is invalid')
  }
  return value as unknown as RunnerSnapshot
}

function parseResponse(text: string): unknown {
  if (Buffer.byteLength(text) > MAX_FRAME) throw new TaskIdentityError('Remote task response exceeds its bounded frame')
  let value: unknown
  try { value = JSON.parse(text) as unknown }
  catch { throw new TaskIdentityError('Remote task runner returned invalid JSON') }
  if (object(value) && typeof value.error === 'string') {
    if (value.error.startsWith('identity:')) throw new TaskIdentityError(value.error.slice(9).trim())
    throw new Error(value.error)
  }
  return value
}

export class TaskProcess {
  constructor(private readonly sandbox: Sandbox) {}

  async start(specValue: TaskSpec, signal: AbortSignal, guard: () => boolean = () => true): Promise<TaskLaunch> {
    const spec = taskSpec(specValue)
    const record = validateRecord({ ...spec, startedAt: Date.now(), status: 'starting', historyGap: true })
    if (record.sandboxId !== this.sandbox.sandboxId) throw new TaskIdentityError('Task sandbox does not match the selected sandbox')
    signal.throwIfAborted()
    if (!guard()) throw new Error('authorization changed')
    const command = pythonCommand(runnerScript, spec)
    const handle = await this.sandbox.commands.run(command, {
      background: true, stdin: false, timeoutMs: 0, requestTimeoutMs: 10_000,
      signal, envs: markers(spec), cwd: spec.requestedCwd,
    })
    try {
      validatePid(handle.pid)
      const launch = { launchPid: handle.pid, sdkCommandDigest: sdkDigest(command) }
      // Only the supervisor writes to the SDK stream. Its first line acknowledges
      // the atomic state file, independently of when commands.list sees the PID.
      const deadline = performance.now() + START_RECEIPT_MS
      while (!handle.stdout.includes('\n') && handle.exitCode === undefined && performance.now() < deadline) {
        if (!guard()) throw new Error('authorization changed')
        await delay(20, undefined, { signal })
      }
      signal.throwIfAborted()
      if (!guard()) throw new Error('authorization changed')
      const end = handle.stdout.indexOf('\n')
      if (end < 0) {
        if (handle.exitCode !== undefined) throw new TaskIdentityError('Runner exited before publishing its identity')
        return launch
      }
      const snapshot = parseSnapshot(parseResponse(handle.stdout.slice(0, end)))
      snapshot.sdkCommandDigest = launch.sdkCommandDigest
      verifySnapshot({ ...record, ...launch }, snapshot)
      return { ...launch, snapshot }
    } finally {
      await handle.disconnect()
    }
  }

  async inspect(value: TaskRecord, operation: 'snapshot' | 'stdin' | 'kill', data: string | undefined,
    signal: AbortSignal, guard: () => boolean = () => true): Promise<RunnerSnapshot> {
    const record = validateRecord(value)
    if (record.sandboxId !== this.sandbox.sandboxId) throw new TaskIdentityError('Task sandbox selection changed')
    if (operation !== 'snapshot' && (!record.identity || !record.sdkCommandDigest || record.status !== 'running')) {
      throw new TaskIdentityError('Task control requires a verified running process')
    }
    if (operation === 'stdin' && (!record.stdinEnabled || data === undefined || Buffer.byteLength(data) > 16384)) {
      throw new TaskIdentityError('Task stdin is disabled or the input exceeds 16 KiB')
    }
    signal.throwIfAborted()
    if (!guard()) throw new Error('authorization changed')
    const processes = await this.sandbox.commands.list({ signal, requestTimeoutMs: 10_000 })
    signal.throwIfAborted()
    if (!guard()) throw new Error('authorization changed')
    const candidates = processes.filter(process => process.envs?.[MARKERS.taskId] === record.taskId)
    if (candidates.length > 1) throw new TaskIdentityError('Multiple SDK processes claim the same task UUID')
    const process = candidates[0]
    const digest = record.sdkCommandDigest ?? sdkDigest(pythonCommand(runnerScript, taskSpec(record)))
    if (process) verifySdkProcess(process, record, digest)
    const pid = record.launchPid ?? record.identity?.pid
    if (pid !== undefined && process && pid !== process.pid) {
      throw new TaskIdentityError('SDK PID does not match the persisted runner identity')
    }
    const matchingPid = pid ?? process?.pid
    signal.throwIfAborted()
    const request = { spec: taskSpec(record), identity: record.identity, cwd: record.cwd,
      startedAt: record.identity ? record.startedAt : undefined, pid: matchingPid,
      allowLive: process !== undefined,
      starting: record.identity === undefined && (record.launchPid !== undefined || process !== undefined),
      // A process may exit after the manager refresh. Missing SDK rows allow only a terminal read.
      action: process ? operation : 'snapshot',
      ...(data === undefined ? {} : { data }) }
    if (!guard()) throw new Error('authorization changed')
    const result = await this.runHelper(pythonCommand(probeScript, request), signal)
    signal.throwIfAborted()
    if (!guard()) throw new Error('authorization changed')
    const snapshot = parseSnapshot(parseResponse(result.stdout))
    snapshot.sdkCommandDigest = digest
    verifySnapshot(record, snapshot)
    if (matchingPid !== undefined && snapshot.identity.pid !== matchingPid) {
      throw new TaskIdentityError('SDK process PID does not match runner identity')
    }
    const live = snapshot.status === 'running' || snapshot.status === 'stopping'
    if (live && !process) throw new TaskIdentityError('Live runner has no matching SDK process record')
    return snapshot
  }

  private async runHelper(command: string, signal: AbortSignal): Promise<{ stdout: string, stderr: string }> {
    try {
      return await this.sandbox.commands.run(command, { signal, stdin: false, timeoutMs: 15_000, requestTimeoutMs: 10_000 })
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof CommandExitError) {
        if (/python3?.*(?:not found|no such file)/iu.test(error.stderr)) {
          throw new TaskIdentityError('Sandbox lacks the python3 runner capability')
        }
        parseResponse(error.stdout)
      }
      throw error
    }
  }
}

export function createProcess(sandbox: Sandbox): TaskProcess {
  return new TaskProcess(sandbox)
}
