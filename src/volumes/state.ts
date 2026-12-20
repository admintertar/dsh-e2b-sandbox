import type { VolumeMountConflict, VolumeMountState } from './types.js'

/** Session-local state machine for checks and one-shot mount submissions. */
export class VolumeMountStateStore {
  private readonly states = new Map<string, VolumeMountState>()
  private readonly locks = new Set<string>()

  get(key: string): VolumeMountState | undefined { return this.states.get(key) }

  check(key: string, conflict?: VolumeMountConflict, mount?: VolumeMountState['mount']): VolumeMountState {
    if (this.locks.has(key)) return this.states.get(key) ?? { status: 'mounting', updatedAt: Date.now() }
    const state: VolumeMountState = conflict
      ? { status: 'conflict', conflict, ...(mount ? { mount } : {}), updatedAt: Date.now() }
      : { status: 'checking', updatedAt: Date.now() }
    this.states.set(key, state)
    return state
  }

  begin(key: string): boolean {
    if (this.locks.has(key)) return false
    this.locks.add(key)
    this.states.set(key, { status: 'mounting', updatedAt: Date.now() })
    return true
  }

  mounted(key: string, mount: VolumeMountState['mount'], requestApplied = false): VolumeMountState {
    const state: VolumeMountState = { status: 'mounted', mount, requestApplied, updatedAt: Date.now() }
    this.states.set(key, state)
    this.locks.delete(key)
    return state
  }

  failed(key: string, reason: string, requestApplied = false, mount?: VolumeMountState['mount']): VolumeMountState {
    const state: VolumeMountState = { status: 'failed', reason, requestApplied, ...(mount ? { mount } : {}), updatedAt: Date.now() }
    this.states.set(key, state)
    this.locks.delete(key)
    return state
  }

  clear(key: string): void {
    this.states.delete(key)
    this.locks.delete(key)
  }

  dispose(): void {
    this.states.clear()
    this.locks.clear()
  }
}
