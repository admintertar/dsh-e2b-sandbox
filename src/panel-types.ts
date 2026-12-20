/** The complete wire shape for one authorized session. */
export interface PanelSandbox {
  readonly sandboxId: string
  /** Opaque per-session selection generation, independent of tool and timer updates. */
  readonly selectionId?: string
  readonly templateId: string
  readonly state: string
  readonly lastState?: 'running' | 'paused'
  readonly startedAt?: string
  readonly pausedAt?: string
  readonly endAt: string
  readonly provider: string
  readonly region?: string
}

export type UploadStage = 'scan' | 'recheck' | 'chunks' | 'assemble' | 'verify' | 'replace' | 'cleanup'

/** Only counters and phases cross the session boundary, never paths or scan IDs. */
export interface UploadProgress {
  readonly stage: UploadStage
  readonly confirmedBytes: number
  readonly uploaded: number
  readonly failed: number
  readonly canceled: number
  readonly cleanupFailed: number
  readonly cancelRequested?: boolean
  readonly failureStage?: UploadStage
  readonly fileIndex: number
  readonly fileCount: number
  readonly fileBytes: number
  readonly fileConfirmedBytes: number
}

export interface PanelActivity {
  readonly id: string
  readonly tool: string
  readonly sandboxId?: string
  readonly commandPreview?: string
  readonly upload?: UploadProgress
  readonly status: 'running' | 'done' | 'failed' | 'canceled'
  readonly startedAt: number
  readonly endedAt?: number
  readonly outcome?: 'ok' | 'duplicates'
}

export interface PanelSnapshot {
  readonly version: number
  readonly sessionId: string
  readonly sandbox: PanelSandbox | null
  readonly activities: readonly PanelActivity[]
}
