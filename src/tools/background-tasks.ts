import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../runtime.js'
import { requireAgent } from './shared.js'
import type { ToolRegistrar } from './types.js'

const requiredString = { type: 'string', required: true } as const
const requiredNumber = { type: 'integer', required: true } as const
const requiredBoolean = { type: 'boolean', required: true } as const

/** The foreground tool keeps its original four fields. Its opt-in background variant returns this reference. */
export const taskSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    taskRef: requiredString, sandboxId: requiredString, pid: { type: 'integer' }, kind: requiredString,
    command: requiredString, cwd: { type: 'string' }, status: requiredString, startedAt: requiredNumber,
    endedAt: { type: 'integer' }, elapsedMs: requiredNumber, exitCode: { type: 'integer' },
    stdinEnabled: requiredBoolean, taskTimeoutMs: requiredNumber, sandboxEndAt: requiredString,
    historyGap: requiredBoolean, message: { type: 'string' },
  },
} as const

const listSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    tasks: { type: 'array', required: true, items: taskSchema },
    issues: { type: 'array', required: true, items: {
      type: 'object', additionalProperties: false, properties: { reason: requiredString, taskId: { type: 'string' } },
    } },
  },
} as const

const actionSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    task: { ...taskSchema, required: true },
    waitTimedOut: { type: 'boolean' },
    output: {
      type: 'object', additionalProperties: false,
      properties: {
        taskRef: requiredString, nextSequence: requiredNumber, historyGap: requiredBoolean,
        stdout: requiredString, stderr: requiredString, ended: requiredBoolean,
      },
    },
    cleanup: {
      type: 'object', additionalProperties: false,
      properties: {
        portsVerified: requiredBoolean,
        ports: { type: 'array', required: true, items: {
          type: 'object', additionalProperties: false, properties: { port: requiredNumber, state: requiredString },
        } },
        others: { type: 'array', required: true, items: {
          type: 'object', additionalProperties: false, properties: { taskRef: requiredString, status: requiredString },
        } },
      },
    },
  },
} as const

export function registerBackgroundTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_background_task',
    description: 'Manage background commands in the selected sandbox of this session. List tasks, connect for output, wait for exit, sendStdin to an enabled task, or kill one verified task and check its ports and peers. After Host restart, first reconnect to the same sandbox.',
    parameters: {
      action: { type: 'string', required: true, enum: ['list', 'connect', 'wait', 'sendStdin', 'kill'] },
      task_ref: { type: 'string', description: 'The opaque taskRef from e2b_run_command or list. Required except for list.' },
      data: { type: 'string', description: 'sendStdin only. Up to 16384 UTF-8 bytes. Include a newline if the program needs it.' },
      wait_timeout_ms: { type: 'integer', description: 'wait only. 0–25000 ms, default 10000. Expiry ends this wait only.' },
    },
    output: { schema: { oneOf: [listSchema, actionSchema] }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 45_000,
    async execute(args, exec) {
      const sessionId = String(requireAgent(exec).session.id)
      if (args.action === 'list') return runtime.tasks.list(sessionId, exec.signal)
      if (!args.task_ref) throw new ToolArgsError(['task_ref is required for this action'])
      if (args.action === 'sendStdin' && args.data === undefined) throw new ToolArgsError(['sendStdin requires data'])
      if (args.action !== 'sendStdin' && args.data !== undefined) throw new ToolArgsError(['data is only valid for sendStdin'])
      if (args.action !== 'wait' && args.wait_timeout_ms !== undefined) throw new ToolArgsError(['wait_timeout_ms is only valid for wait'])
      return runtime.tasks.manage(sessionId, args.task_ref, args.action, args.data ?? '', args.wait_timeout_ms ?? 10_000, exec.signal)
    },
  }))
}
