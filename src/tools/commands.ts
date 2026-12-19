import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { posix } from 'node:path'
import type { SandboxRuntime } from '../runtime.js'
import type { ToolRegistrar } from './types.js'
import { MAX_COMMAND_OUTPUT_CHARS, requireAgent } from './shared.js'
export function registerCommandTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_run_command',
    description: 'Run a shell command in the sandbox selected in this session.',
    parameters: {
      command: { type: 'string', required: true, description: 'Shell command to run inside the selected sandbox.' },
      cwd: { type: 'string', description: 'Optional absolute working directory inside the sandbox.' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          exitCode: { type: 'integer', required: true },
          stdout: { type: 'string', required: true },
          stderr: { type: 'string', required: true },
          truncated: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    host: 'independent',
    timeoutMs: 120_000,
    async execute(args, exec) {
      if (args.cwd !== undefined && !posix.isAbsolute(args.cwd)) throw new ToolArgsError(['cwd must be an absolute path inside the sandbox'])
      const result = await runtime.run(requireAgent(exec), args.command, args.cwd, exec.signal)
      const stdout = result.stdout.slice(0, MAX_COMMAND_OUTPUT_CHARS)
      const remaining = Math.max(0, MAX_COMMAND_OUTPUT_CHARS - stdout.length)
      const stderr = result.stderr.slice(0, remaining)
      return { exitCode: result.exitCode, stdout, stderr, truncated: stdout.length < result.stdout.length || stderr.length < result.stderr.length }
    },
  }))
}
