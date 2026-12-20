import { describe, expect, it, vi } from 'vitest'
import { PreviewService, previewStatus, type PreviewContext, type PreviewTaskState } from '../src/preview/remote.ts'

const base: PreviewContext = {
  sandbox: { getHost: (port: number) => `${port}-sandbox.test`, trafficAccessToken: 'host-secret' } as never,
  sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', connection: 'connection',
  allowPublicTraffic: false, endAt: new Date(Date.now() + 60_000).toISOString(), isCurrent: () => true,
}
const task: PreviewTaskState = { status: 'running', ports: [{ port: 5173, state: 'listening' }], portsVerified: true }

describe('preview Host service model', () => {
  it('projects verified, stopped, expired and unverified task states', () => {
    expect(previewStatus(task, 5173, base.endAt)).toBe('ready')
    expect(previewStatus({ ...task, ports: [] }, 5173, base.endAt)).toBe('not_listening')
    expect(previewStatus({ ...task, portsVerified: false }, 5173, base.endAt)).toBe('unverified')
    expect(previewStatus({ ...task, status: 'stopped' }, 5173, base.endAt)).toBe('stopped')
    expect(previewStatus(task, 5173, new Date(Date.now() - 1).toISOString())).toBe('expired')
  })

  it('keeps protected routes opaque and rechecks selection, connection, port ownership and authorization', async () => {
    let context = base
    let allowed = true
    const resolve = vi.fn(async () => context)
    const readPorts = vi.fn(async () => task)
    const service = new PreviewService(resolve, readPorts)
    const guard = () => allowed
    const signal = new AbortController().signal

    const registered = await service.register('session', 'sandbox', 'selection',
      'b4a5d9aa-7db9-4b1d-9b56-4d8d81e7910c', 5173, signal, guard)
    expect(registered.status).toBe('ready')
    expect(registered.routeId).not.toBe('')
    expect(registered).not.toHaveProperty('publicUrl')
    expect(JSON.stringify(registered)).not.toContain('host-secret')

    const binding = { sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', connection: 'connection',
      taskRef: registered.taskRef, port: 5173, publicTraffic: false }
    await expect(service.current(registered.routeId, binding, signal, guard)).resolves.toEqual(binding)
    await expect(service.ports(binding, signal, guard)).resolves.toEqual(task)

    context = { ...base, connection: 'replacement' }
    await expect(service.current(registered.routeId, binding, signal, guard)).resolves.toBeUndefined()
    allowed = false
    await expect(service.ports(binding, signal, guard)).rejects.toThrow(/authorization/)
  })
})
