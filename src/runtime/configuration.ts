/** Validate provider-supported create settings and egress policy fields. */
import { isIP } from 'node:net'
import type { SandboxNetworkInfo, SandboxNetworkUpdate } from 'e2b'
import type { ResolvedConfig } from '../config.js'
import { PLUGIN_ID } from '../plugin-id.js'
import type { VolumeMountPreset } from '../volumes/types.js'
import { buildCreateVolumeMounts } from '../volumes/validation.js'

export interface CreateConfiguration {
  readonly projectId?: string
  readonly cpuCount?: number
  readonly memoryMB?: number
  readonly allowInternetAccess?: boolean
  readonly allowOut?: readonly string[]
  readonly denyOut?: readonly string[]
  readonly volumeMounts?: Record<string, string>
}

export interface EgressUpdate {
  readonly allowOut: readonly string[]
  readonly denyOut: readonly string[]
}

export function parseTargets(value: string | undefined, field: string): string[] {
  const entries = (value ?? '').split(/[\s,]+/u).filter(Boolean)
  for (const entry of entries) {
    const [address, prefix, ...rest] = entry.split('/')
    const version = isIP(address)
    const validPrefix = prefix === undefined || (version === 4
      ? /^\d{1,2}$/u.test(prefix) && Number(prefix) <= 32
      : version === 6 && /^\d{1,3}$/u.test(prefix) && Number(prefix) <= 128)
    const hostname = !/^\d+\.\d+\.\d+\.\d+$/u.test(address) && address.length <= 253 && address.split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label))
    if (rest.length || !validPrefix || (version === 0 && !hostname)) {
      throw new Error(`${PLUGIN_ID}: ${field} contains an invalid hostname, IP address or CIDR: ${entry}`)
    }
  }
  return entries
}

export function volumePreset(settings: ResolvedConfig): VolumeMountPreset | undefined {
  if (settings.provider !== 'aliyun' || !settings.volumeName) return
  return { provider: 'aliyun', name: settings.volumeName, path: settings.volumePath ?? '',
    accessMode: settings.volumeAccessMode ?? 'readWrite', readProbePath: settings.volumeReadProbePath }
}

export function createConfiguration(settings: ResolvedConfig): CreateConfiguration {
  const mount = volumePreset(settings)
  const allowOut = parseTargets(settings.allowOut, 'allowOut')
  const denyOut = parseTargets(settings.denyOut, 'denyOut')
  if (settings.allowInternetAccess === false && allowOut.length) {
    throw new Error(PLUGIN_ID + ': allowInternetAccess=false conflicts with a non-empty allowOut list')
  }
  if (settings.provider === 'custom' && (settings.projectId?.trim() || settings.environment?.trim() || allowOut.length || denyOut.length
      || settings.allowInternetAccess !== undefined || settings.cpuCount !== undefined || settings.memoryMB !== undefined)) {
    throw new Error(`${PLUGIN_ID}: network and instance-size presets are unavailable for unverified custom services`)
  }
  return {
    ...(settings.projectId?.trim() ? { projectId: settings.projectId.trim() } : {}),
    ...(settings.cpuCount === undefined ? {} : { cpuCount: settings.cpuCount }),
    ...(settings.memoryMB === undefined ? {} : { memoryMB: settings.memoryMB }),
    ...(settings.allowInternetAccess === undefined ? {} : { allowInternetAccess: settings.allowInternetAccess }),
    ...(allowOut.length ? { allowOut } : {}),
    ...(denyOut.length ? { denyOut } : {}),
    ...(mount ? { volumeMounts: buildCreateVolumeMounts(mount, settings.volumeAllowNonEmpty === true) } : {}),
  }
}

export function createNetwork(config: CreateConfiguration): SandboxNetworkUpdate | undefined {
  if (!config.allowOut?.length && !config.denyOut?.length) return undefined
  return { ...(config.allowOut?.length ? { allowOut: [...config.allowOut] } : {}),
    ...(config.denyOut?.length ? { denyOut: [...config.denyOut] } : {}) }
}

export function completeNetworkUpdate(
  current: SandboxNetworkInfo | undefined, update: EgressUpdate, allowInternetAccess?: boolean,
): SandboxNetworkUpdate {
  if (!current || !Array.isArray(current.allowOut) || !Array.isArray(current.denyOut) || current.rules === undefined) {
    throw new Error(`${PLUGIN_ID}: the complete current egress policy is unavailable; policy update was blocked`)
  }
  if (current.egressProxy?.username) {
    throw new Error(`${PLUGIN_ID}: the egress proxy password cannot be restored; policy update was blocked`)
  }
  return {
    allowOut: [...update.allowOut],
    denyOut: [...update.denyOut],
    rules: current.rules,
    ...(current.egressProxy ? { egressProxy: { address: current.egressProxy.address } } : {}),
    ...(allowInternetAccess === undefined ? {} : { allowInternetAccess }),
  }
}

export function networkSummary(network: SandboxNetworkInfo | undefined, allowInternetAccess?: boolean) {
  return {
    allowOut: network?.allowOut ?? [],
    denyOut: network?.denyOut ?? [],
    allowInternetAccess: allowInternetAccess ?? null,
    credentialRuleCount: Object.values(network?.rules ?? {}).reduce((count, rules) => count + rules.length, 0),
    credentialRuleHosts: Object.keys(network?.rules ?? {}).sort(),
    proxy: network?.egressProxy?.address ?? null,
  }
}
