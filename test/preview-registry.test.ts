import { describe, expect, it } from 'vitest'
import { PreviewRegistry, previewPath, type PreviewBinding } from '../src/preview/registry.ts'

const binding: PreviewBinding = {
  sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', connection: 'connection',
  taskRef: 'b4a5d9aa-7db9-4b1d-9b56-4d8d81e7910c', port: 5173, publicTraffic: false,
}

describe('preview task binding registry', () => {
  it('requires the complete session, selection, connection, task, port and access scope to resolve', () => {
    const registry = new PreviewRegistry()
    const route = registry.register(binding)
    expect(route.routeId).not.toBe(binding.taskRef)
    expect(registry.resolve(route.routeId, binding)?.binding).toEqual(binding)
    for (const key of ['sessionId', 'sandboxId', 'selectionId', 'connection', 'taskRef', 'port', 'publicTraffic'] as const) {
      const changed = { ...binding, [key]: key === 'port' ? 4173 : key === 'publicTraffic' ? true : 'other' }
      expect(registry.resolve(route.routeId, changed)).toBeUndefined()
    }
  })

  it('closes a route only for its owning selection and invalidates old generations', () => {
    const registry = new PreviewRegistry()
    const first = registry.register(binding)
    const second = registry.register({ ...binding, selectionId: 'next-selection' })
    expect(registry.close(first.routeId, { sessionId: 'other', selectionId: 'selection' })).toBe(false)
    expect(registry.close(first.routeId, { sessionId: 'session', selectionId: 'selection' })).toBe(true)
    registry.invalidateSelection('session', 'third-selection')
    expect(registry.resolve(second.routeId, { ...binding, selectionId: 'next-selection' })).toBeUndefined()
  })

  it('limits requests to normalized paths inside one preview route', () => {
    const routeId = 'b4a5d9aa-7db9-4b1d-9b56-4d8d81e7910c'
    expect(previewPath(routeId, '/assets/app.js')).toBe('/assets/app.js')
    expect(previewPath(routeId, 'src/main.ts')).toBe('/src/main.ts')
    for (const path of ['../other', '/%2e%2e/other', '//elsewhere', '/%5celsewhere', '/%00']) {
      expect(previewPath(routeId, path)).toBeUndefined()
    }
  })

  it('rejects invalid ports and malformed route bindings', () => {
    const registry = new PreviewRegistry()
    expect(() => registry.register({ ...binding, port: 0 })).toThrow(/port/)
    expect(() => registry.register({ ...binding, taskRef: '' })).toThrow(/binding/)
  })
})
