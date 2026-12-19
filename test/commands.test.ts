import { CommandStore } from '../src/commands.js'
import { Sandbox } from 'e2b'
import { expect, it, vi } from 'vitest'

const signal = new AbortController().signal
const event = (kind: string, value: unknown) => ({ event: { event: { case: kind, value } } })
const data = (stream: string, value: Uint8Array) => event('data', { output: { case: stream, value } })

/** Replace the envd transport only. Keep SDK 2.51's decoders, buffers and exit errors. */
function fixture(start: () => AsyncGenerator<unknown>) {
  const sandbox = new Sandbox({ sandboxId: 'one', apiKey: 'fixture', envdVersion: '0.5.7' } as never)
  const sendSignal = vi.fn(async () => ({}))
  Object.assign(sandbox.commands, { rpc: { start, sendSignal } })
  const store = new CommandStore()
  const run = (id: string) => store.run(sandbox, id, 'private', undefined, signal)
  return { sandbox, store, sendSignal, run }
}

it('streams partial decoded text before exit and preserves nonzero tool output after reattaching', async () => {
  const pause = Promise.withResolvers<void>()
  const { store, run, sendSignal } = fixture(async function* () {
    yield event('start', { pid: 1 })
    const bytes = Buffer.from('中文半行')
    yield data('stdout', bytes.subarray(0, 2))
    yield data('stdout', bytes.subarray(2))
    await pause.promise
    yield data('stderr', Buffer.from('失败'))
    yield event('end', { exitCode: 7 })
  })
  const off = store.subscribe(vi.fn())
  const result = run('first')
  await vi.waitFor(() => expect(store.snapshot()[0]).toMatchObject({ status: 'running',
    chunks: [{ sequence: 1, stream: 'stdout', text: '中文半行' }] }))
  off()
  const before = store.snapshot()
  pause.resolve()
  expect(await result).toEqual({ stdout: '中文半行', stderr: '失败', exitCode: 7, truncated: false })
  expect(before[0].chunks).toHaveLength(1)
  expect(store.snapshot()[0]).toMatchObject({ status: 'failed', exitCode: 7,
    chunks: [{ sequence: 1 }, { sequence: 2, stream: 'stderr', text: '失败' }] })
  expect(JSON.stringify(store.snapshot())).not.toContain('private')
  expect(sendSignal).not.toHaveBeenCalled()
})

it('stops only the selected handle, retries failures and waits for the remote end event', async () => {
  const exits = [Promise.withResolvers<number>(), Promise.withResolvers<number>()]
  let index = 0
  const { store, run, sandbox, sendSignal } = fixture(async function* () {
    const id = index++
    yield event('start', { pid: 100 + id })
    yield event('end', { exitCode: await exits[id].promise })
  })
  const a = run('A')
  const b = run('B')
  await vi.waitFor(() => expect(store.snapshot().map(task => task.status)).toEqual(['running', 'running']))
  const id = store.snapshot()[0].id
  expect(await store.stop('A', sandbox, signal)).toBe('stale')
  vi.spyOn(sandbox.commands, 'kill').mockResolvedValueOnce(false)
  expect(await store.stop(id, sandbox, signal)).toBe('failed')
  const stopping = store.stop(id, sandbox, signal)
  expect(await store.stop(id, sandbox, signal)).toBe('busy')
  expect(store.snapshot().map(task => task.status)).toEqual(['stopping', 'running'])
  expect(sendSignal).toHaveBeenCalledExactlyOnceWith({ process: { selector: { case: 'pid', value: 100 } }, signal: 9 }, expect.anything())
  exits[0].resolve(137)
  expect(await stopping).toBe('ok')
  expect((await a).exitCode).toBe(137)
  expect(store.snapshot().map(task => task.status)).toEqual(['stopped', 'running'])
  expect(await store.stop(id, sandbox, signal)).toBe('stale')
  exits[1].resolve(0)
  expect((await b).exitCode).toBe(0)
  expect(store.snapshot()[1].status).toBe('done')
})

it('preserves a natural exit racing a failed stop response', async () => {
  const exit = Promise.withResolvers<void>()
  const killed = Promise.withResolvers<boolean>()
  const { store, run, sandbox } = fixture(async function* () {
    yield event('start', { pid: 8 })
    await exit.promise
    yield event('end', { exitCode: 0 })
  })
  const done = run('race')
  await vi.waitFor(() => expect(store.snapshot()[0].status).toBe('running'))
  vi.spyOn(sandbox.commands, 'kill').mockReturnValueOnce(killed.promise)
  const pending = store.stop(store.snapshot()[0].id, sandbox, signal)
  exit.resolve()
  await done
  expect(store.snapshot()[0].status).toBe('stopping')
  killed.resolve(false)
  expect(await pending).toBe('failed')
  expect(store.snapshot()[0]).toMatchObject({ status: 'done', exitCode: 0 })
})

it('caps SDK and viewer storage during a 64 MiB stream and keeps the failure tail', async () => {
  const { store, run, sandbox } = fixture(async function* () {
    yield event('start', { pid: 3 })
    yield data('stderr', Buffer.from('diagnostic'))
    const block = Buffer.alloc(16384, 65)
    for (let i = 0; i < 4096; i++) yield data('stdout', block)
    yield event('end', { exitCode: 9 })
  })
  const start = vi.spyOn(sandbox.commands, 'run')
  const result = await run('large')
  const handle = await start.mock.results[0].value
  expect(handle.stdout.length + handle.stderr.length).toBe(0)
  expect(result.stdout).toHaveLength(100_000)
  expect(result).toMatchObject({ truncated: true, stderr: '', exitCode: 9 })
  const [view] = store.snapshot()
  expect(view).toMatchObject({ truncated: true, stderrTail: 'diagnostic' })
  expect(view.chunks[0].sequence).toBeGreaterThan(1)
  expect(view.chunks.map(chunk => chunk.text).join('')).toHaveLength(32768)
})

it('bounds tiny fragments and completed history, clearing all output when selection expires', async () => {
  const { store, run, sandbox } = fixture(async function* () {
    yield event('start', { pid: 4 })
    for (let i = 0; i < 300; i++) yield data('stdout', Buffer.from('a'))
    yield event('end', { exitCode: 0 })
  })
  for (let i = 0; i < 5; i++) expect((await run(String(i))).truncated).toBe(false)
  expect(store.snapshot().map(task => task.callId)).toEqual(['2', '3', '4'])
  const [view] = store.snapshot()
  expect(view.chunks).toHaveLength(256)
  expect(view.truncated).toBe(true)
  store.close()
  expect(store.snapshot()).toEqual([])
  expect(await store.stop(view.id, sandbox, signal)).toBe('stale')
})
