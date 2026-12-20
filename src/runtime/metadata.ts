/** Public sandbox metadata and service error classification. */
import { SandboxError, SandboxNotFoundError, type SandboxInfo } from 'e2b'
import { networkSummary } from './configuration.js'
import type { VolumeMountRecord } from '../volumes/types.js'

/** The only sandbox metadata projected into Agent results. */
export interface SandboxView {
  sandboxId: string
  templateId: string
  state: string
  endAt: string
  cpuCount?: number
  memoryMB?: number
  network?: ReturnType<typeof networkSummary>
  volumeMounts?: readonly VolumeMountRecord[]
}

export function view(info: SandboxInfo): SandboxView {
  return {
    sandboxId: info.sandboxId,
    templateId: info.templateId,
    state: info.state,
    endAt: timestamp(info.endAt) ?? '',
    ...(Number.isSafeInteger(info.cpuCount) ? { cpuCount: info.cpuCount } : {}),
    ...(Number.isSafeInteger(info.memoryMB) ? { memoryMB: info.memoryMB } : {}),
    ...(info.network || info.allowInternetAccess !== undefined
      ? { network: networkSummary(info.network, info.allowInternetAccess) } : {}),
    ...(info.volumeMounts?.length ? { volumeMounts: info.volumeMounts.map(mount => ({ name: mount.name, path: mount.path })) } : {}),
  }
}

export function timestamp(date: Date): string | undefined {
  return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : undefined
}

export function isMissingSandbox(error: unknown): boolean {
  return error instanceof SandboxNotFoundError
    || (error instanceof SandboxError && (error.statusCode === 404 || error.statusCode === 410))
}
