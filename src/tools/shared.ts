import { ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import { posix } from 'node:path'
import type { SandboxView } from '../runtime.js'

export const RESULT_OBJECT = { type: 'json' as const }
export const EMPTY_RESULT = { type: 'json' as const }
export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024
export const MAX_COMMAND_OUTPUT_CHARS = 100_000

export function requireAgent(exec: ToolRunContext) {
  if (exec.agent === undefined) throw new ToolContextUnavailableError('E2B tools require a calling Agent')
  return exec.agent
}

export function absoluteSandboxPath(path: string): string {
  if (!posix.isAbsolute(path) || path.includes('\u0000')) throw new ToolArgsError(['path must be an absolute path inside the sandbox'])
  const normalized = posix.resolve('/', path)
  if (normalized !== path.replace(/\/+$/u, '') && normalized !== '/') {
    throw new ToolArgsError(['path must be normalized and must not contain traversal segments'])
  }
  return normalized
}

export function sandboxView(value: SandboxView) {
  return {
    sandboxId: value.sandboxId, templateId: value.templateId, state: value.state, endAt: value.endAt,
    ...(value.cpuCount === undefined ? {} : { cpuCount: value.cpuCount }),
    ...(value.memoryMB === undefined ? {} : { memoryMB: value.memoryMB }),
    ...(value.network === undefined ? {} : { network: value.network }),
    ...(value.volumeMounts === undefined ? {} : { volumeMounts: value.volumeMounts.map(({ name, path }) => ({ name, path })) }),
  }
}
