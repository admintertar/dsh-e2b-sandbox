import { expect, it, vi } from 'vitest'
import { PtyPool } from '../src/runtime/pty-pool.js'

function fixture() {
  const data: ((bytes: Uint8Array) => void)[] = []
  const calls = { input: [] as Uint8Array[], resize: [] as { cols: number; rows: number }[], kill: 0, disconnect: 0 }
  const sandbox = {
    pty: {
      async create(options: { onData(bytes: Uint8Array): void }) { data.push(options.onData); return { pid: 42, async disconnect() { calls.disconnect += 1 } } },
      async connect(_pid: number, options: { onData(bytes: Uint8Array): void }) { data.push(options.onData); return { pid: 42, async disconnect() { calls.disconnect += 1 } } },
      async sendInput(_pid: number, bytes: Uint8Array) { calls.input.push(bytes) },
      async resize(_pid: number, size: { cols: number; rows: number }) { calls.resize.push(size) },
      async kill() { calls.kill += 1; return true },
    },
    commands: { async list() { return [{ pid: 42, cwd: '/workspace' }] } },
  }
  const resolve = vi.fn(async () => ({ sandbox, connection: 'connection', info: { sandboxId: 'sandbox', selectionId: 'selection', state: 'running' } }))
  return { pool: new PtyPool(resolve), data, calls, resolve }
}

it('keeps PTY tabs independent and serializes input while preserving bytes', async () => {
  const { pool, data, calls } = fixture()
  const first = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, new AbortController().signal)
  const second = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, new AbortController().signal)
  expect(first.ptyId).not.toBe(second.ptyId)
  data[0](Uint8Array.from([0xe4, 0xbd, 0xa0, 0x1b]))
  const lease = await pool.acquireInput('session', first.ptyId, 'user', false, new AbortController().signal)
  await expect(pool.acquireInput('session', first.ptyId, 'agent', false, new AbortController().signal)).rejects.toThrow('another')
  expect(await pool.sendInput('session', first.ptyId, lease.token, Uint8Array.from([0, 255]), new AbortController().signal)).toBe('ok')
  expect(calls.input).toEqual([Uint8Array.from([0, 255])])
  expect(calls.kill).toBe(0)
  expect((await pool.list('session', new AbortController().signal)).map(item => item.ptyId)).toEqual([first.ptyId, second.ptyId])
})

it('disconnects observation without killing and rejects a changed selection', async () => {
  const { pool, calls, resolve } = fixture()
  const descriptor = await pool.create('session', 'sandbox', 'selection', '/workspace', 80, 24, new AbortController().signal)
  const controller = new AbortController()
  const stream = pool.watch('session', descriptor.ptyId, controller.signal)[Symbol.asyncIterator]()
  await stream.next()
  controller.abort()
  await stream.return?.()
  expect(calls.kill).toBe(0)
  resolve.mockImplementationOnce(async () => ({ sandbox: {}, connection: 'connection', info: { sandboxId: 'sandbox', selectionId: 'other', state: 'running' } }))
  await expect(pool.connect('session', descriptor.ptyId, new AbortController().signal)).rejects.toThrow('selection changed')
})
