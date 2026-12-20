import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TaskOutput } from '../src/tasks/output.ts'
import type { RunnerSnapshot, TaskRecord } from '../src/tasks/types.ts'

const record: TaskRecord = {
  version: 1, owner: randomUUID(), sessionId: 'one', taskId: randomUUID(), nonce: 'a'.repeat(43), connection: 'b'.repeat(64),
  sandboxId: 'sb1', command: 'sleep 180', commandDigest: 'c'.repeat(64), stdinEnabled: false, taskTimeoutMs: 0,
  kind: 'command', cwd: '/home/user', startedAt: 1, status: 'running', historyGap: false,
  identity: { pid: 321, bootId: randomUUID(), startTicks: '123', uid: 1000, executable: '/usr/bin/python3', cmdlineDigest: 'd'.repeat(64) },
}
function snapshot(stdout: string, stderr = '', offset = 0): RunnerSnapshot {
  return {
    owner: record.owner, sessionId: record.sessionId, taskId: record.taskId, nonce: record.nonce, connection: record.connection,
    sandboxId: record.sandboxId, commandDigest: record.commandDigest, kind: 'command', cwd: record.cwd!, stdinEnabled: false,
    taskTimeoutMs: 0, identity: record.identity!, startedAt: 1, status: 'running',
    stdout: { text: stdout, offset, total: offset + Buffer.byteLength(stdout) },
    stderr: { text: stderr, offset: 0, total: Buffer.byteLength(stderr) },
  }
}
const outputs: TaskOutput[] = []
function output() { const instance = new TaskOutput(); outputs.push(instance); return instance }
afterEach(() => { outputs.splice(0).forEach(instance => instance.dispose()); vi.useRealTimers() })

describe('runner output adapter to the shared bounded command module', () => {
  it('deduplicates byte cursors across UTF-8 fragments and restores only retained windows', () => {
    const store = output()
    store.sync(record, 'sel', snapshot('中'), true)
    store.sync(record, 'sel', snapshot('中文半行', '错误'), false)
    expect(store.snapshot(record, 'sel')).toMatchObject({ stdout: '中文半行', stderr: '错误', historyGap: false })
    store.sync(record, 'sel', snapshot('后续', '', 1000), false)
    const frame = store.snapshot(record, 'sel')!
    expect(frame.stdout).toBe('中文半行后续')
    expect(frame.historyGap).toBe(true)
    expect(store.snapshot({ ...record, sessionId: 'other' }, 'sel')).toBeUndefined()
    expect(store.snapshot(record, 'old-selection')).toBeUndefined()
  })

  it('bounds sustained stdout and stderr separately and marks discarded history', () => {
    const store = output()
    for (let count = 1; count <= 100; count++) {
      store.sync(record, 'sel', {
        ...snapshot('a'.repeat(16_384), 'b'.repeat(8192), (count - 1) * 16_384),
        stderr: { offset: (count - 1) * 8192, total: count * 8192, text: 'b'.repeat(8192) },
      }, count === 1)
    }
    const frame = store.snapshot(record, 'sel')!
    expect(frame.stdout.length).toBeLessThanOrEqual(16_000)
    expect(frame.stderr.length).toBeLessThanOrEqual(8000)
    expect(frame.historyGap).toBe(true)
  })

  it('closes completed watchers and releases retained output after the shared TTL', async () => {
    vi.useFakeTimers()
    const store = output()
    store.sync(record, 'sel', snapshot('ready'), true)
    const signal = new AbortController().signal
    const iterator = store.watch('one', 'sel', record.taskId, signal)
    expect((await iterator.next()).value).toMatchObject({ ended: false, stdout: 'ready' })
    const completed = { ...record, status: 'completed' as const, endedAt: 20, exitCode: 0 }
    const waiting = iterator.next()
    store.sync(completed, 'sel', { ...snapshot('ready\n'), status: 'completed', endedAt: 20, exitCode: 0 }, false)
    await vi.advanceTimersByTimeAsync(40)
    expect((await waiting).value).toMatchObject({ ended: true, stdout: 'ready\n' })
    expect((await iterator.next()).done).toBe(true)
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    expect(store.snapshot(record, 'sel')).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels a watcher while the task continues and flags history after session reattachment', async () => {
    const store = output()
    store.sync(record, 'sel', snapshot('before'), true)
    const owner = new AbortController()
    const iterator = store.watch('one', 'sel', record.taskId, owner.signal)
    await iterator.next()
    const waiting = iterator.next()
    owner.abort()
    expect((await waiting).done).toBe(true)
    store.sync(record, 'sel', snapshot('before after'), false)
    expect(store.snapshot(record, 'sel')!.stdout).toBe('before after')
    store.markGap(record, 'sel')
    expect(store.snapshot(record, 'sel')!.historyGap).toBe(true)
    store.releaseSession('one')
    expect(store.snapshot(record, 'sel')).toBeUndefined()
    store.sync({ ...record, historyGap: true }, 'new-sel', snapshot('retained'), false)
    expect(store.snapshot(record, 'new-sel')).toMatchObject({ historyGap: true, stdout: 'retained' })
  })
})
