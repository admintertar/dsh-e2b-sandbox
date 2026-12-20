/** Persistent service profiles and resolved non-secret Host configuration. */
import type { Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { credentialRefs } from './credential-refs.js'
import { PLUGIN_ID } from './plugin-id.js'

/** Persistent E2B settings resolved by DSH. */
export interface Config {
  /** Select one complete profile, including its credential reference. */
  provider: Volatile<string>
  customApiUrl: Volatile<string>
  customDomain: Volatile<string>
  customTemplate: Volatile<string>
  customTimeoutMs: Volatile<number>
  customTimeoutAction: Volatile<'kill' | 'pause'>
  customAutoResume: Volatile<boolean>
  customProjectId: Volatile<string>
  customCpuCount: Volatile<number | undefined>
  customMemoryMB: Volatile<number | undefined>
  customAllowInternetAccess: Volatile<boolean | undefined>
  customAllowOut: Volatile<string>
  customDenyOut: Volatile<string>
  customEnvironment: Volatile<string>
  customApiKeyRef: Volatile<string | undefined>
  /** Selected API base URL. */
  apiUrl: Volatile<string>
  /** Sandbox service domain used to resolve sandbox hosts. */
  domain: Volatile<string>
  /** Template used when the Agent creates a sandbox. */
  template: Volatile<string>
  /** Default sandbox timeout in milliseconds. */
  timeoutMs: Volatile<number>
  timeoutAction: Volatile<'kill' | 'pause'>
  autoResume: Volatile<boolean>
  projectId: Volatile<string>
  cpuCount: Volatile<number | undefined>
  memoryMB: Volatile<number | undefined>
  allowInternetAccess: Volatile<boolean | undefined>
  allowOut: Volatile<string>
  denyOut: Volatile<string>
  environment: Volatile<string>
  volumeName: Volatile<string>
  volumePath: Volatile<string>
  volumeAccessMode: Volatile<'readOnly' | 'readWrite'>
  volumeAllowNonEmpty: Volatile<boolean>
  volumeReadProbePath: Volatile<string>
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
  customTimeoutAction?: 'kill' | 'pause'
  customAutoResume?: boolean
  customProjectId?: string
  customCpuCount?: number
  customMemoryMB?: number
  customAllowInternetAccess?: boolean
  customAllowOut?: string
  customDenyOut?: string
  customEnvironment?: string
  customApiKeyRef?: string
  apiUrl?: string
  domain?: string
  template?: string
  timeoutMs?: number
  timeoutAction?: 'kill' | 'pause'
  autoResume?: boolean
  projectId?: string
  cpuCount?: number
  memoryMB?: number
  allowInternetAccess?: boolean
  allowOut?: string
  denyOut?: string
  environment?: string
  volumeName?: string
  volumePath?: string
  volumeAccessMode?: 'readOnly' | 'readWrite'
  volumeAllowNonEmpty?: boolean
  volumeReadProbePath?: string
  apiKeyRef?: string
}

/** DSH schema, with fields that can be edited in the settings page. */
export const Config: z<ConfigInput, Config> = z.object({
  provider: z.string().pattern(/^(aliyun|custom)$/).default('aliyun').volatile(),
  customApiUrl: z.string().default('https://api.e2b.app').volatile(),
  customDomain: z.string().default('e2b.app').volatile(),
  customTemplate: z.string().default('base').volatile(),
  customTimeoutMs: z.number().step(1).min(1000).default(300_000).volatile(),
  customTimeoutAction: z.union(['kill', 'pause']).default('kill').volatile(),
  customAutoResume: z.boolean().default(false).volatile(),
  customProjectId: z.string().default('').volatile(),
  customCpuCount: z.number().step(1).min(1).volatile(),
  customMemoryMB: z.number().step(1).min(1).volatile(),
  customAllowInternetAccess: z.boolean().volatile(),
  customAllowOut: z.string().default('').volatile(),
  customDenyOut: z.string().default('').volatile(),
  customEnvironment: z.string().default('').volatile(),
  customApiKeyRef: z.string().role('credential-ref').volatile(),
  apiUrl: z.string().default('https://api.cn-hangzhou.sandbox.aliyuncs.com').volatile(),
  domain: z.string().default('cn-hangzhou.sandbox.aliyuncs.com').volatile(),
  template: z.string().default('code-interpreter-v1').volatile(),
  timeoutMs: z.number().step(1).min(1000).default(300_000).volatile(),
  timeoutAction: z.union(['kill', 'pause']).default('kill').volatile(),
  autoResume: z.boolean().default(false).volatile(),
  projectId: z.string().default('').volatile(),
  cpuCount: z.number().step(1).min(1).volatile(),
  memoryMB: z.number().step(1).min(1).volatile(),
  allowInternetAccess: z.boolean().volatile(),
  allowOut: z.string().default('').volatile(),
  denyOut: z.string().default('').volatile(),
  environment: z.string().default('').volatile(),
  volumeName: z.string().default('').volatile(),
  volumePath: z.string().default('/home/user/workspace').volatile(),
  volumeAccessMode: z.union(['readOnly', 'readWrite']).default('readWrite').volatile(),
  volumeAllowNonEmpty: z.boolean().default(false).volatile(),
  volumeReadProbePath: z.string().default('').volatile(),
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
  /** Action applied when a newly created sandbox reaches its timeout. */
  readonly timeoutAction?: 'kill' | 'pause'
  /** Resume a paused sandbox on incoming requests when supported by the service. */
  readonly autoResume?: boolean
  readonly projectId?: string
  readonly cpuCount?: number
  readonly memoryMB?: number
  readonly allowInternetAccess?: boolean
  readonly allowOut?: string
  readonly denyOut?: string
  readonly environment?: string
  readonly volumeName?: string
  readonly volumePath?: string
  readonly volumeAccessMode?: 'readOnly' | 'readWrite'
  readonly volumeAllowNonEmpty?: boolean
  readonly volumeReadProbePath?: string
  /** Credential reference containing the API key. */
  readonly apiKeyRef: string
  /** Omitted when this profile already has a saved reference. */
  readonly legacyApiKeyRef?: string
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
      timeoutAction: config.customTimeoutAction?.get() ?? 'kill', autoResume: config.customAutoResume?.get() ?? false,
      projectId: config.customProjectId?.get(), cpuCount: config.customCpuCount?.get(), memoryMB: config.customMemoryMB?.get(),
      allowInternetAccess: config.customAllowInternetAccess?.get(), allowOut: config.customAllowOut?.get(), denyOut: config.customDenyOut?.get(),
      environment: config.customEnvironment?.get(),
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
    timeoutAction: config.timeoutAction?.get() ?? 'kill', autoResume: config.autoResume?.get() ?? false,
    projectId: config.projectId?.get(), cpuCount: config.cpuCount?.get(), memoryMB: config.memoryMB?.get(),
    allowInternetAccess: config.allowInternetAccess?.get(), allowOut: config.allowOut?.get(), denyOut: config.denyOut?.get(),
    environment: config.environment?.get(),
      volumeName: config.volumeName?.get(), volumePath: config.volumePath?.get(), volumeAccessMode: config.volumeAccessMode?.get(),
      volumeAllowNonEmpty: config.volumeAllowNonEmpty?.get(),
      volumeReadProbePath: config.volumeReadProbePath?.get(),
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
  const timeoutAction = config.timeoutAction === undefined ? 'kill' : config.timeoutAction
  const autoResume = config.autoResume === undefined ? false : config.autoResume
  if (timeoutAction !== 'kill' && timeoutAction !== 'pause') {
    throw new Error(`${PLUGIN_ID}: timeoutAction must be kill or pause`)
  }
  if (typeof autoResume !== 'boolean') {
    throw new Error(`${PLUGIN_ID}: autoResume must be a boolean`)
  }
  if (timeoutAction === 'kill' && autoResume) {
    throw new Error(`${PLUGIN_ID}: autoResume requires timeoutAction pause`)
  }
  for (const [name, value] of [['cpuCount', config.cpuCount], ['memoryMB', config.memoryMB]] as const) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) {
      throw new Error(`${PLUGIN_ID}: ${name} must be a positive integer`)
    }
  }
  if (config.projectId && config.projectId.length > 256) throw new Error(`${PLUGIN_ID}: projectId must be at most 256 characters`)
  credentialRef(config.apiKeyRef)
  return { ...config, timeoutAction, autoResume, apiUrl: apiUrl.href.replace(/\/$/u, '') }
}
