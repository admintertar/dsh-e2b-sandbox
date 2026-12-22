/** Register feature-specific E2B tools and dispose their shared Host state. */
import type { Context } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'
import type { SandboxRuntime } from './runtime.js'
import { PLUGIN_ID } from './plugin-id.js'
import type { ToolRegistrar } from './tools/types.js'
import { registerSandboxTools } from './tools/sandbox.js'
import { registerCommandTools } from './tools/commands.js'
import { registerBackgroundTools } from './tools/background-tasks.js'
import { registerFileTools } from './tools/files.js'
import { createWorkspaceUploadState, registerWorkspaceUploadTools } from './tools/workspace-upload.js'
import { trackTool } from './tools/tracking.js'

export function registerTools(ctx: Context, runtime: SandboxRuntime): void {
  const state = createWorkspaceUploadState()
  const registrations: Array<() => void> = []
  const register: ToolRegistrar = tool => {
    registrations.push(ctx.tools.register({
      ...tool,
      execute: (args, exec) => {
        const execution = { ...exec, callId: exec.callId ?? randomUUID() }
        return trackTool(runtime, tool.name, args, execution, () => tool.execute(args, execution))
      },
    }))
  }
  registerSandboxTools(register, runtime)
  registerCommandTools(register, runtime)
  registerBackgroundTools(register, runtime)
  registerFileTools(register, runtime, state.uploadLocks)
  registerWorkspaceUploadTools(register, runtime, state, ctx)
  ctx.effect(() => () => {
    for (const dispose of registrations.reverse()) dispose()
    state.pendingScans.clear()
  }, PLUGIN_ID + ': agent tools')
}
