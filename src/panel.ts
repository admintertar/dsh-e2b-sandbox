import type { UploadProgress } from './transfer.js'

/** The complete wire shape for one authorized session. */
export interface PanelSandbox {
  readonly sandboxId: string
  /** Opaque per-session selection generation, independent of tool and timer updates. */
  readonly selectionId?: string
  readonly templateId: string
  readonly state: 'running' | 'paused' | 'expired' | 'unknown' | string
  readonly lastState?: 'running' | 'paused'
  readonly startedAt?: string
  readonly pausedAt?: string
  readonly endAt: string
  readonly provider: string
  /** Public E2B API URL used by this selected sandbox. Never contains credentials. */
  readonly apiUrl?: string
  /** Public sandbox host domain used by this selected sandbox. */
  readonly domain?: string
  readonly region?: string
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

interface SessionState {
  sandbox: PanelSandbox | null
  version: number
  activities: Set<PanelActivity>
  listeners: Set<() => void>
  timer?: NodeJS.Timeout
}

/** Stores public metadata separately from the runtime's authorized handles. */
export class PanelState {
  private readonly sessions = new Map<string, SessionState>()
  private revision = 0

  snapshot(sessionId: string): PanelSnapshot {
    const state = this.sessions.get(sessionId)
    return {
      sessionId, version: state?.version ?? 0,
      sandbox: state?.sandbox ? { ...state.sandbox } : null,
      activities: state ? Array.from(state.activities, item => ({ ...item })) : [],
    }
  }

  subscribe(id: string, listener: () => void): () => void {
    const state = this.session(id)
    state.listeners.add(listener)
    return () => {
      state.listeners.delete(listener)
      this.release(id, state)
    }
  }

  select(id: string, sandbox: PanelSandbox | null): void {
    const state = this.session(id)
    const old = state.sandbox
    // An old command may finish after a switch, including a reconnect to the same ID.
    if (old?.selectionId && sandbox?.selectionId && old.selectionId !== sandbox.selectionId) {
      this.clearResult(state)
      for (const item of state.activities) {
        if (item.sandboxId === old.sandboxId) state.activities.delete(item)
      }
    }
    state.sandbox = sandbox
    this.changed(id, state)
  }

  /** Keep all concurrent calls, and only the most recent short-lived result. */
  start(id: string, call: Pick<PanelActivity, 'id' | 'tool' | 'sandboxId' | 'commandPreview'>) {
    const state = this.session(id)
    const item: PanelActivity = { ...call, startedAt: Date.now(), status: 'running' }
    this.clearResult(state)
    state.activities.add(item)
    this.changed(id, state)
    return (status: Exclude<PanelActivity['status'], 'running'>, outcome?: PanelActivity['outcome']) => {
      if (!state.activities.delete(item)) return
      this.clearResult(state)
      const { commandPreview, upload, ...operation } = item
      const result = { ...operation, status, endedAt: Date.now(), ...(outcome ? { outcome } : {}) }
      state.activities.add(result)
      state.timer = setTimeout(() => {
        if (state.activities.delete(result)) this.changed(id, state)
      }, 4_000).unref()
      this.changed(id, state)
    }
  }

  uploadProgress(id: string, callId: string, progress: UploadProgress): void {
    const state = this.sessions.get(id)
    if (!state) return
    for (const item of state.activities) {
      if (item.id === callId && item.tool === 'e2b_upload_workspace' && item.status === 'running') {
        Object.assign(item, { upload: progress })
        this.changed(id, state)
        return
      }
    }
  }

  clear(id: string): void {
    const state = this.sessions.get(id)
    if (!state) return
    clearTimeout(state.timer)
    state.activities.clear()
    this.select(id, null)
  }

  clearActivities(id: string): void {
    const state = this.sessions.get(id)
    if (!state) return
    clearTimeout(state.timer)
    state.activities.clear()
    this.changed(id, state)
  }

  dispose(): void {
    for (const id of this.sessions.keys()) this.clear(id)
    this.sessions.clear()
  }

  private clearResult(state: SessionState): void {
    clearTimeout(state.timer)
    for (const item of state.activities) if (item.status !== 'running') state.activities.delete(item)
  }

  private session(id: string): SessionState {
    let state = this.sessions.get(id)
    if (!state) {
      state = { version: 0, sandbox: null, listeners: new Set(), activities: new Set() }
      this.sessions.set(id, state)
    }
    return state
  }

  private changed(id: string, state: SessionState): void {
    state.version = ++this.revision
    for (const listener of [...state.listeners]) {
      try { listener() } catch { /* A disconnected subscriber cannot interrupt tool execution. */ }
    }
    this.release(id, state)
  }

  private release(id: string, state: SessionState): void {
    if (!state.sandbox && !state.activities.size && !state.listeners.size && this.sessions.get(id) === state) {
      this.sessions.delete(id)
    }
  }
}
