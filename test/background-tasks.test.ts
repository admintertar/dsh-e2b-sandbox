import type { Sandbox } from 'e2b'
import { expect, it, vi } from 'vitest'
import { BackgroundTaskStore, type BackgroundContext } from '../src/background-tasks.js'
import type { CommandStore } from '../src/commands.js'
import type { PanelResult } from '../src/panel-wire.js'

interface RunningProcess {
  pid: number
  command: string
  envs: Record<string, string>
  cwd?: string
}

function statOutput(startTicks: number): string {
  const fields = ['S', ...Array.from({ length: 18 }, (_, index) => String(index + 1)), String(startTicks)]
  return `100 (bash) ${fields.join(' ')}\n`
}

function fixture(startTicks = 777) {
  const files = new Map<string, string>()
  const processes = new Map<number, RunningProcess>()
  const pending = new Map<number, ReturnType<typeof Promise.withResolvers<{
    exitCode: number, stdout: string, stderr: string, truncated: boolean
  }>>>()
  const commandTaskIds = new Map<string, number>()
  let stopResult: PanelResult = 'ok'
  let nextPid = 100
  const sandbox = {
    sandboxId: 'sandbox-one',
    files: {
      async exists(path: string) { return path === '/home/user/.dsh-e2b' || path === '/home/user/.dsh-e2b/background-tasks' || Array.from(files.keys()).some(file => file.startsWith(path + '/')) },
      async makeDir() {},
      async list(path: string) {
        return Array.from(files.keys()).filter(file => file.startsWith(path + '/')).map(file => ({ type: 'file', path: file }))
      },
      async read(path: string) { const value = files.get(path); if (value === undefined) throw new Error('missing file'); return value },
      async write(path: string, value: string) { files.set(path, value) },
      async remove(path: string) { files.delete(path) },
    },
    commands: {
      async list() { return Array.from(processes.values()).map(process => ({
        pid: process.pid, cmd: '/bin/bash', args: ['-l', '-c', process.command], envs: process.envs, cwd: process.cwd,
      })) },
      async run(command: string) {
        const pid = Number(command.slice('/proc/'.length, -'/stat'.length))
        return { exitCode: 0, stdout: statOutput(startTicks), stderr: '', truncated: false, pid }
      },
    },
  } as unknown as Sandbox
  const commandStore = {
    async startBackground(_sandbox: Sandbox, _callId: string, command: string, cwd: string | undefined, _signal: AbortSignal, _preview: string | undefined, options: { envs?: Record<string, string> }) {
      const pid = nextPid++
      processes.set(pid, { pid, command, cwd, envs: options.envs ?? {} })
      const wait = Promise.withResolvers<{ exitCode: number, stdout: string, stderr: string, truncated: boolean }>()
      pending.set(pid, wait)
      const taskId = `command-${pid}`
      commandTaskIds.set(taskId, pid)
      return { taskId, pid, taskRef: { disconnect: vi.fn() }, wait: wait.promise }
    },
    async adoptBackground(_sandbox: Sandbox, pid: number, metadata: { taskId: string, callId: string }) {
      const wait = Promise.withResolvers<{ exitCode: number, stdout: string, stderr: string, truncated: boolean }>()
      pending.set(pid, wait)
      commandTaskIds.set(metadata.taskId, pid)
      return { taskId: metadata.taskId, pid, taskRef: { disconnect: vi.fn() }, wait: wait.promise }
    },
    async sendStdin() { return true },
    async stop(taskId: string) {
      if (stopResult !== 'ok') return stopResult
      const pid = commandTaskIds.get(taskId)
      if (pid === undefined) return 'stale'
      processes.delete(pid)
      pending.get(pid)?.resolve({ exitCode: 137, stdout: '', stderr: '', truncated: false })
      return 'ok'
    },
    snapshot() { return [] },
  } as unknown as CommandStore
  const context = (selectionId = 'selection-one', sessionId = 'session-one'): BackgroundContext => ({
    sessionId, connection: 'connection-fingerprint', sandboxId: 'sandbox-one',
    selectionId, selectionOwner: `owner-${sessionId}`, sandbox, commands: commandStore, isCurrent: () => true,
  })
  return { sandbox, commandStore, context, files, processes, pending, commandTaskIds, setStopResult: (value: PanelResult) => { stopResult = value } }
}

it('registers before command completion, reports input errors and stops one handle', async () => {
  const fake = fixture()
  const tasks = new BackgroundTaskStore()
  const running = await tasks.start(fake.context(), 'call-1', 'sleep 130', undefined, 'sleep 130', { stdinOpen: true }, new AbortController().signal)
  expect(running).toMatchObject({ status: 'waiting', stdinOpen: true, identityVerified: true })
  expect(fake.pending.get(100)).toBeDefined()
  expect(await tasks.input(running.id, 'continue\n', fake.context(), new AbortController().signal)).toBe('ok')
  await expect(tasks.input(running.id, { value: 'unsafe' }, fake.context(), new AbortController().signal)).rejects.toThrow('input must be a non-empty string')

  const other = await tasks.start(fake.context(), 'call-2', 'sleep 130', undefined, 'sleep 130', {}, new AbortController().signal)
  expect((await tasks.stop(running.id, fake.context(), new AbortController().signal))).toBe('ok')
  await vi.waitFor(async () => expect((await tasks.list(fake.context(), new AbortController().signal)).find(task => task.id === running.id)?.status).toBe('stopped'))
  expect(fake.processes.has(100)).toBe(false)
  expect(fake.processes.has(101)).toBe(true)
  expect((await tasks.list(fake.context(), new AbortController().signal)).find(task => task.id === other.id)?.status).toBe('running')
})

it('reports unopened stdin and restores a task to a retryable status when stop fails', async () => {
  const fake = fixture()
  const tasks = new BackgroundTaskStore()
  const running = await tasks.start(fake.context(), 'call-1', 'sleep 130', undefined, 'sleep 130', {}, new AbortController().signal)
  expect(await tasks.input(running.id, 'unsafe\n', fake.context(), new AbortController().signal)).toBe('unsupported')

  fake.setStopResult('failed')
  expect(await tasks.stop(running.id, fake.context(), new AbortController().signal)).toBe('failed')
  expect((await tasks.list(fake.context(), new AbortController().signal))[0]).toMatchObject({ status: 'running', identityVerified: true })
  expect(fake.processes.has(100)).toBe(true)
})

it('re-discovers only a matching process and marks the recovered output gap', async () => {
  const fake = fixture(777)
  const firstHost = new BackgroundTaskStore()
  const started = await firstHost.start(fake.context(), 'call-1', 'sleep 130', undefined, 'sleep 130', { stdinOpen: true }, new AbortController().signal)
  const newHost = new BackgroundTaskStore()
  const recovered = await newHost.list(fake.context('selection-after-host-restart'), new AbortController().signal)
  expect(recovered).toMatchObject([{ id: started.id, status: 'waiting', identityVerified: true, historyGap: true }])
  expect(fake.commandTaskIds.size).toBe(2)

  const reusedPidHost = new BackgroundTaskStore()
  const reusedPid = fixture(778)
  reusedPid.files.clear()
  for (const [path, value] of fake.files) reusedPid.files.set(path, value)
  reusedPid.processes.set(100, fake.processes.get(100)!)
  const tasks = await reusedPidHost.list(reusedPid.context('selection-after-pid-reuse'), new AbortController().signal)
  expect(tasks).toMatchObject([{ id: started.id, status: 'unknown', identityVerified: false, historyGap: true }])
  expect(reusedPid.commandTaskIds.size).toBe(0)
  expect(await reusedPidHost.input(started.id, 'no\n', reusedPid.context('selection-after-pid-reuse'), new AbortController().signal)).toBe('unverified')
})

it('keeps task records and control scoped to each session on a shared sandbox', async () => {
  const fake = fixture()
  const tasks = new BackgroundTaskStore()
  const first = await tasks.start(fake.context(), 'call-a', 'sleep 130', undefined, 'sleep 130', {}, new AbortController().signal)
  const second = await tasks.start(fake.context('selection-b', 'session-b'), 'call-b', 'sleep 130', undefined, 'sleep 130', {}, new AbortController().signal)

  expect((await tasks.list(fake.context(), new AbortController().signal)).map(task => task.id)).toEqual([first.id])
  expect((await tasks.list(fake.context('selection-b', 'session-b'), new AbortController().signal)).map(task => task.id)).toEqual([second.id])
  expect(await tasks.stop(first.id, fake.context('selection-b', 'session-b'), new AbortController().signal)).toBe('stale')
  expect(fake.processes.size).toBe(2)
})
