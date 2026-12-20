import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CommandExitError, type CommandStartOpts, type ProcessInfo, type Sandbox } from 'e2b'
import { expect, it } from 'vitest'
import { MAX_COMMAND_STDOUT_CHARS, MAX_COMMAND_STDERR_CHARS } from '../src/commands/output-store.ts'
import { BackgroundTaskManager, type TaskContext } from '../src/tasks/manager.ts'
import { TaskIdentityError } from '../src/tasks/identity.ts'
import { TaskRegistry } from '../src/tasks/registry.ts'
import { createProcess } from '../src/tasks/process.ts'
import type { RunnerSnapshot } from '../src/tasks/types.ts'

interface LocalRunner {
  child: ChildProcess
  info: ProcessInfo
  closed: Promise<void>
}

function isLive(child: ChildProcess) {
  return child.exitCode === null && child.signalCode === null
}

/** Only the SDK transport is local. The runner and each probe run as separate Linux processes. */
class LocalSandbox {
  readonly sandboxId = 'local-' + randomUUID()
  readonly runners = new Map<string, LocalRunner>()
  readonly commands = {
    run: (command: string, options: CommandStartOpts = {}) => this.run(command, options),
    list: async () => [...this.runners.values()].filter(entry => isLive(entry.child)).map(entry => entry.info),
  }

  constructor(private readonly cwd: string) {}

  async cleanup(): Promise<void> {
    for (const [taskRef, { child, closed }] of this.runners) {
      if (isLive(child) && child.pid) {
        // A failed assertion can leave the supervisor's separate command group running.
        const children = '/proc/' + child.pid + '/task/' + child.pid + '/children'
        const groups = await readFile(children, 'utf8').catch(() => '')
        for (const group of groups.match(/[0-9]+/gu) ?? []) {
          if (!isLive(child)) break
          try { process.kill(-Number(group), 'SIGKILL') }
          catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error }
        }
        if (isLive(child)) child.kill('SIGKILL')
      }
      await closed
      await rm(join('/tmp/dsh-e2b-tasks', taskRef), { recursive: true, force: true })
    }
  }

  private async run(command: string, options: CommandStartOpts) {
    const cwd = options.cwd ?? this.cwd
    const envs = options.envs ?? {}
    const args = ['-l', '-c', command]
    const child = spawn('/bin/bash', args, {
      cwd, env: { ...process.env, ...envs }, stdio: ['ignore', 'pipe', 'pipe'],
    })
    const closed = new Promise<void>((resolve, reject) => {
      child.once('close', () => resolve())
      child.once('error', reject)
    })
    let stdout = ''
    let stderr = ''
    let attached = true
    child.stdout.setEncoding('utf8').on('data', text => {
      if (!attached) return
      stdout += text
      void options.onStdout?.(text)
    })
    child.stderr.setEncoding('utf8').on('data', text => {
      if (!attached) return
      stderr += text
      void options.onStderr?.(text)
    })
    if (options.background && child.pid) {
      const info = { pid: child.pid, cmd: '/bin/bash', args, cwd, envs }
      this.runners.set(envs.DSH_E2B_TASK_ID, { child, info, closed })
      return {
        pid: child.pid,
        get stdout() { return stdout },
        get stderr() { return stderr },
        get exitCode() { return child.exitCode ?? undefined },
        disconnect: async () => { attached = false },
      }
    }
    await closed
    const result = { exitCode: child.exitCode ?? -1, stdout, stderr }
    if (result.exitCode !== 0) throw new CommandExitError(result)
    return result
  }
}

const linuxWithProc = process.platform === 'linux' && existsSync('/proc/self/stat')

it.skipIf(!linuxWithProc)('verifies a live runner through restart, input, bounded exit results and stop', async () => {
  const root = await mkdtemp(join(tmpdir(), 'e2b-background-handshake-'))
  const cwd = join(root, 'workspace')
  const registryDirectory = join(root, 'registry')
  const local = new LocalSandbox(cwd)
  const sandbox = local as unknown as Sandbox
  const registry = new TaskRegistry(registryDirectory)
  const signal = AbortSignal.timeout(20_000)
  const session = 'session-one'
  const resolve = async (): Promise<TaskContext> => ({
    sandbox, connection: 'c'.repeat(64), selectionId: 'selected',
    endAt: '2030-01-01T00:00:00.000Z', isCurrent: () => true, redact: error => error as Error,
  })
  let manager = new BackgroundTaskManager(resolve, registry)
  try {
    await mkdir(cwd)
    const interactive = await manager.start(session, {
      command: [
        'IFS= read -r answer || exit 1',
        'printf "%020000d%s\\n" 0 "$answer"',
        'printf "%012000d%s\\n" 0 error-tail >&2',
        'exit 7',
      ].join('\n'),
      cwd, stdin: true, taskTimeoutMs: 25_000,
    }, signal)
    const { taskRef } = interactive.task
    const notEnded = await manager.manage(session, taskRef, 'wait', '', 0, signal)
    expect(notEnded).toMatchObject({ waitTimedOut: true, task: { status: 'running', stdinEnabled: true } })

    const startedAt = Date.now()
    const { task: long } = await manager.start(session, { command: 'sleep 125', cwd, taskTimeoutMs: 180_000 }, signal)
    expect(Date.now() - startedAt).toBeLessThan(10_000)
    expect(long.status).toMatch(/^(running|starting)$/u)
    const runner = local.runners.get(long.taskRef)!
    expect(isLive(runner.child)).toBe(true)
    await expect(manager.manage(session, long.taskRef, 'sendStdin', 'deny\n', 0, signal)).rejects.toThrow(/stdin/)
    const stopped = await manager.manage(session, long.taskRef, 'kill', '', 0, signal)
    expect(stopped.task.status).toBe('stopped')
    expect(stopped.cleanup?.others).toContainEqual({ taskRef, status: 'running' })
    await runner.closed
    expect(isLive(runner.child)).toBe(false)
    const listed = await manager.list(session, signal)
    expect(listed.tasks).toContainEqual(expect.objectContaining({ taskRef: long.taskRef, status: 'stopped' }))
    expect(listed.tasks).toContainEqual(expect.objectContaining({ taskRef, status: 'running', stdinEnabled: true }))

    manager.dispose()
    manager = new BackgroundTaskManager(resolve, new TaskRegistry(registryDirectory))
    const connected = await manager.manage(session, taskRef, 'connect', '', 0, signal)
    expect(connected.task).toMatchObject({ taskRef, historyGap: true, status: 'running' })
    // PID reuse keeps the numeric PID but changes the process start time. Use a stale Host copy.
    const record = await registry.read(taskRef, session)
    if (!record?.identity) throw new Error('Missing durable runner identity')
    const stale = { ...record, identity: { ...record.identity, startTicks: record.identity.startTicks + '0' } }
    await expect(createProcess(sandbox).inspect(stale, 'kill', undefined, signal)).rejects.toBeInstanceOf(TaskIdentityError)
    await manager.manage(session, taskRef, 'sendStdin', '答案\n', 0, signal)
    const completed = await manager.manage(session, taskRef, 'wait', '', 10_000, signal)
    expect(completed.task).toMatchObject({ taskRef, status: 'failed', exitCode: 7, historyGap: true })
    expect(completed.output).toMatchObject({ historyGap: true, ended: true })
    expect(completed.output?.stdout.length).toBeLessThanOrEqual(MAX_COMMAND_STDOUT_CHARS)
    expect(completed.output?.stderr.length).toBeLessThanOrEqual(MAX_COMMAND_STDERR_CHARS)
    expect(completed.output?.stdout).toMatch(/答案\n$/u)
    expect(completed.output?.stderr).toMatch(/error-tail\n$/u)
    const statePath = join('/tmp/dsh-e2b-tasks', taskRef, 'state.json')
    const state = JSON.parse(await readFile(statePath, 'utf8')) as RunnerSnapshot
    expect(state.stdout.offset).toBeGreaterThan(0)
    expect(state.stderr.offset).toBeGreaterThan(0)
    expect(Buffer.byteLength(state.stdout.text)).toBeLessThanOrEqual(16 * 1024)
    expect(Buffer.byteLength(state.stderr.text)).toBeLessThanOrEqual(8 * 1024)
  } finally {
    manager.dispose()
    await local.cleanup()
    await rm(root, { recursive: true, force: true })
  }
}, 30_000)
