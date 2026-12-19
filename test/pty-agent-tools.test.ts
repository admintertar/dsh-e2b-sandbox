import { describe, expect, it, vi } from 'vitest'
import { PtyRuntime, type PtyProvider } from '../src/pty-runtime.ts'
import { registerPtyAgentTools } from '../src/pty-agent-tools.ts'
import { decodeBytes } from '../src/pty-wire.ts'

describe('Agent PTY tools', () => {
  it('returns opaque PTY identities and round-trips output cursors across partial byte chunks', async () => {
    let output: ((data: Uint8Array) => void) | undefined
    const provider: PtyProvider = {
      async create(options) { output = options.onData; return { pid: 414, disconnect() {} } },
      async connect(pid) { return { pid, disconnect() {} } },
      async sendInput() {},
      async resize() {},
      async kill() { return true },
    }
    const pty = new PtyRuntime(provider)
    const lifetime = new AbortController()
    const selection = {
      sessionId: 'session-a', sandboxId: 'sandbox-a', selectionId: 'selection-a', pty,
      signal: lifetime.signal, check: () => !lifetime.signal.aborted,
      redact: (error: unknown) => error instanceof Error ? error : new Error(String(error)),
    }
    const runtime = { ptyForAgent: vi.fn(async () => selection) }
    const tools = new Map<string, { execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }>()
    const ctx = {
      tools: { register(tool: { name: string; execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }) {
        tools.set(tool.name, tool)
        return () => tools.delete(tool.name)
      } },
      effect() { return () => undefined },
    }
    registerPtyAgentTools(ctx as never, runtime as never)
    const exec = { agent: { session: { id: 'session-a' } }, signal: new AbortController().signal }
    const invoke = (name: string, args: Record<string, unknown>) => {
      const tool = tools.get(name)
      if (!tool) throw new Error('Missing tool ' + name)
      return tool.execute(args, exec)
    }

    const opened = await invoke('e2b_pty_open', { cols: 80, rows: 24, cwd: '/workspace' }) as { pty_id: string; selection_id: string }
    expect(opened).toMatchObject({ pty_id: expect.any(String), selection_id: 'selection-a' })
    const bytes = Uint8Array.from({ length: 40_000 }, (_, index) => index % 256)
    output!(bytes)
    const identity = { pty_id: opened.pty_id, sandbox_id: 'sandbox-a', selection_id: 'selection-a' }
    const first = await invoke('e2b_pty_output', identity) as {
      chunks: { data: string }[]; cursor_sequence: number; cursor_offset: number; more: boolean
    }
    expect(first).toMatchObject({ cursor_sequence: 1, cursor_offset: 32_768, more: true })
    const second = await invoke('e2b_pty_output', { ...identity, cursor_sequence: first.cursor_sequence, cursor_offset: first.cursor_offset }) as {
      chunks: { data: string }[]; cursor_sequence: number; cursor_offset: number; more: boolean
    }
    expect(second).toMatchObject({ cursor_sequence: 2, cursor_offset: 0, more: false })
    const received = [...first.chunks, ...second.chunks].flatMap(chunk => Array.from(decodeBytes(chunk.data)))
    expect(received).toEqual(Array.from(bytes))
    const repeated = await invoke('e2b_pty_output', {
      ...identity, cursor_sequence: second.cursor_sequence, cursor_offset: second.cursor_offset,
    })
    expect(repeated).toMatchObject({ chunks: [], more: false })
    await pty.dispose()
  })

  it('rejects a PTY ID from an older sandbox selection before reading output', async () => {
    const pty = new PtyRuntime({
      async create() { return { pid: 415 } }, async connect(pid) { return { pid } },
      async sendInput() {}, async resize() {}, async kill() { return true },
    })
    const context = { sessionId: 's', sandboxId: 'b', selectionId: 'current', pty, signal: new AbortController().signal,
      check: () => true, redact: (error: unknown) => error as Error }
    const tool = new Map<string, { execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }>()
    registerPtyAgentTools({
      tools: { register(value: { name: string; execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }) { tool.set(value.name, value); return () => undefined } },
      effect() { return () => undefined },
    } as never, { ptyForAgent: async () => context } as never)
    await pty.create({ sessionId: 's', sandboxId: 'b', ptyId: 'old' }, { cols: 80, rows: 24 })
    await expect(tool.get('e2b_pty_output')!.execute({ sandbox_id: 'b', selection_id: 'old', pty_id: 'old' }, {
      agent: { session: { id: 's' } }, signal: new AbortController().signal,
    })).rejects.toThrow(/selection has changed/)
    await pty.dispose()
  })
})
