import { describe, expect, it, vi } from 'vitest'
import { registerTools } from '../src/tools.ts'
import { CommandResultBuffer } from '../src/commands/result-buffer.ts'
import type { TaskSnapshot } from '../src/tasks/types.ts'

const task: TaskSnapshot = {
  taskRef: '969a149c-14d6-4ee3-83d5-6708143f0877', sandboxId: 'sb1', kind: 'command', pid: 31,
  command: 'sleep 180', status: 'running', startedAt: 1, elapsedMs: 0, stdinEnabled: false,
  taskTimeoutMs: 240_000, sandboxEndAt: '2030-01-01T00:00:00Z', historyGap: false,
}

function fixture() {
  const tasks = {
    start: vi.fn(async () => ({ task })), list: vi.fn(async () => ({ tasks: [task], issues: [] })),
    manage: vi.fn(async () => ({ task, waitTimedOut: true })),
  }
  const run = vi.fn(async () => ({ exitCode: 7, stdout: 'abc', stderr: 'err', truncated: false }))
  const panel = {
    start: vi.fn((_session: string, _activity: { id: string }) => vi.fn()),
    snapshot: vi.fn(() => ({ sandbox: { sandboxId: 'sb1', selectionId: 'choice' } })),
  }
  const commandOutput = { summary: vi.fn() }
  const tools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<unknown> }>()
  const register = vi.fn(tool => { tools.set(tool.name, tool); return () => tools.delete(tool.name) })
  registerTools({ tools: { register }, effect: vi.fn() } as never, { run, panel, tasks, commandOutput } as never)
  const signal = new AbortController().signal
  const exec = { agent: { session: { id: 'one' } }, signal }
  const command = (args: object) => tools.get('e2b_run_command')!.execute(args, exec)
  const manage = (args: object) => tools.get('e2b_background_task')!.execute(args, exec)
  return { tasks, run, command, manage, signal, commandOutput, panel }
}

describe('background tool dispatch', () => {
  it('returns a scoped reference immediately and lets the Agent continue before a 180 second command exits', async () => {
    const { command, tasks, run, signal, commandOutput, panel } = fixture()
    await expect(command({ command: task.command, background: true, stdin: false, task_timeout_ms: 240_000 })).resolves.toEqual(task)
    expect(tasks.start).toHaveBeenCalledWith('one', { command: task.command, stdin: false, taskTimeoutMs: 240_000 }, signal)
    expect(run).not.toHaveBeenCalled()
    expect(commandOutput.summary).not.toHaveBeenCalled()
    await expect(command({ command: 'false' })).resolves.toEqual({ exitCode: 7, stdout: 'abc', stderr: 'err', truncated: false })
    expect(run).toHaveBeenCalledOnce()
    const callId = panel.start.mock.calls[1][1].id
    expect(run).toHaveBeenCalledWith(expect.anything(), 'false', undefined, signal, callId)
    expect(commandOutput.summary).toHaveBeenCalledExactlyOnceWith('one', 'choice', callId)
  })

  it('returns the bounded foreground result with its retained stderr tail', async () => {
    const { command, run } = fixture()
    const result = new CommandResultBuffer()
    result.appendStdout('a'.repeat(99_999))
    result.appendStderr('tail')
    run.mockResolvedValueOnce(result.result(2))
    await expect(command({ command: 'make', background: false })).resolves.toEqual({
      exitCode: 2, stdout: 'a'.repeat(99_996), stderr: 'tail', truncated: true,
    })
  })

  it('requires explicit background input options, absolute cwd and a scoped task_ref', async () => {
    const { command, manage, tasks, run } = fixture()
    await expect(command({ command: 'read', stdin: true })).rejects.toThrow(/background/)
    await expect(command({ command: 'pwd', task_timeout_ms: 1234 })).rejects.toThrow(/background/)
    await expect(command({ command: 'pwd', cwd: '../x', background: true })).rejects.toThrow(/cwd/)
    await expect(manage({ action: 'kill', pid: 42 })).rejects.toThrow(/task_ref/)
    await expect(manage({ action: 'sendStdin', task_ref: task.taskRef })).rejects.toThrow(/data/)
    expect(tasks.start).not.toHaveBeenCalled()
    expect(tasks.manage).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })

  it('routes all management actions through the calling session and forwards stdin verbatim', async () => {
    const { manage, tasks, signal } = fixture()
    await expect(manage({ action: 'list' })).resolves.toMatchObject({ tasks: [task] })
    expect(tasks.list).toHaveBeenCalledWith('one', signal)
    for (const action of ['connect', 'wait', 'sendStdin', 'kill']) {
      const data = action === 'sendStdin' ? '数据\n' : undefined
      await manage({ action, task_ref: task.taskRef, ...(data === undefined ? {} : { data }), ...(action === 'wait' ? { wait_timeout_ms: 750 } : {}) })
      expect(tasks.manage).toHaveBeenLastCalledWith('one', task.taskRef, action, data ?? '', action === 'wait' ? 750 : 10000, signal)
    }
  })
})
