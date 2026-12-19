/** One-package E2B sandbox plugin for DSH Host and Web Client. */

import type { Context, Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { CredentialProvider } from '@deepseek-ai/dsh-credentials'
import type { ToolsService } from '@deepseek-ai/dsh-tools'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { WorkingDirectoryService } from '@deepseek-ai/dsh-working-directory'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-settings'
import { SandboxRuntime } from './runtime.js'
import { registerTools } from './tools.js'
import { servePanel } from './panel-remote.js'
import { serveFiles } from './files-remote.js'
import { servePty } from './pty-remote.js'
import { registerPtyAgentTools } from './pty-agent-tools.js'
import { PLUGIN_ID } from './plugin-id.js'
import { credentialRefs } from './credential-refs.js'

/** Cordis plugin name shown in loader diagnostics. */
export const name = PLUGIN_ID

/** Host services used for settings, tools, credentials, and workspace access. */
export const inject = ['tools', 'settings', 'credentials', 'workingDirectory', 'fs']

/** Persistent E2B settings resolved by DSH. */
export interface Config {
  /** Select one complete profile, including its credential reference. */
  provider: Volatile<string>
  customApiUrl: Volatile<string>
  customDomain: Volatile<string>
  customTemplate: Volatile<string>
  customTimeoutMs: Volatile<number>
  customOnTimeout?: Volatile<'kill' | 'pause'>
  customAutoResume?: Volatile<boolean>
  customApiKeyRef: Volatile<string | undefined>
  /** Selected API base URL. */
  apiUrl: Volatile<string>
  /** Sandbox service domain used to resolve sandbox hosts. */
  domain: Volatile<string>
  /** Template used when the Agent creates a sandbox. */
  template: Volatile<string>
  /** Default sandbox timeout in milliseconds. */
  timeoutMs: Volatile<number>
  /** Action taken when a sandbox reaches its timeout. */
  onTimeout?: Volatile<'kill' | 'pause'>
  /** Resume a paused sandbox when a request reaches it. */
  autoResume?: Volatile<boolean>
  /** An explicit override distinguishes saved settings from implicit pre-upgrade defaults. */
  apiKeyRef: Volatile<string | undefined>
}

/** Plain JSON input accepted by the Loader before volatile references are made. */
interface ConfigInput {
  provider?: string
  customApiUrl?: string
  customDomain?: string
  customTemplate?: string
  customTimeoutMs?: number
  customOnTimeout?: 'kill' | 'pause'
  customAutoResume?: boolean
  customApiKeyRef?: string
  apiUrl?: string
  domain?: string
  template?: string
  timeoutMs?: number
  onTimeout?: 'kill' | 'pause'
  autoResume?: boolean
  apiKeyRef?: string
}

/** DSH schema, with fields that can be edited in the settings page. */
export const Config: z<ConfigInput, Config> = z.object({
  provider: z.string().pattern(/^(aliyun|custom)$/).default('aliyun').volatile(),
  customApiUrl: z.string().default('https://api.e2b.app').volatile(),
  customDomain: z.string().default('e2b.app').volatile(),
  customTemplate: z.string().default('base').volatile(),
  customTimeoutMs: z.number().step(1).min(1000).default(300_000).volatile(),
  customOnTimeout: z.union([z.const('kill'), z.const('pause')]).default('kill').volatile(),
  customAutoResume: z.boolean().default(false).volatile(),
  customApiKeyRef: z.string().role('credential-ref').volatile(),
  apiUrl: z.string().default('https://api.cn-hangzhou.sandbox.aliyuncs.com').volatile(),
  domain: z.string().default('cn-hangzhou.sandbox.aliyuncs.com').volatile(),
  template: z.string().default('code-interpreter-v1').volatile(),
  timeoutMs: z.number().step(1).min(1000).default(300_000).volatile(),
  onTimeout: z.union([z.const('kill'), z.const('pause')]).default('kill').volatile(),
  autoResume: z.boolean().default(false).volatile(),
  apiKeyRef: z.string().role('credential-ref').volatile(),
})

/** Fully resolved non-secret configuration used by Host operations. */
export interface ResolvedConfig {
  readonly provider?: 'aliyun' | 'custom'
  /** Selected API base URL. */
  readonly apiUrl: string
  /** Sandbox service domain. */
  readonly domain: string
  /** Template used for new sandboxes. */
  readonly template: string
  /** Default sandbox lifetime in milliseconds. */
  readonly timeoutMs: number
  /** Action taken when the sandbox reaches its lease timeout. */
  readonly onTimeout?: 'kill' | 'pause'
  /** Resume a paused sandbox on demand when supported by the service. */
  readonly autoResume?: boolean
  /** Credential reference containing the API key. */
  readonly apiKeyRef: string
  /** Omitted when this profile already has a saved reference. */
  readonly legacyApiKeyRef?: string
}

/**
 * Install the Host runtime and Agent tools.
 * @param ctx - Cordis Host context.
 */
export function apply(ctx: Context, config: Config): void {
  const runtime = new SandboxRuntime(ctx, () => readConfig(config))
  ctx.effect(() => async () => { await runtime.dispose() }, `${PLUGIN_ID}: runtime`)
  registerTools(ctx, runtime)
  servePanel(ctx, runtime)
  serveFiles(ctx, runtime)
  servePty(ctx, runtime)
  registerPtyAgentTools(ctx, runtime)
  ctx.inject(['settings'], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
}

/** Read a detached snapshot from all volatile DSH settings references. */
export function readConfig(config: Config): ResolvedConfig {
  const refs = { apiKeyRef: config.apiKeyRef.get(), customApiKeyRef: config.customApiKeyRef.get() }
  if (refs.apiKeyRef !== undefined && refs.apiKeyRef === refs.customApiKeyRef) {
    throw new Error(`${PLUGIN_ID}: use distinct credential references for each provider`)
  }
  if (config.provider.get() === 'custom') {
    return {
      provider: 'custom', apiUrl: config.customApiUrl.get(), domain: config.customDomain.get(),
      template: config.customTemplate.get(), timeoutMs: config.customTimeoutMs.get(),
      onTimeout: config.customOnTimeout?.get() ?? 'kill',
      autoResume: config.customAutoResume?.get() ?? false,
      ...credentialRefs('custom', refs),
    }
  }
  const domain = config.domain.get().toLowerCase()
  const apiUrl = config.apiUrl.get().toLowerCase().replace(/[/]$/, '')
  if (!/^[a-z0-9-]+[.]sandbox[.]aliyuncs[.]com$/.test(domain) || apiUrl !== 'https://api.' + domain) {
    throw new Error(`${PLUGIN_ID}: Aliyun API URL and sandbox domain must match the same region`)
  }
  return {
    provider: 'aliyun', apiUrl, domain,
    template: config.template.get(),
    timeoutMs: config.timeoutMs.get(),
    onTimeout: config.onTimeout?.get() ?? 'kill',
    autoResume: config.autoResume?.get() ?? false,
    ...credentialRefs('aliyun', refs),
  }
}

/** Validate a current runtime config and normalize the API URL. */
export function validateConfig(config: ResolvedConfig): ResolvedConfig {
  let apiUrl: URL
  try {
    apiUrl = new URL(config.apiUrl)
  } catch {
    throw new Error(`${PLUGIN_ID}: apiUrl must be an absolute HTTP(S) URL`)
  }
  if (!['https:', 'http:'].includes(apiUrl.protocol) || apiUrl.username || apiUrl.password || apiUrl.hash || apiUrl.search) {
    throw new Error(`${PLUGIN_ID}: apiUrl must be an HTTP(S) URL without credentials, query or fragment`)
  }
  if (config.domain.length > 253 || config.domain.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
    throw new Error(`${PLUGIN_ID}: domain must be a hostname without scheme or path`)
  }
  if (config.template.trim().length === 0) throw new Error(`${PLUGIN_ID}: template must not be empty`)
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs < 1_000) {
    throw new Error(`${PLUGIN_ID}: timeoutMs must be an integer of at least 1000`)
  }
  const { onTimeout = 'kill', autoResume = false } = config
  if (onTimeout !== 'kill' && onTimeout !== 'pause') {
    throw new Error(`${PLUGIN_ID}: onTimeout must be either kill or pause`)
  }
  if (typeof autoResume !== 'boolean') {
    throw new Error(`${PLUGIN_ID}: autoResume must be a boolean`)
  }
  if (autoResume && onTimeout !== 'pause') {
    throw new Error(`${PLUGIN_ID}: autoResume requires onTimeout=pause`)
  }
  credentialRef(config.apiKeyRef)
  return { ...config, onTimeout, autoResume, apiUrl: apiUrl.href.replace(/\/$/u, '') }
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
  }
}

export { SandboxRuntime } from './runtime.js'
