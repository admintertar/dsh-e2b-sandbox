import { describe, expect, it } from 'vitest'
import { PtyRuntime, type PtyProvider, type PtyProviderHandle } from '../src/pty-runtime.ts'
import { decodeBytes, decodeFrame, encodeBytes, encodeFrame } from '../src/pty-wire.ts'

class FakePty implements PtyProvider {
  pid = 400
  callbacks = new Map<number, (data: Uint8Array) => void>()
  killed = new Set<number>()
  async create(options: Parameters<PtyProvider['create']>[0]): Promise<PtyProviderHandle> {
    const pid = ++this.pid
    this.callbacks.set(pid, options.onData)
    return { pid, disconnect() {} }
  }
  async connect(pid: number, options: Parameters<PtyProvider['connect']>[1]): Promise<PtyProviderHandle> {
    this.callbacks.set(pid, options.onData)
    return { pid, disconnect() {} }
  }
  async sendInput(pid: number, data: Uint8Array) { this.callbacks.get(pid)?.(data) }
  async resize() {}
  async kill(pid: number) { this.killed.add(pid); return true }
  emit(pid: number, data: Uint8Array) { this.callbacks.get(pid)?.(data) }
}

const target = { sessionId: 'session', sandboxId: 'sandbox', ptyId: 'pty' }

describe('PTY runtime', () => {
  it('retains bytes, supports disconnect and reconnect', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24, cwd: '/workspace' })
    provider.emit(401, new Uint8Array([0, 255, 228, 184, 173]))
    const iterator = runtime.watch(target)[Symbol.asyncIterator]()
    expect((await iterator.next()).value).toMatchObject({ type: 'state', snapshot: { pid: 401 } })
    const frame = (await iterator.next()).value
    expect(frame).toMatchObject({ type: 'data', sequence: 1 })
    expect(Array.from(frame.data)).toEqual([0, 255, 228, 184, 173])
    await runtime.disconnect(target)
    expect(runtime.snapshot(target).state).toBe('disconnected')
    await runtime.reconnect(target)
    expect(runtime.snapshot(target).state).toBe('running')
  })
  it('enforces one input lease and invalidates it on revoke', async () => {
    const runtime = new PtyRuntime(new FakePty())
    await runtime.create(target, { cols: 80, rows: 24 })
    const lease = runtime.requestControl(target, 'user')
    expect(() => runtime.requestControl(target, 'agent')).toThrow(/already controlled/)
    await expect(runtime.sendInput(target, { ...lease, source: 'agent' }, new Uint8Array([1]))).rejects.toThrow(/stale|unauthorized/)
    await runtime.sendInput(target, lease, new Uint8Array([1]))
    runtime.revoke('session', 'sandbox')
    await expect(runtime.sendInput(target, lease, new Uint8Array([2]))).rejects.toThrow(/stale|unauthorized/)
  })
  it('keeps PTYs independent and closes a single record', async () => {
    const provider = new FakePty()
    const runtime = new PtyRuntime(provider)
    await runtime.create(target, { cols: 80, rows: 24 })
    await runtime.create({ ...target, ptyId: 'second' }, { cols: 100, rows: 30 })
    await runtime.resize(target, 120, 32)
    expect(runtime.snapshot(target)).toMatchObject({ cols: 120, rows: 32 })
    expect(await runtime.kill(target)).toBe(true)
    expect(runtime.snapshot({ ...target, ptyId: 'second' }).state).toBe('running')
    await runtime.close(target)
    expect(() => runtime.snapshot(target)).toThrow(/not found/)
  })
})

describe('PTY wire', () => {
  it('round trips arbitrary bytes in base64', () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255])
    expect(Array.from(decodeBytes(encodeBytes(bytes)))).toEqual(Array.from(bytes))
    expect(Array.from(decodeFrame(encodeFrame({ type: 'data', sequence: 1, data: bytes })).data)).toEqual(Array.from(bytes))
  })
  it('rejects malformed frames', () => {
    expect(() => decodeFrame({ type: 'data', sequence: 0, data: 'bad!' })).toThrow()
    expect(() => decodeFrame({ type: 'state', snapshot: { sessionId: 's' } })).toThrow()
  })
})
