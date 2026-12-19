/** Agent tools share the selected sandbox's independent PTY runtime. */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from './runtime.js'
import { encodeBytes } from './pty-wire.js'
import { PLUGIN_ID } from './plugin-id.js'

type Selection = Awaited<ReturnType<SandboxRuntime['ptyForAgent']>>
type PtySnapshot = ReturnType<Selection['pty']['snapshot']>
const identity = {
  sandbox_id: { type: 'string' as const, required: true as const },
  selection_id: { type: 'string' as const, required: true as const },
  pty_id: { type: 'string' as const, required: true as const },
}
const dimensions = {
  cols: { type: 'integer' as const, required: true as const },
  rows: { type: 'integer' as const, required: true as const },
}
const output = {
  schema: { type: 'json' as const },
  render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: JSON.stringify(value) }],
}

function target(selected: Selection, args: { sandbox_id: string; selection_id: string; pty_id: string }) {
  if (!selected.check() || selected.sandboxId !== args.sandbox_id || selected.selectionId !== args.selection_id) {
    throw new ToolArgsError(['PTY selection has changed. List the current terminals before retrying.'])
  }
  return { sessionId: selected.sessionId, sandboxId: selected.sandboxId, ptyId: args.pty_id }
}

function snapshot(value: PtySnapshot) {
  return {
    sandbox_id: value.sandboxId,
    pty_id: value.ptyId,
    cols: value.cols,
    rows: value.rows,
    state: value.state,
    controller: value.controller,
    sequence: value.sequence,
    output_truncated: value.outputTruncated,
    connected: value.connected,
    created_at: value.createdAt,
    updated_at: value.updatedAt,
    ...(value.cwd === undefined ? {} : { cwd: value.cwd }),
    ...(value.exitCode === undefined ? {} : { exit_code: value.exitCode }),
  }
}

/** Tools inherit DSH Agent authorization and never accept a process PID. */
export function registerPtyAgentTools(ctx: Context, runtime: SandboxRuntime): void {
  const registrations: Array<() => void> = []
  const register = (tool: ReturnType<typeof defineTool>): void => {
    registrations.push(ctx.tools.register({
      ...tool,
      async execute(args, exec) {
        if (!exec.agent) throw new ToolContextUnavailableError('E2B PTY tools require a calling Agent')
        const selected = await runtime.ptyForAgent(exec.agent, exec.signal)
        try { return await tool.execute(args, { ...exec, signal: selected.signal }) }
        catch (error) {
          if (error instanceof ToolArgsError) throw error
          throw selected.redact(error)
        }
      },
    }))
  }
  const selection = (exec: ToolRunContext) => runtime.ptyForAgent(exec.agent!, exec.signal)

  register(defineTool({
    name: 'e2b_pty_open',
    description: 'Open an interactive PTY in the selected running sandbox. Returns an opaque PTY ID and selection ID for subsequent PTY tools.',
    parameters: { ...dimensions, cwd: { type: 'string' } },
    output,
    host: 'independent',
    async execute(args, exec) {
      const selected = await selection(exec)
      const terminal = await selected.pty.create({ sessionId: selected.sessionId, sandboxId: selected.sandboxId }, {
        cols: args.cols, rows: args.rows, cwd: args.cwd, signal: selected.signal,
      })
      if (!selected.check()) throw new Error('PTY selection has changed')
      return { ...snapshot(terminal), selection_id: selected.selectionId }
    },
  }))
  register(defineTool({
    name: 'e2b_pty_list',
    description: 'List this session’s terminals in the selected sandbox, including their input controller and connection state.',
    parameters: {},
    output,
    host: 'independent',
    async execute(_args, exec) {
      const selected = await selection(exec)
      return { sandbox_id: selected.sandboxId, selection_id: selected.selectionId,
        terminals: selected.pty.list(selected.sessionId, selected.sandboxId).map(snapshot) }
    },
  }))
  register(defineTool({
    name: 'e2b_pty_output',
    description: 'Read currently available PTY output as complete Base64 byte chunks. Continue with the returned cursor_sequence and cursor_offset to avoid replaying bytes.',
    parameters: {
      ...identity,
      cursor_sequence: { type: 'integer' },
      cursor_offset: { type: 'integer' },
    },
    output,
    host: 'independent',
    async execute(args, exec) {
      const selected = await selection(exec)
      const selectedTarget = target(selected, args)
      const read = selected.pty.readOutput(selectedTarget, { sequence: args.cursor_sequence ?? 0, offset: args.cursor_offset ?? 0 })
      const terminal = selected.pty.snapshot(selectedTarget)
      return {
        pty_id: args.pty_id,
        chunks: read.chunks.map(chunk => ({ sequence: chunk.sequence, offset: chunk.offset, data: encodeBytes(chunk.data) })),
        cursor_sequence: read.cursor.sequence, cursor_offset: read.cursor.offset, more: read.more, truncated: read.truncated,
        state: terminal.state, controller: terminal.controller,
      }
    },
  }))
  register(defineTool({
    name: 'e2b_pty_input',
    description: 'Send UTF-8 input to an Agent-controlled PTY. Include a newline to submit a command, or U+0003 for Ctrl+C. User takeover suspends Agent input until the user returns control.',
    parameters: { ...identity, input: { type: 'string', required: true } },
    output,
    host: 'independent',
    async execute(args, exec) {
      const selected = await selection(exec)
      const selectedTarget = target(selected, args)
      const data = new TextEncoder().encode(args.input)
      await selected.pty.sendAgentInput(selectedTarget, data, selected.signal)
      return { pty_id: args.pty_id, bytes: data.byteLength }
    },
  }))
  register(defineTool({
    name: 'e2b_pty_resize',
    description: 'Resize an Agent-controlled PTY using its current input lease.',
    parameters: { ...identity, ...dimensions },
    output,
    host: 'independent',
    async execute(args, exec) {
      const selected = await selection(exec)
      return snapshot(await selected.pty.resizeAsAgent(target(selected, args), args.cols, args.rows, selected.signal))
    },
  }))
  register(defineTool({
    name: 'e2b_pty_close',
    description: 'Close one Agent-controlled PTY in the selected sandbox. The sandbox and its other terminals continue running.',
    parameters: identity,
    output,
    host: 'independent',
    async execute(args, exec) {
      const selected = await selection(exec)
      const selectedTarget = target(selected, args)
      if (selected.pty.snapshot(selectedTarget).controller !== 'agent') throw new Error('PTY input is controlled by the user')
      return selected.pty.close(selectedTarget, selected.signal)
    },
  }))
  ctx.effect(() => () => { for (const dispose of registrations.reverse()) dispose() }, PLUGIN_ID + ': PTY Agent tools')
}
