/** One-package E2B sandbox plugin for DSH Host and Web Client. */

import type { Context } from '@deepseek-ai/cordis'
import type { CredentialProvider } from '@deepseek-ai/dsh-credentials'
import type { ToolsService } from '@deepseek-ai/dsh-tools'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { WorkingDirectoryService } from '@deepseek-ai/dsh-working-directory'
import type { AgentRegistry } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-settings'
import { SandboxRuntime } from './runtime.js'
import { createWorkspaceUploadState } from './tools/workspace-upload.js'
import { registerTools } from './tools.js'
import { servePanel } from './panel-remote.js'
import { PLUGIN_ID } from './plugin-id.js'
import { readConfig, type Config } from './config.js'

export { Config, readConfig, validateConfig, type ResolvedConfig } from './config.js'

/** Cordis plugin name shown in loader diagnostics. */
export const name = PLUGIN_ID

/** Host services used for settings, tools, credentials, and workspace access. */
export const inject = ['tools', 'settings', 'credentials', 'workingDirectory', 'fs', 'agents']

/**
 * Install the Host runtime and Agent tools.
 * @param ctx - Cordis Host context.
 */
export function apply(ctx: Context, config: Config): void {
  const runtime = new SandboxRuntime(ctx, () => readConfig(config))
  ctx.effect(() => async () => { await runtime.dispose() }, `${PLUGIN_ID}: runtime`)
  const uploads = createWorkspaceUploadState()
  registerTools(ctx, runtime, uploads)
  servePanel(ctx, runtime, uploads.uploadLocks)
  ctx.inject(['settings'], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Per-session E2B sandbox manager and executor. */
    e2bSandbox: SandboxRuntime
    /** Cordis Host services required by the E2B tools. */
    tools: ToolsService
    credentials: CredentialProvider
    fs: FileSystem
    workingDirectory: WorkingDirectoryService
    agents: AgentRegistry
  }
}

export { SandboxRuntime } from './runtime.js'
