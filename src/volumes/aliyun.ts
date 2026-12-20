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
  if (status === undefined) return classifyVolumeResponse({ status: 0, body: safe.message })
  return classifyVolumeResponse({ status, body: safe.message })
}

export function classifyVolumeResponse(response: VolumeHttpResponse): VolumeMountError {
  const text = String(response.body ?? '').toLowerCase()
  const { status } = response
  if (/api key policy|invalid api key/u.test(text)) return new VolumeMountError('unauthorized', 'check the API key policy for this storage type', status)
  if (/function (execution )?role|ram role|role (is )?required|assumerole/u.test(text)) {
    return new VolumeMountError('missing-role', 'check the sandbox RAM role and its permissions for this volume', status)
  }
  if (/different team|other team|cross[- ]team|team mismatch|does not belong|another team/u.test(text)) {
    return new VolumeMountError('cross-team', 'the volume is not available to the current Team', status)
  }
  if (status === 401 || status === 403) return new VolumeMountError('unauthorized', 'the service denied access to the volume mount', status)
  if (/vpc|vswitch|security group|network|unreachable|timed out|timeout/u.test(text)) return new VolumeMountError('network-unreachable', 'the volume network or access point is unreachable', status)
  if (/ossfs|mount client|storage client|alinas|nfs-common|agenticfs client/u.test(text)) {
    return new VolumeMountError('missing-client', 'check the required storage client in the sandbox template', status)
  }
  if (/volume.*not found/u.test(text)) return new VolumeMountError('volume-not-found', 'volume not found in the current Team; verify the volume name, Team and region', status)
  if (/not empty|non[- ]?empty/u.test(text)) return new VolumeMountError('path-conflict', 'the target is not empty; check whether the volume allows this', status)
  if (/is not available/u.test(text)) return new VolumeMountError('service-error', 'check that the volume is available before retrying', status)
  if (/duplicate|already mounted|already exists/u.test(text)) return new VolumeMountError('duplicate', 'the volume or mount path is already present on the sandbox', response.status)
  if (/overlap|mount path|mount dir|directory/u.test(text)) return new VolumeMountError('path-conflict', 'the mount path conflicts with an existing sandbox mount', response.status)
  if (status === 405 || status === 501 || /unsupported|not supported/u.test(text)) return new VolumeMountError('unsupported', 'the service does not support this volume mount request', response.status)
  if (!status) return new VolumeMountError('service-error', 'volume operation failed; check the service and sandbox state')
  return new VolumeMountError('service-error', `volume mount failed with HTTP ${response.status}`, response.status)
}

export function accessModeLabel(mode: VolumeAccessMode): string {
  return mode === 'readOnly' ? 'read-only' : 'read-write'
}
