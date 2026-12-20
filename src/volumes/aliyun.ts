import type { VolumeAccessMode, VolumeHttpRequest, VolumeHttpResponse, VolumeMountPreset, VolumeMountRecord } from './types.js'
import { buildCreateVolumeMounts, validateVolumeMount } from './validation.js'

export type VolumeErrorCode =
  | 'cross-team' | 'volume-not-found' | 'missing-role' | 'missing-client' | 'network-unreachable'
  | 'path-conflict' | 'duplicate' | 'unsupported' | 'unauthorized' | 'service-error'

export class VolumeMountError extends Error {
  constructor(readonly code: VolumeErrorCode, message: string, readonly status?: number) {
    super(message)
    this.name = 'VolumeMountError'
  }
}

export interface AliyunVolumeAdapterOptions {
  readonly request: VolumeHttpRequest
}

export interface AppendVolumeResult {
  readonly status: 204
  readonly mount: VolumeMountRecord
}

/** Adapter for Alibaba named Team volumes. It never sends named-mount options to custom services. */
export class AliyunVolumeAdapter {
  constructor(private readonly options: AliyunVolumeAdapterOptions) {}

  createPayload(mount: VolumeMountPreset, nonEmptyConfirmed: boolean): { volumeMounts: Record<string, string> } {
    return { volumeMounts: buildCreateVolumeMounts(mount, nonEmptyConfirmed) }
  }

  async append(sandboxId: string, mount: VolumeMountPreset, signal: AbortSignal): Promise<AppendVolumeResult> {
    const conflict = validateVolumeMount(mount)
    if (conflict) throw new VolumeMountError(conflict.kind === 'path' || conflict.kind === 'duplicate' ? 'path-conflict' : 'unsupported', conflict.message)
    let response: VolumeHttpResponse
    try {
      response = await this.options.request({
        method: 'POST', signal, path: `/sandboxes/${encodeURIComponent(sandboxId)}/fc-volume-mounts`,
        body: { namedVolumeMounts: [{ name: mount.name, path: mount.path }] },
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw new VolumeMountError('network-unreachable', 'the volume mount service could not be reached')
    }
    if (response.status !== 204) throw classifyVolumeResponse(response)
    return { status: 204, mount: { name: mount.name, path: mount.path, accessMode: mount.accessMode } }
  }
}

export function classifyVolumeFailure(error: unknown, safe: Error): VolumeMountError {
  const status = (error as { statusCode?: number; status?: number } | null)?.statusCode
    ?? (error as { status?: number } | null)?.status
  if (status === undefined) return new VolumeMountError('service-error', safe.message)
  return classifyVolumeResponse({ status, body: safe.message })
}

export function classifyVolumeResponse(response: VolumeHttpResponse): VolumeMountError {
  const text = String(response.body ?? '').toLowerCase()
  if (response.status === 401 || response.status === 403) {
    if (/function role|ram role|role required|assume/u.test(text)) return new VolumeMountError('missing-role', 'the sandbox is missing the RAM role required by the volume', response.status)
    if (/team|project|belong|permission/u.test(text)) return new VolumeMountError('cross-team', 'the volume is not available to the current Team', response.status)
    return new VolumeMountError('unauthorized', 'the service denied access to the volume mount', response.status)
  }
  if (response.status === 404 || /volume[^a-z]+not found|not found/u.test(text)) return new VolumeMountError('volume-not-found', 'volume not found in the current Team; verify the volume name, Team and region', response.status)
  if (/function role|ram role|role required|assume/u.test(text)) return new VolumeMountError('missing-role', 'the sandbox is missing the RAM role required by the volume', response.status)
  if (/ossfs|mount client|storage client|alinas|nfs-common/u.test(text)) return new VolumeMountError('missing-client', 'the template is missing the storage client required by the volume', response.status)
  if (/vpc|vswitch|security group|network|unreachable|timed out|timeout/u.test(text)) return new VolumeMountError('network-unreachable', 'the volume network or access point is unreachable', response.status)
  if (/duplicate|already mounted|already exists/u.test(text)) return new VolumeMountError('duplicate', 'the volume or mount path is already present on the sandbox', response.status)
  if (/overlap|mount path|mount dir|directory/u.test(text)) return new VolumeMountError('path-conflict', 'the mount path conflicts with an existing sandbox mount', response.status)
  if (response.status === 400 || response.status === 501) return new VolumeMountError('unsupported', 'the service does not support this volume mount request', response.status)
  return new VolumeMountError('service-error', `volume mount failed with HTTP ${response.status}`, response.status)
}

export function accessModeLabel(mode: VolumeAccessMode): string {
  return mode === 'readOnly' ? 'read-only' : 'read-write'
}
