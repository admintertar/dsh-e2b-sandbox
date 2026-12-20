import { describe, expect, it } from 'vitest'
import { VolumeMountStateStore } from '../src/volumes/state.js'

describe('volume mount state', () => {
  it('serializes one mount and exposes conflict, progress, success and failure', () => {
    const store = new VolumeMountStateStore()
    const conflict = store.check('session:sandbox', { kind: 'non-empty', message: 'confirm', confirmationId: 'confirm-1' })
    expect(conflict.status).toBe('conflict')
    expect(store.begin('session:sandbox')).toBe(true)
    expect(store.begin('session:sandbox')).toBe(false)
    expect(store.mounted('session:sandbox', { name: 'workspace', path: '/mnt/workspace' }).status).toBe('mounted')
    expect(store.begin('session:sandbox')).toBe(true)
    expect(store.failed('session:sandbox', 'network unavailable')).toMatchObject({ status: 'failed', reason: 'network unavailable' })
  })
})
