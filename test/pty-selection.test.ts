import { once } from 'node:events'
import { createServer } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { expect, it, vi } from 'vitest'
import { SandboxRuntime } from '../src/runtime.ts'
import type { PtyProvider } from '../src/pty-runtime.ts'

async function fixture() {
  const states = new Map([['A', 'running'], ['B', 'running']])
  const pending: (() => void)[] = []
  const service = { key: 'pty-selection-key', delayNextInfo: false }
  const api = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json')
    const path = req.url!.split('?')[0]
    const sandboxId = path.split('/').find(segment => segment === 'A' || segment === 'B') ?? 'A'
    if (req.method === 'GET' && service.delayNextInfo) {
      service.delayNextInfo = false
      pending.push(() => res.writeHead(404).end(JSON.stringify({ message: 'not found' })))
      return
    }
    if (path.endsWith('/pause')) states.set(sandboxId, 'paused')
    if (path.endsWith('/connect')) states.set(sandboxId, 'running')
    res.end(JSON.stringify({
      sandboxID: sandboxId, templateID: 'base', state: states.get(sandboxId), envdVersion: '0.5.7',
      startedAt: new Date().toISOString(), endAt: new Date(Date.now() + 300_000).toISOString(),
    }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const address = api.address()
  if (!address || typeof address === 'string') throw new Error('Missing test address')
  const ctx = new Context()
  ctx.provide('credentials', { resolve: async () => service.key ? { value: service.key } : undefined } as never)
  const runtime = new SandboxRuntime(ctx, () => ({
    apiUrl: 'http://127.0.0.1:' + address.port, domain: 'mock.test', apiKeyRef: 'E2B_TEST_KEY', template: 'base', timeoutMs: 300_000,
  }))
  const signal = new AbortController().signal
  const agent = (id: string) => ({ session: { id } }) as Agent
  return {
    runtime, ctx, signal, service, pending, agent,
    async dispose() {
      await runtime.dispose()
      api.close()
      api.closeAllConnections()
    },
  }
}

function provider() {
  const disconnect = vi.fn(async () => undefined)
  const pty: PtyProvider = {
    create: async () => ({ pid: 401, disconnect }),
    connect: async pid => ({ pid, disconnect }),
    sendInput: async () => undefined,
    resize: async () => undefined,
    kill: async () => true,
  }
  return { pty, disconnect }
}

it('returns a live Agent PTY context and retains A through A → B → A with a new selection', async () => {
  const f = await fixture()
  try {
    const first = f.agent('first')
    await f.runtime.connect(first, 'A', f.signal)
    const a = await f.runtime.ptyForAgent(first, f.signal)
    expect(a.check()).toBe(true)
    expect(a.redact(new Error(f.service.key)).message).toContain('[redacted]')
    const fake = provider()
    const terminal = await a.pty.create({ sessionId: 'first', sandboxId: 'A', ptyId: 'terminal' }, { cols: 80, rows: 24, cwd: '/kept' }, fake.pty)
    const lease = a.pty.requestControl(terminal, 'user')

    await f.runtime.connect(first, 'B', f.signal)
    expect(a.check()).toBe(false)
    expect(a.signal.aborted).toBe(true)
    await expect(a.pty.sendInput(terminal, lease, new Uint8Array([1]))).rejects.toThrow()

    await f.runtime.connect(first, 'A', f.signal)
    const restored = await f.runtime.ptyForAgent(first, f.signal)
    expect(restored.selectionId).not.toBe(a.selectionId)
    expect(restored.pty).toBe(a.pty)
    expect(restored.pty.list('first', 'A')).toMatchObject([{ pid: 401, cwd: '/kept', state: 'disconnected' }])
    await restored.pty.reconnect(terminal, {}, fake.pty)
    expect(restored.pty.snapshot(terminal).state).toBe('running')
  } finally { await f.dispose() }
})

it('pause and resume rotate the SDK handle and the selection lifetime while retaining the remote PTY', async () => {
  const f = await fixture()
  try {
    const agent = f.agent('first')
    await f.runtime.connect(agent, 'A', f.signal)
    const initial = await f.runtime.ptyForAgent(agent, f.signal)
    const originalSandbox = await f.runtime.selected(agent, f.signal)
    const fake = provider()
    const terminal = await initial.pty.create({ sessionId: 'first', sandboxId: 'A' }, { cols: 80, rows: 24 }, fake.pty)

    await f.runtime.pause(agent, f.signal)
    expect(initial.signal.aborted).toBe(true)
    expect(initial.check()).toBe(false)
    await expect(f.runtime.ptyForAgent(agent, f.signal)).rejects.toThrow(/must be running/)
    await f.runtime.resume(agent, f.signal)
    expect(await f.runtime.selected(agent, f.signal)).not.toBe(originalSandbox)
    const resumed = await f.runtime.ptyForAgent(agent, f.signal)
    expect(resumed.check()).toBe(true)
    expect(resumed.pty).toBe(initial.pty)
    expect(resumed.pty.snapshot(terminal).state).toBe('disconnected')
    await resumed.pty.reconnect(terminal, {}, fake.pty)
    expect(resumed.pty.snapshot(terminal).state).toBe('running')
  } finally { await f.dispose() }
})

it('a stale getInfo 404 cannot clear a newer selection or its PTY pool', async () => {
  const f = await fixture()
  try {
    const agent = f.agent('first')
    await f.runtime.connect(agent, 'A', f.signal)
    const original = await f.runtime.ptyForAgent(agent, f.signal)
    const fake = provider()
    const terminal = await original.pty.create({ sessionId: 'first', sandboxId: 'A' }, { cols: 80, rows: 24 }, fake.pty)
    f.service.delayNextInfo = true
    const stale = f.runtime.getInfo('A', f.signal).catch(error => error)
    await vi.waitFor(() => expect(f.pending).toHaveLength(1))

    await f.runtime.connect(agent, 'A', f.signal)
    const current = await f.runtime.ptyForAgent(agent, f.signal)
    expect(current.pty).toBe(original.pty)
    f.pending.shift()!()
    expect(await stale).toBeInstanceOf(Error)
    expect(current.check()).toBe(true)
    expect(current.pty.snapshot(terminal).pid).toBe(401)
    await current.pty.reconnect(terminal, {}, fake.pty)
  } finally { await f.dispose() }
})

it('session disposal clears all of that session’s old sandbox PTYs and preserves another session', async () => {
  const f = await fixture()
  try {
    const first = f.agent('first')
    const other = f.agent('other')
    const fake = provider()
    await f.runtime.connect(first, 'A', f.signal)
    const a = await f.runtime.ptyForAgent(first, f.signal)
    await a.pty.create({ sessionId: 'first', sandboxId: 'A' }, { cols: 80, rows: 24 }, fake.pty)
    await f.runtime.connect(first, 'B', f.signal)
    const b = await f.runtime.ptyForAgent(first, f.signal)
    await b.pty.create({ sessionId: 'first', sandboxId: 'B' }, { cols: 80, rows: 24 }, fake.pty)
    await f.runtime.connect(other, 'A', f.signal)
    const separate = await f.runtime.ptyForAgent(other, f.signal)
    await separate.pty.create({ sessionId: 'other', sandboxId: 'A' }, { cols: 80, rows: 24 }, fake.pty)
    expect(separate.pty).not.toBe(a.pty)

    f.ctx.emit('session/disposed', first.session)
    await vi.waitFor(() => expect(a.pty.list()).toEqual([]))
    expect(b.pty.list()).toEqual([])
    expect(separate.check()).toBe(true)
    expect(separate.pty.list()).toHaveLength(1)
  } finally { await f.dispose() }
})

it('credential revocation clears old sandbox pools and invalidates captured Agent contexts', async () => {
  const f = await fixture()
  try {
    const agent = f.agent('first')
    const fake = provider()
    await f.runtime.connect(agent, 'A', f.signal)
    const a = await f.runtime.ptyForAgent(agent, f.signal)
    await a.pty.create({ sessionId: 'first', sandboxId: 'A' }, { cols: 80, rows: 24 }, fake.pty)
    await f.runtime.connect(agent, 'B', f.signal)
    const b = await f.runtime.ptyForAgent(agent, f.signal)
    await b.pty.create({ sessionId: 'first', sandboxId: 'B' }, { cols: 80, rows: 24 }, fake.pty)

    f.service.key = ''
    f.ctx.emit('credentials/reference-updated', 'E2B_TEST_KEY' as never)
    await vi.waitFor(() => expect(f.runtime.panel.snapshot('first').sandbox).toBeNull())
    expect(a.pty.list()).toEqual([])
    expect(b.pty.list()).toEqual([])
    expect(b.signal.aborted).toBe(true)
    expect(b.check()).toBe(false)
  } finally { await f.dispose() }
})

it('switching a selection detaches pending PTY creation before its late PID can become active', async () => {
  const f = await fixture()
  try {
    const agent = f.agent('first')
    await f.runtime.connect(agent, 'A', f.signal)
    const a = await f.runtime.ptyForAgent(agent, f.signal)
    const fake = provider()
    let finish!: (value: { pid: number; disconnect: () => Promise<void> }) => void
    const waiting = new Promise<{ pid: number; disconnect: () => Promise<void> }>(resolve => { finish = resolve })
    const pending = a.pty.create({ sessionId: 'first', sandboxId: 'A', ptyId: 'pending' }, { cols: 80, rows: 24, signal: a.signal }, { ...fake.pty, create: () => waiting })
    const rejected = expect(pending).rejects.toThrow()
    expect(a.pty.list()).toMatchObject([{ state: 'connecting', connected: false }])

    await f.runtime.connect(agent, 'B', f.signal)
    finish({ pid: 401, disconnect: fake.disconnect })
    await rejected
    await vi.waitFor(() => expect(a.pty.list()).toMatchObject([{ state: 'disconnected', controller: 'none', connected: false }]))
    await f.runtime.connect(agent, 'A', f.signal)
    const restored = await f.runtime.ptyForAgent(agent, f.signal)
    expect(restored.pty.snapshot({ sessionId: 'first', sandboxId: 'A', ptyId: 'pending' }).pid).toBe(401)
  } finally { await f.dispose() }
})

it('short Remote request cancellation does not invalidate the current selection lifetime', async () => {
  const f = await fixture()
  try {
    const agent = f.agent('first')
    await f.runtime.connect(agent, 'A', f.signal)
    const selectionId = f.runtime.panel.snapshot('first').sandbox!.selectionId!
    const request = new AbortController()
    const selected = await f.runtime.ptySelection('first', 'A', selectionId, request.signal)
    expect(selected?.check()).toBe(true)
    request.abort()
    expect(selected?.signal.aborted).toBe(false)
    expect(selected?.check()).toBe(true)
    await f.runtime.connect(agent, 'B', f.signal)
    expect(selected?.signal.aborted).toBe(true)
    expect(selected?.check()).toBe(false)
  } finally { await f.dispose() }
})
