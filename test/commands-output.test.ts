import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { CommandOutputStore, MAX_COMMAND_CHUNKS, MAX_COMMAND_HISTORY_CHARS, MAX_COMMAND_WATCHERS_PER_ENTRY } from '../src/commands/output-store.js'
import { CommandResultBuffer, MAX_COMMAND_RESULT_CHARS } from '../src/commands/result-buffer.js'
import { hasCommandOutputGap, type CommandTarget } from '../src/commands/types.js'

const target: CommandTarget = { sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', commandId: 'command-a' }

it('retains split UTF-8 text as plain stream fragments and reopens at the latest window', async () => {
  const store = new CommandOutputStore()
  store.begin(target)
  store.append(target, 'stdout', '你好，')
  store.append(target, 'stdout', '半行')
  store.append(target, 'stderr', '末尾错误')
  const first = store.snapshot(target)!
  expect(first.chunks.map(chunk => chunk.text).join('')).toBe('你好，半行末尾错误')
  expect(first.chunks.map(chunk => chunk.stream)).toEqual(['stdout', 'stderr'])
  const watcher = store.watch(target, new AbortController().signal)[Symbol.asyncIterator]()
  expect((await watcher.next()).value).toMatchObject({ nextSequence: 3, historyTruncated: false })
  await watcher.return?.()
  expect(store.snapshot(target)?.status).toBe('running')
})

it('bounds retained characters and chunk metadata while marking discarded output', () => {
  const store = new CommandOutputStore()
  store.begin(target)
  for (let index = 0; index < 40_000; index++) {
    store.append(target, index % 2 ? 'stdout' : 'stderr', 'x')
  }
  const snapshot = store.snapshot(target)!
  expect(snapshot.historyTruncated).toBe(true)
  expect(snapshot.chunks.length).toBeLessThanOrEqual(MAX_COMMAND_CHUNKS)
  expect(snapshot.chunks.reduce((size, chunk) => size + chunk.text.length, 0)).toBeLessThanOrEqual(MAX_COMMAND_HISTORY_CHARS)
  expect(snapshot.firstSequence).toBeGreaterThan(0)
})

it('preserves the stderr error tail when later stdout exceeds its own history budget', () => {
  const store = new CommandOutputStore()
  store.begin(target)
  store.append(target, 'stderr', 'ERROR: keep this diagnostic')
  store.append(target, 'stdout', 'x'.repeat(MAX_COMMAND_HISTORY_CHARS * 3))
  const snapshot = store.snapshot(target)!
  const stderr = snapshot.chunks.filter(chunk => chunk.stream === 'stderr').map(chunk => chunk.text).join('')
  expect(stderr).toBe('ERROR: keep this diagnostic')
  expect(snapshot.chunks.reduce((size, chunk) => size + chunk.text.length, 0)).toBeLessThanOrEqual(MAX_COMMAND_HISTORY_CHARS)
  expect(snapshot.historyTruncated).toBe(true)
})

it('coalesces consecutive chunks while advancing their latest sequence', () => {
  const store = new CommandOutputStore()
  store.begin(target)
  for (let index = 0; index < 5_000; index++) store.append(target, 'stdout', 'x')
  const snapshot = store.snapshot(target)!
  expect(snapshot.chunks).toHaveLength(2)
  expect(snapshot.chunks.map(chunk => chunk.text.length)).toEqual([4096, 904])
  expect(snapshot.chunks.map(chunk => [chunk.sequence, chunk.lastSequence])).toEqual([[0, 4095], [4096, 4999]])
  expect(snapshot.firstSequence).toBe(0)
  expect(snapshot.nextSequence).toBe(5_000)
  expect(hasCommandOutputGap(snapshot)).toBe(false)
})

it('marks internal callback gaps after the chunk metadata limit is reached', () => {
  const store = new CommandOutputStore()
  store.begin(target)
  for (let index = 0; index <= MAX_COMMAND_CHUNKS; index++) {
    store.append(target, index % 2 ? 'stdout' : 'stderr', 'x')
  }
  const snapshot = store.snapshot(target)!
  expect(snapshot.firstSequence).toBe(0)
  expect(snapshot.historyTruncated).toBe(true)
  expect(hasCommandOutputGap(snapshot)).toBe(true)
})

it('keeps recent command output when another command starts and caps session history', () => {
  const store = new CommandOutputStore()
  store.begin(target)
  store.append(target, 'stderr', 'useful tail')
  store.status(target, 'failed', 1)
  const second = { ...target, commandId: 'command-b' }
  store.begin(second)
  expect(store.snapshot(target)?.chunks.at(-1)?.text).toBe('useful tail')
  expect(store.summaries('session')).toHaveLength(2)
})

it('lets a watcher detach while the command keeps collecting bounded output', async () => {
  const store = new CommandOutputStore()
  store.begin(target)
  const controller = new AbortController()
  const watcher = store.watch(target, controller.signal)[Symbol.asyncIterator]()
  await watcher.next()
  controller.abort()
  await watcher.next()
  store.append(target, 'stdout', 'still running')
  expect(store.snapshot(target)).toMatchObject({ status: 'running', chunks: [{ text: 'still running' }] })
})

it('bounds concurrent subscribers for each retained command', async () => {
  const store = new CommandOutputStore()
  store.begin(target)
  const controllers = Array.from({ length: MAX_COMMAND_WATCHERS_PER_ENTRY }, () => new AbortController())
  const watchers = controllers.map(controller => store.watch(target, controller.signal)[Symbol.asyncIterator]())
  for (const watcher of watchers) await watcher.next()
  await expect(store.watch(target, new AbortController().signal).next()).rejects.toThrow(/subscribers/)
  for (const controller of controllers) controller.abort()
  await Promise.all(watchers.map(watcher => watcher.next()))
})

it('keeps final tool output under one limit and preserves the stderr tail', () => {
  const result = new CommandResultBuffer()
  const privateHandle = { _stdout: '', _stderr: '' }
  result.appendStdout('s'.repeat(90_000))
  privateHandle._stdout = 's'.repeat(90_000)
  result.truncateSdkOutput(privateHandle)
  result.appendStderr('e'.repeat(35_000) + 'ERROR: final diagnostic')
  privateHandle._stderr = 'e'.repeat(35_000) + 'ERROR: final diagnostic'
  result.truncateSdkOutput(privateHandle)
  const value = result.result(7)
  expect(value.exitCode).toBe(7)
  expect(value.truncated).toBe(true)
  expect(value.stdout.length + value.stderr.length).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
  expect(value.stderr.endsWith('ERROR: final diagnostic')).toBe(true)
  expect(privateHandle._stdout.length + privateHandle._stderr.length).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
})

it('pins the private SDK output-buffer contract to E2B 2.51.0', () => {
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')) as {
    packages: Record<string, { version?: string }>
  }
  expect(lock.packages['node_modules/e2b']?.version).toBe('2.51.0')

  const result = new CommandResultBuffer()
  const handle = { _stdout: 's'.repeat(90_000), _stderr: 'e'.repeat(35_000) + 'ERROR: final diagnostic' }
  result.truncateSdkOutput(handle)
  expect(handle._stdout.length + handle._stderr.length).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
  expect(handle._stderr.endsWith('ERROR: final diagnostic')).toBe(true)
  expect(result.result(1).truncated).toBe(true)
  expect(() => result.truncateSdkOutput({})).toThrow(/Unsupported E2B 2.51/)
})

it('preserves the existing stdout capacity when a command produces no stderr', () => {
  const result = new CommandResultBuffer()
  result.appendStdout('s'.repeat(90_000))
  expect(result.result(0)).toMatchObject({ stdout: 's'.repeat(90_000), stderr: '', truncated: false })
})

it('preserves the existing stderr capacity when a command produces no stdout', () => {
  const result = new CommandResultBuffer()
  result.appendStderr('e'.repeat(90_000))
  const privateHandle = { _stdout: '', _stderr: 'e'.repeat(90_000) }
  result.truncateSdkOutput(privateHandle)
  expect(result.result(1)).toMatchObject({ exitCode: 1, stdout: '', stderr: 'e'.repeat(90_000), truncated: false })
  expect(privateHandle._stderr.length).toBe(90_000)
})

it('synchronizes output changes to summaries without carrying text into the panel DTO', () => {
  const store = new CommandOutputStore()
  const changed = vi.fn()
  store.onChange(changed)
  store.begin(target)
  store.append(target, 'stdout', 'private output')
  const summary = store.summaries('session')[0]
  expect(summary).toMatchObject({ commandId: 'command-a', status: 'running' })
  expect(JSON.stringify(summary)).not.toContain('private output')
  expect(changed).toHaveBeenCalledTimes(2)
})
