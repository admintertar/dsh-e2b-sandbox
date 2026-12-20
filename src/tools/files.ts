import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../runtime.js'
import type { ToolRegistrar } from './types.js'
import { withUploadLock, type UploadLocks } from './locks.js'
import { EMPTY_RESULT, MAX_TEXT_FILE_BYTES, absoluteSandboxPath, requireAgent } from './shared.js'
export function registerFileTools(register: ToolRegistrar, runtime: SandboxRuntime, locks: UploadLocks): void {
  register(defineTool({
    name: 'e2b_read_file',
    description: 'Read a UTF-8 text file from the sandbox selected in this session.',
    parameters: { path: { type: 'string', required: true, description: 'Absolute sandbox path to a regular UTF-8 text file.' } },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { content: { type: 'string', required: true }, truncated: { type: 'boolean', required: true } } },
      render: (_args, value) => [{ type: 'text', text: value.content }],
    },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(args, exec) {
      const sandboxPath = absoluteSandboxPath(args.path)
      return runtime.withSelected(requireAgent(exec), exec.signal, async sandbox => {
        const info = await sandbox.files.getInfo(sandboxPath, { signal: exec.signal })
        if (info.type !== 'file') throw new ToolArgsError(['path must point to a regular file'])
        if (info.size > MAX_TEXT_FILE_BYTES) throw new ToolArgsError([`file exceeds the ${MAX_TEXT_FILE_BYTES} byte text limit`])
        const content = await sandbox.files.read(sandboxPath, { format: 'text', signal: exec.signal })
        return { content, truncated: false }
      })
    },
  }))
  register(defineTool({
    name: 'e2b_write_file',
    description: 'Write a UTF-8 text file in the sandbox selected in this session.',
    parameters: {
      path: { type: 'string', required: true, description: 'Absolute file path inside the sandbox.' },
      content: { type: 'string', required: true, description: 'Complete UTF-8 text content to write.' },
      overwrite: { type: 'boolean', description: 'Explicitly confirm replacing an existing remote file.' },
    },
    output: { schema: EMPTY_RESULT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(args, exec) {
      const sandboxPath = absoluteSandboxPath(args.path)
      return runtime.withSelected(requireAgent(exec), exec.signal, async sandbox => {
        return withUploadLock(locks, sandbox.sandboxId, async () => {
          const exists = await sandbox.files.exists(sandboxPath, { signal: exec.signal })
          if (exists && args.overwrite !== true) {
            return { status: 'conflict', path: sandboxPath, message: 'Review the existing file before retrying with overwrite: true.' }
          }
          await sandbox.files.write(sandboxPath, args.content, { signal: exec.signal })
          return exists ? { status: 'updated', path: sandboxPath, message: '' } : { status: 'created', path: sandboxPath, message: '' }
        })
      })
    },
  }))
}
