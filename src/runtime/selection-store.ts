/** Per-session selections and their public lifecycle projections. */
import type { Sandbox } from 'e2b'
import type { PanelSandbox, PanelState } from '../panel.js'

export interface SessionSandbox {
  sandbox: Sandbox
  info: PanelSandbox
  timer?: NodeJS.Timeout
  retryDelay?: number
  /** Identifies the endpoint and credential that authorized this SDK handle. */
  connection: string
}

export interface PendingSandboxCreation {
  readonly connection: string
  readonly sandboxId: string
  adopted: boolean
}

type CheckSandbox = (sandboxId: string, signal: AbortSignal, expectedConnection: string) => Promise<unknown>

/** Keep each selection, its timer and stale-response identity checks together. */
export class SandboxSelections {
  private readonly sessions = new Map<string, SessionSandbox>()
  private readonly lifecycle = new Set<string>()
  private readonly pendingCreations = new Set<PendingSandboxCreation>()

  constructor(private readonly panel: PanelState, private readonly check: CheckSandbox) {}

  get size(): number {
    return this.sessions.size
  }

  get(id: string): SessionSandbox | undefined {
    return this.sessions.get(id)
  }

  isSelected(connection: string, sandboxId: string): boolean {
    for (const selected of this.sessions.values()) {
      if (selected.connection === connection && selected.sandbox.sandboxId === sandboxId) return true
    }
    return false
  }

  trackCreation(connection: string, sandboxId: string): PendingSandboxCreation {
    const creation = { connection, sandboxId, adopted: false }
    this.pendingCreations.add(creation)
    return creation
  }

  wasAdopted(creation: PendingSandboxCreation): boolean {
    return creation.adopted
  }

  finishCreation(creation: PendingSandboxCreation): void {
    this.pendingCreations.delete(creation)
  }

  snapshot(): Map<string, SessionSandbox> {
    return new Map(this.sessions)
  }

  infoSnapshot(): Map<string, PanelSandbox> {
    return new Map(Array.from(this.sessions, ([id, selected]) => [id, selected.info]))
  }

  isLifecycleActive(connection: string, sandboxId: string): boolean {
    return this.lifecycle.has(connection + ':' + sandboxId)
  }

  /** Fence already-running expiry lookups and suspend timers until the write settles. */
  beginLifecycle(connection: string, sandboxId: string): void {
    this.lifecycle.add(connection + ':' + sandboxId)
    for (const selected of this.sessions.values()) {
      if (selected.connection !== connection || selected.sandbox.sandboxId !== sandboxId) continue
      clearTimeout(selected.timer)
      selected.timer = undefined
      selected.info = { ...selected.info }
    }
  }

  endLifecycle(connection: string, sandboxId: string): void {
    this.lifecycle.delete(connection + ':' + sandboxId)
    for (const [id, selected] of this.sessions) {
      if (selected.connection === connection && selected.sandbox.sandboxId === sandboxId) this.publish(id, selected, selected.info)
    }
  }

  select(id: string, selected: SessionSandbox): void {
    clearTimeout(this.sessions.get(id)?.timer)
    this.sessions.set(id, selected)
    this.markCreationAdopted(selected.connection, selected.sandbox.sandboxId)
  }

  /** Replace a resumed SDK handle for every unchanged selection of the resource. */
  replaceHandles(connection: string, sandboxId: string, previous: Map<string, SessionSandbox>, sandbox: Sandbox): void {
    for (const [id, selected] of this.sessions) {
      if (selected.connection !== connection || selected.sandbox.sandboxId !== sandboxId) continue
      if (previous.get(id) !== selected) continue
      selected.sandbox = sandbox
    }
  }

  forget(id: string): void {
    clearTimeout(this.sessions.get(id)?.timer)
    this.sessions.delete(id)
    this.panel.clear(id)
  }

  /** A late lookup cannot overwrite a newer selection or lifecycle change. */
  refresh(
    connection: string, sandboxId: string, update: Partial<PanelSandbox> | null, previous?: Map<string, PanelSandbox>,
  ): void {
    for (const [id, selected] of this.sessions) {
      if (selected.connection !== connection || selected.sandbox.sandboxId !== sandboxId) continue
      if (previous && previous.get(id) !== selected.info) continue
      if (!update) this.forget(id)
      else {
        this.markCreationAdopted(connection, sandboxId)
        this.publish(id, selected, {
          ...selected.info, ...update, lastState: undefined,
          pausedAt: update.state === 'running' ? undefined : update.pausedAt ?? selected.info.pausedAt,
        })
      }
    }
  }

  dispose(): void {
    for (const selected of this.sessions.values()) clearTimeout(selected.timer)
    this.sessions.clear()
    this.lifecycle.clear()
    this.pendingCreations.clear()
  }

  private markCreationAdopted(connection: string, sandboxId: string): void {
    for (const creation of this.pendingCreations) {
      if (creation.connection === connection && creation.sandboxId === sandboxId) creation.adopted = true
    }
  }

  /** Use the lease deadline for the first check and back off on failures or stale deadlines. */
  private publish(id: string, selected: SessionSandbox, info: PanelSandbox): void {
    clearTimeout(selected.timer)
    const remaining = Date.parse(info.endAt) - Date.now()
    const expired = info.state === 'running' && remaining <= 0
    if (info.state === 'unknown') {
      const previous = selected.info
      const lastState = previous.state === 'unknown' ? previous.lastState : previous.state
      info = { ...info, state: 'unknown', lastState: lastState === 'paused' ? 'paused' : 'running' }
    } else if (!expired) {
      selected.retryDelay = undefined
    }
    selected.info = info
    this.panel.select(id, info)
    if (info.state === 'paused' || this.lifecycle.has(selected.connection + ':' + info.sandboxId)) return
    const delay = expired || info.state === 'unknown' ? selected.retryDelay ?? 0 : Math.min(remaining, 2_147_483_647)
    if (!Number.isFinite(delay)) return
    selected.timer = setTimeout(() => {
      if (this.sessions.get(id) !== selected || selected.info !== info) return
      if (info.state === 'running' && !expired) {
        if (Date.parse(info.endAt) > Date.now()) return this.publish(id, selected, info)
        selected.info = { ...info, state: 'unknown', lastState: 'running' }
        this.panel.select(id, selected.info)
      }
      const checking = selected.info
      selected.retryDelay = Math.min(30_000, (selected.retryDelay ?? 500) * 2)
      void this.check(info.sandboxId, AbortSignal.timeout(10_000), selected.connection).catch(() => {
        if (this.sessions.get(id) === selected && selected.info === checking) {
          this.publish(id, selected, { ...checking, state: 'unknown' })
        }
      })
    }, delay).unref()
  }
}
