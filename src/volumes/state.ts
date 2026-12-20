import type { VolumeMountConflict, VolumeMountState } from './types.js'

/** Session-local state machine for checks and one-shot mount submissions. */
export class VolumeMountStateStore {
  private readonly states = new Map<string, VolumeMountState>()
  private readonly locks = new Set<string>()

  get(key: string): VolumeMountState | undefined { return this.states.get(key) }

  check(key: string, conflict?: VolumeMountConflict): VolumeMountState {
    const state: VolumeMountState = conflict
      ? { status: 'conflict', conflict, updatedAt: Date.now() }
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

  mounted(key: string, mount: VolumeMountState['mount']): VolumeMountState {
    const state: VolumeMountState = { status: 'mounted', mount, updatedAt: Date.now() }
    this.states.set(key, state)
    this.locks.delete(key)
    return state
  }

  failed(key: string, reason: string): VolumeMountState {
    const state: VolumeMountState = { status: 'failed', reason, updatedAt: Date.now() }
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
