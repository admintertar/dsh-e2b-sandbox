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
  /** Public endpoints from the connection that selected this sandbox. */
  readonly apiUrl?: string
  readonly domain?: string
  readonly region?: string
}

export interface PanelActivity {
  readonly id: string
  readonly tool: string
  readonly sandboxId?: string
  readonly commandPreview?: string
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
