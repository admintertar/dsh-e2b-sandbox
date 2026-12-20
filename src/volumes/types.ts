/** Shared volume mount contracts used by Host, tools and the client. */
export type VolumeAccessMode = 'readOnly' | 'readWrite'
export type VolumeMountStatus = 'checking' | 'conflict' | 'mounting' | 'mounted' | 'failed'

export interface VolumeMountPreset {
  readonly provider: 'aliyun' | 'custom'
  readonly name: string
  readonly path: string
  /** The expected mode is checked after mounting. Named mounts do not send this field. */
  readonly accessMode: VolumeAccessMode
  readonly allowNonEmpty?: boolean
  readonly readProbePath?: string
}

export interface VolumeMountRecord {
  readonly name: string
  readonly path: string
  readonly accessMode?: VolumeAccessMode
  readonly readProbePath?: string
}

export interface VolumeMountConflict {
  readonly kind: 'non-empty' | 'path' | 'duplicate' | 'unsupported'
  readonly path?: string
  readonly message: string
  readonly confirmationId?: string
}

export interface VolumeMountState {
  readonly status: VolumeMountStatus
  readonly mount?: VolumeMountRecord
  readonly conflict?: VolumeMountConflict
  readonly reason?: string
  readonly requestApplied?: boolean
  readonly updatedAt: number
}

export interface VolumeHttpResponse {
  readonly status: number
  readonly body?: string
}

export type VolumeHttpRequest = (input: {
  readonly path: string
  readonly method: 'POST'
  readonly body: unknown
  readonly signal: AbortSignal
}) => Promise<VolumeHttpResponse>
