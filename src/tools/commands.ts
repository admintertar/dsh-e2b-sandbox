import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { posix } from 'node:path'
import type { SandboxRuntime } from '../runtime.js'
import type { ToolRegistrar } from './types.js'
import { MAX_COMMAND_OUTPUT_CHARS, requireAgent } from './shared.js'
import { taskSchema } from './background-tasks.js'
export function registerCommandTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_run_command',
    description: 'Run a shell command in the selected sandbox. For long builds, servers or interactive input, set background=true to return a taskRef immediately and use e2b_background_task.',
    parameters: {
      command: { type: 'string', required: true, description: 'Shell command to run inside the selected sandbox.' },
      cwd: { type: 'string', description: 'Optional absolute working directory inside the sandbox.' },
      background: { type: 'boolean', description: 'Start a managed background command. Defaults to false.' },
      stdin: { type: 'boolean', description: 'Background only. Keep standard input open for sendStdin. Defaults to false.' },
      task_timeout_ms: { type: 'integer', description: 'Background process deadline in milliseconds. 0 (default) runs until stopped, exited or the sandbox expires. Does not extend sandbox lifetime.' },
    },
    output: {
      schema: { oneOf: [{
        type: 'object', additionalProperties: false,
        properties: {
          exitCode: { type: 'integer', required: true },
          stdout: { type: 'string', required: true },
          stderr: { type: 'string', required: true },
          truncated: { type: 'boolean', required: true },
        },
      }, taskSchema] },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    host: 'independent',
    timeoutMs: 120_000,
    async execute(args, exec) {
      if (args.cwd !== undefined && !posix.isAbsolute(args.cwd)) throw new ToolArgsError(['cwd must be an absolute path inside the sandbox'])
      if (args.background === true) {
        const result = await runtime.tasks.start(String(requireAgent(exec).session.id), {
          command: args.command, cwd: args.cwd, stdin: args.stdin, taskTimeoutMs: args.task_timeout_ms,
        }, exec.signal)
        return result.task
      }
      if (args.stdin !== undefined || args.task_timeout_ms !== undefined) {
        throw new ToolArgsError(['stdin and task_timeout_ms require background=true'])
      }
      const result = await runtime.run(requireAgent(exec), args.command, args.cwd, exec.signal)
      const stdout = result.stdout.slice(0, MAX_COMMAND_OUTPUT_CHARS)
      const remaining = Math.max(0, MAX_COMMAND_OUTPUT_CHARS - stdout.length)
      const stderr = result.stderr.slice(0, remaining)
      return { exitCode: result.exitCode, stdout, stderr, truncated: stdout.length < result.stdout.length || stderr.length < result.stderr.length }
    },
  }))
}
