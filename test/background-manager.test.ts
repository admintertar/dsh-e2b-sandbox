import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Sandbox } from 'e2b'
import { BackgroundTaskManager, type TaskContext } from '../src/tasks/manager.ts'
import { TaskRegistry } from '../src/tasks/registry.ts'
import type { RunnerSnapshot, TaskOutputFrame, TaskRecord, TaskSpec } from '../src/tasks/types.ts'

const process = vi.hoisted(() => ({ start: vi.fn(), inspect: vi.fn() }))
vi.mock('../src/tasks/process.ts', async () => ({
  createProcess: () => process,
  TaskIdentityError: (await import('../src/tasks/identity.ts')).TaskIdentityError,
}))
vi.mock('../src/tasks/output.ts', () => ({
  TaskOutput: class {
    values = new Map<string, TaskOutputFrame>()
    has(record: TaskRecord) { return this.values.has(record.taskId) }
    sync(record: TaskRecord, _selection: string, snapshot: RunnerSnapshot) {
      this.values.set(record.taskId, { taskRef: record.taskId, stdout: snapshot.stdout.text, stderr: snapshot.stderr.text,
        historyGap: record.historyGap, nextSequence: 1, ended: !!record.endedAt })
    }
    snapshot(record: TaskRecord) { return this.values.get(record.taskId) }
    markGap(record: TaskRecord) {
      const value = this.values.get(record.taskId)
      if (value) this.values.set(record.taskId, { ...value, historyGap: true })
    }
    async *watch(_session: string, _selection: string, ref: string) { yield this.values.get(ref) }
    releaseSession() { this.values.clear() }
    dispose() { this.values.clear() }
  },
}))

const folders: string[] = []
const managers: BackgroundTaskManager[] = []
afterEach(async () => {
  for (const manager of managers.splice(0)) manager.dispose()
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true })
  vi.clearAllMocks()
})

async function fixture() {
  const folder = await mkdtemp(join(tmpdir(), 'e2b-tasks-manager-'))
  folders.push(folder)
  const registry = new TaskRegistry(folder)
  const states = new Map<string, RunnerSnapshot>()
  const signal = new AbortController().signal
  const sandbox = { sandboxId: 'shared' } as Sandbox
  let valid = true
  let connection = 'a'.repeat(64)
  let selectionId = 'choice'
  let loseAcknowledgement = false
  let pid = 121
  const context = async (): Promise<TaskContext> => {
    const generation = selectionId
    return {
      sandbox, connection, selectionId, endAt: '2030-01-01T00:00:00Z',
      isCurrent: () => valid && selectionId === generation, redact: error => error as Error,
    }
  }
  process.start.mockImplementation(async (spec: TaskSpec) => {
    const snapshot: RunnerSnapshot = {
      owner: spec.owner, sessionId: spec.sessionId, taskId: spec.taskId, nonce: spec.nonce, connection: spec.connection,
      sandboxId: spec.sandboxId, commandDigest: spec.commandDigest, kind: 'command', cwd: spec.requestedCwd ?? '/home/user',
      stdinEnabled: spec.stdinEnabled, taskTimeoutMs: spec.taskTimeoutMs, startedAt: Date.now(), status: 'running',
      sdkCommandDigest: 'b'.repeat(64),
      identity: { pid: pid++, bootId: 'b02cb587-413c-43e3-bb41-17fbf3480882', startTicks: '1234', uid: 1000,
        executable: '/usr/bin/python3.11', cmdlineDigest: 'c'.repeat(64) },
      stdout: { offset: 0, total: 6, text: 'ready\n' }, stderr: { offset: 0, total: 0, text: '' },
    }
    states.set(spec.taskId, snapshot)
    if (loseAcknowledgement) throw new Error('connection lost after start')
    return { snapshot: structuredClone(snapshot), launchPid: snapshot.identity.pid, sdkCommandDigest: snapshot.sdkCommandDigest }
  })
  process.inspect.mockImplementation(async (record: TaskRecord, action: string) => {
    const state = states.get(record.taskId)!
    if (action === 'kill') {
      Object.assign(state, { status: 'stopped', exitCode: -9, endedAt: Date.now(), ports: [{ port: 3000, state: 'closed' }], portsVerified: true })
    }
    return structuredClone(state)
  })
  const manager = new BackgroundTaskManager(context, registry)
  managers.push(manager)
  const start = (command: string, stdin = false) => manager.start('one', { command, stdin }, signal)
  return {
    folder, registry, manager, context, signal, start, states,
    rotateConnection() { connection = 'd'.repeat(64) },
    rotateSelection() { selectionId = randomUUID() },
    revoke() { valid = false },
    loseAcknowledgement() { loseAcknowledgement = true },
  }
}

describe('durable background task manager', () => {
  it('returns a reference for an unlimited 180 second command and keeps wait timeout separate', async () => {
    const { manager, start, signal } = await fixture()
    const { task } = await start('sleep 180')
    expect(task).toMatchObject({ command: 'sleep 180', status: 'running', taskTimeoutMs: 0, stdinEnabled: false })
    expect(task).not.toHaveProperty('nonce')
    const waiting = await manager.manage('one', task.taskRef, 'wait', '', 20, signal)
    expect(waiting).toMatchObject({ waitTimedOut: true, task: { status: 'running' } })
    expect(process.inspect.mock.calls.every(([, action]) => action === 'snapshot')).toBe(true)
  })

  it('only writes to explicitly enabled ordinary command stdin', async () => {
    const { manager, start, signal } = await fixture()
    const disabled = await start('sleep 180')
    await expect(manager.manage('one', disabled.task.taskRef, 'sendStdin', 'hello\n', 0, signal)).rejects.toThrow(/stdin/)
    const enabled = await start('read answer', true)
    await manager.manage('one', enabled.task.taskRef, 'sendStdin', '数据\n', 0, signal)
    expect(process.inspect).toHaveBeenLastCalledWith(expect.objectContaining({ stdinEnabled: true }), 'stdin', '数据\n', signal, expect.any(Function))
    expect(process.inspect.mock.calls.filter(([, action]) => action === 'stdin')).toHaveLength(1)
  })

  it.each([
    ['kill', 'kill', 'completed', 0],
    ['sendStdin', 'stdin', 'failed', 7],
  ] as const)('retains a natural exit before %s reaches the runner', async (action, inspectAction, status, exitCode) => {
    const { manager, registry, start, signal, states } = await fixture()
    const { task } = await start('sleep 180', true)
    const state = states.get(task.taskRef)!
    const endedAt = Date.now()
    process.inspect
      .mockImplementationOnce(async () => structuredClone(state))
      .mockImplementationOnce(async () => {
        Object.assign(state, { status, exitCode, endedAt })
        delete state.sdkCommandDigest
        return structuredClone(state)
      })

    const result = await manager.manage('one', task.taskRef, action, 'late input\n', 0, signal)
    expect(process.inspect.mock.calls.map(([, operation]) => operation)).toEqual(['snapshot', inspectAction])
    expect(result).toMatchObject({ task: { taskRef: task.taskRef, status, exitCode, endedAt }, output: { ended: true } })
    expect(result.task.message).toBeUndefined()
    expect(await registry.read(task.taskRef, 'one')).toMatchObject({ status, exitCode, endedAt })
  })

  it('rejects task references from another session, connection and PTY records in a shared sandbox', async () => {
    const { manager, registry, start, signal, rotateConnection } = await fixture()
    const { task } = await start('sleep 180')
    expect((await manager.list('two', signal)).tasks).toEqual([])
    await expect(manager.manage('two', task.taskRef, 'kill', '', 0, signal)).rejects.toThrow(/unavailable/)
    const record = (await registry.list('one'))[0]
    await expect(registry.save({ ...record, kind: 'pty' } as never)).rejects.toThrow(/kind/)
    rotateConnection()
    const stale = await manager.list('one', signal)
    expect(stale.tasks).toEqual([expect.objectContaining({
      taskRef: task.taskRef, status: 'disconnected', message: 'connection_lost', historyGap: true,
    })])
    expect(process.inspect).not.toHaveBeenCalled()
    await expect(manager.manage('one', task.taskRef, 'kill', '', 0, signal)).rejects.toThrow(/unavailable/)
    expect(process.inspect.mock.calls.filter(([, action]) => action === 'kill')).toHaveLength(0)
  })

  it('restarts the Host using the private registry and reports a history gap after reconnect', async () => {
    const { folder, context, start, signal, rotateSelection } = await fixture()
    const { task } = await start('sleep 180')
    rotateSelection()
    const restarted = new BackgroundTaskManager(context, new TaskRegistry(folder))
    managers.push(restarted)
    const connected = await restarted.manage('one', task.taskRef, 'connect', '', 0, signal)
    expect(connected).toMatchObject({ task: { taskRef: task.taskRef, historyGap: true, status: 'running' }, output: { stdout: 'ready\n', historyGap: true } })
  })

  it.each(['nonce', 'cwd', 'commandDigest', 'identity'])('refuses control after a runner %s mismatch', async key => {
    const { manager, registry, start, signal, states } = await fixture()
    const { task } = await start('sleep 180')
    const state = states.get(task.taskRef)!
    if (key === 'identity') state.identity.startTicks = '999'
    else (state as unknown as Record<string, unknown>)[key] = key === 'cwd' ? '/tmp/other' : 'mismatch'
    const result = await manager.manage('one', task.taskRef, 'kill', '', 0, signal)
    expect(result).toMatchObject({ task: { status: 'invalid', message: 'identity_unconfirmed', historyGap: true }, output: { historyGap: true } })
    expect(process.inspect.mock.calls.filter(([, action]) => action === 'kill')).toHaveLength(0)
    expect((await registry.read(task.taskRef, 'one'))?.status).toBe('invalid')
  })

  it('preserves a lost startup acknowledgement for verified recovery without inventing an exit result', async () => {
    const { manager, registry, start, signal, loseAcknowledgement } = await fixture()
    loseAcknowledgement()
    await expect(start('sleep 180')).rejects.toThrow(/connection lost/)
    const record = (await registry.list('one'))[0]
    expect(record.status).toBe('disconnected')
    expect(record.exitCode).toBeUndefined()
    const recovered = await manager.manage('one', record.taskId, 'connect', '', 0, signal)
    expect(recovered.task).toMatchObject({ status: 'running', historyGap: true })
  })

  it('returns the same task reference through a late first snapshot and refuses unverified control', async () => {
    const { manager, registry, start, signal, states } = await fixture()
    const original = process.start.getMockImplementation()!
    process.start.mockImplementationOnce(async (spec: TaskSpec) => {
      const { launchPid, sdkCommandDigest } = await original(spec)
      return { launchPid, sdkCommandDigest }
    })
    const { task } = await start('sleep 125', true)
    expect(task).toMatchObject({ status: 'starting', historyGap: true })
    expect(task.pid).toBeUndefined()
    const state = states.get(task.taskRef)!
    const pending = (await registry.read(task.taskRef, 'one'))!
    expect(pending.launchPid).toBe(state.identity.pid)
    await expect(registry.save({ ...pending, launchPid: pending.launchPid! + 1 })).rejects.toThrow(/launch/)

    process.inspect.mockRejectedValueOnce(new Error('Runner has not published its first snapshot yet'))
    const denied = await manager.manage('one', task.taskRef, 'sendStdin', 'input', 0, signal)
    expect(denied.task).toMatchObject({ status: 'disconnected', historyGap: true })
    expect(process.inspect.mock.calls.map(([, action]) => action)).toEqual(['snapshot'])
    const recovered = await manager.manage('one', task.taskRef, 'connect', '', 0, signal)
    expect(recovered.task).toMatchObject({ taskRef: task.taskRef, status: 'running', pid: state.identity.pid })
    expect((await manager.list('one', signal)).tasks).toEqual([expect.objectContaining({ taskRef: task.taskRef })])
  })

  it('checks ports and peer states when stopping two tasks concurrently', async () => {
    const { manager, start, signal } = await fixture()
    const first = await start('serve-A')
    const second = await start('serve-B')
    const stopped = await manager.manage('one', first.task.taskRef, 'kill', '', 0, signal)
    expect(stopped).toMatchObject({ task: { status: 'stopped' }, cleanup: { portsVerified: true, ports: [{ port: 3000, state: 'closed' }],
      others: [{ taskRef: second.task.taskRef, status: 'running' }] } })
    await Promise.all([
      manager.manage('one', second.task.taskRef, 'kill', '', 0, signal),
      manager.manage('one', first.task.taskRef, 'connect', '', 0, signal),
    ])
    expect((await manager.list('one', signal)).tasks.every(task => task.status === 'stopped')).toBe(true)
  })

  it('projects only freshly verified task-owned ports through the Host query', async () => {
    const { manager, start, signal, states } = await fixture()
    const { task } = await start('serve')
    const state = states.get(task.taskRef)!
    await expect(manager.ports('one', task.taskRef, 'choice', signal)).resolves.toEqual({
      status: 'running', ports: [], portsVerified: false,
    })
    state.ports = [{ port: 5173, state: 'listening' }]
    state.portsVerified = true

    await expect(manager.ports('one', task.taskRef, 'choice', signal)).resolves.toEqual({
      status: 'running', ports: [{ port: 5173, state: 'listening' }], portsVerified: true,
    })
    expect(process.inspect.mock.calls.at(-1)?.[1]).toBe('snapshot')
    expect(task).not.toHaveProperty('ports')

    state.ports = []
    state.portsVerified = false
    await expect(manager.ports('one', task.taskRef, 'choice', signal)).resolves.toEqual({
      status: 'running', ports: [], portsVerified: false,
    })
  })

  it('refuses Host port queries after selection, authorization or task identity changes', async () => {
    const { manager, start, signal, rotateSelection, revoke } = await fixture()
    const first = await start('serve-selection')
    rotateSelection()
    await expect(manager.ports('one', first.task.taskRef, 'choice', signal)).rejects.toThrow(/selection/)

    const second = await start('serve-auth')
    revoke()
    await expect(manager.ports('one', second.task.taskRef, 'choice', signal)).rejects.toThrow(/authorization/)

    const thirdFixture = await fixture()
    const third = await thirdFixture.start('serve-connection')
    thirdFixture.rotateConnection()
    await expect(thirdFixture.manager.ports('one', third.task.taskRef, 'choice', thirdFixture.signal)).rejects.toThrow(/unavailable/)
  })

  it('refuses a port query when the runner no longer proves the registered process identity', async () => {
    const { manager, start, signal, states } = await fixture()
    const { task } = await start('serve-identity')
    states.get(task.taskRef)!.identity.startTicks = '999'
    await expect(manager.ports('one', task.taskRef, 'choice', signal)).rejects.toThrow(/identity/)
  })

  it('aborts only a wait subscription when the caller cancels or authorization changes', async () => {
    const { manager, start, signal, revoke } = await fixture()
    const { task } = await start('sleep 180')
    const owner = new AbortController()
    const pending = manager.manage('one', task.taskRef, 'wait', '', 25_000, owner.signal)
    owner.abort()
    await expect(pending).rejects.toThrow()
    revoke()
    await expect(manager.manage('one', task.taskRef, 'kill', '', 0, signal)).rejects.toThrow(/authorization/)
    expect(process.inspect.mock.calls.filter(([, action]) => action === 'kill')).toHaveLength(0)
  })
})
