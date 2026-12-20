import { describe, expect, it, vi } from 'vitest'
import { AliyunVolumeAdapter, VolumeMountError, classifyVolumeResponse } from '../src/volumes/aliyun.js'

const mount = { provider: 'aliyun' as const, name: 'team-workspace', path: '/mnt/workspace', accessMode: 'readWrite' as const }

describe('Alibaba volume adapter', () => {
  it('sends the documented append request and accepts only 204', async () => {
    const request = vi.fn(async input => {
      expect(input).toMatchObject({ method: 'POST', path: '/sandboxes/sbx%2Fone/fc-volume-mounts', body: { namedVolumeMounts: [{ name: mount.name, path: mount.path }] } })
      return { status: 204 }
    })
    await expect(new AliyunVolumeAdapter({ request }).append('sbx/one', mount, new AbortController().signal))
      .resolves.toEqual({ status: 204, mount: { name: mount.name, path: mount.path, accessMode: mount.accessMode } })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('classifies provider failures without returning response secrets', () => {
    expect(classifyVolumeResponse({ status: 400, body: 'FC Function execution Role is required' })).toMatchObject({ code: 'missing-role' })
    expect(classifyVolumeResponse({ status: 403, body: 'request is not allowed by API key policy' })).toMatchObject({ code: 'unauthorized' })
    expect(classifyVolumeResponse({ status: 500, body: 'ossfs2 not found' })).toMatchObject({ code: 'missing-client' })
    expect(classifyVolumeResponse({ status: 403, body: 'Function role missing' })).toMatchObject({ code: 'missing-role' })
    expect(classifyVolumeResponse({ status: 403, body: 'volume belongs to a different Team' })).toMatchObject({ code: 'cross-team' })
    expect(classifyVolumeResponse({ status: 400, body: 'duplicate mount path /mnt/workspace' })).toMatchObject({ code: 'duplicate' })
    expect(classifyVolumeResponse({ status: 500, body: 'ossfs2 client is missing' })).toMatchObject({ code: 'missing-client' })
    const error = classifyVolumeResponse({ status: 504, body: 'VPC network timeout and x-api-key secret' })
    expect(error).toMatchObject({ code: 'network-unreachable' })
    expect(error.message).not.toContain('secret')
  })

  it('does not call the service for invalid or custom mounts', async () => {
    const request = vi.fn()
    const adapter = new AliyunVolumeAdapter({ request })
    await expect(adapter.append('sbx', { ...mount, path: '/mnt/../bad' }, new AbortController().signal)).rejects.toBeInstanceOf(VolumeMountError)
    expect(request).not.toHaveBeenCalled()
    expect(() => adapter.createPayload({ ...mount, provider: 'custom' }, true)).toThrow()
  })
})
