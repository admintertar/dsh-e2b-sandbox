import { describe, expect, it, vi } from 'vitest'
import { createConfiguration } from '../src/runtime/configuration.js'

const base = { apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com', domain: 'cn-shenzhen.sandbox.aliyuncs.com',
  apiKeyRef: 'ALIYUN_KEY', template: 'base', timeoutMs: 300_000 }

describe('volume preset projection', () => {
  it('adds only the named mount map to the Alibaba create capability', () => {
    expect(createConfiguration({ ...base, provider: 'aliyun', volumeName: 'workspace', volumePath: '/mnt/workspace',
      volumeAccessMode: 'readWrite', volumeAllowNonEmpty: true })).toMatchObject({
      volumeMounts: { '/mnt/workspace': 'workspace' },
    })
  })

  it('requires explicit non-empty target acknowledgement and read-only probe', () => {
    expect(() => createConfiguration({ ...base, provider: 'aliyun', volumeName: 'workspace', volumePath: '/mnt/workspace' }))
      .toThrow(/confirm that existing files/)
    expect(() => createConfiguration({ ...base, provider: 'aliyun', volumeName: 'workspace', volumePath: '/mnt/workspace',
      volumeAccessMode: 'readOnly', volumeAllowNonEmpty: true })).toThrow(/known file/)
  })

  it('omits all named-volume fields when the active service is custom', () => {
    expect(createConfiguration({ ...base, provider: 'custom', volumeName: 'workspace', volumePath: '/mnt/workspace',
      volumeAccessMode: 'readWrite', volumeAllowNonEmpty: true })).not.toHaveProperty('volumeMounts')
  })
})

it('passes the validated named volume to SandboxProvisioning.create and verifies read/write access', async () => {
  const { SandboxProvisioning } = await import('../src/runtime/provisioning.js')
  let createOptions: Record<string, unknown> | undefined
  const sandbox = {
    sandboxId: 'sb-volume',
    getInfo: async () => ({ sandboxId: 'sb-volume', state: 'running', volumeMounts: [{ name: 'workspace', path: '/mnt/workspace' }] }),
    files: {
      write: async (_path: string, value: string) => { sample = value },
      read: async () => sample,
      remove: async () => { sample = '' },
    },
    kill: async () => true,
  }
  let sample = ''
  const settings = { ...base, provider: 'aliyun' as const, volumeName: 'workspace', volumePath: '/mnt/workspace',
    volumeAccessMode: 'readWrite' as const, volumeAllowNonEmpty: true }
  const provisioning = new SandboxProvisioning({
    deployment: async () => ({ client: { Sandbox: { create: async (_template: string, options: object) => {
      createOptions = options as Record<string, unknown>
      return sandbox
    } } } as never, settings, connection: 'connection', redact: (error: unknown) => error as Error }),
    resolveEnvironment: async () => ({}), select: async () => ({
      sandboxId: 'sb-volume', templateId: 'base', state: 'running', endAt: '2030-01-01T00:00:00Z',
    }), assertActive: () => {}, warnCleanup: () => {},
  })
  await provisioning.create(undefined, undefined, new AbortController().signal, 'session')
  expect(createOptions?.volumeMounts).toEqual({ '/mnt/workspace': 'workspace' })
  expect(sample).toBe('')
})

it('cleans up an unmounted sandbox before selection or any sample write', async () => {
  const { SandboxProvisioning } = await import('../src/runtime/provisioning.js')
  const kill = vi.fn()
  const select = vi.fn()
  const write = vi.fn()
  const sandbox = { sandboxId: 's', kill, files: { write },
    getInfo: async () => ({ sandboxId: 's', state: 'running', volumeMounts: [] }) }
  const provisioning = new SandboxProvisioning({
    deployment: async () => ({ client: { Sandbox: { create: async () => sandbox } } as never,
      settings: { ...base, provider: 'aliyun', volumeName: 'example', volumePath: '/mnt/a', volumeAllowNonEmpty: true },
      connection: 'connection', redact: error => error as Error }),
    resolveEnvironment: async () => ({}), select, assertActive: vi.fn(), warnCleanup: vi.fn(),
  })
  await expect(provisioning.create(undefined, undefined, new AbortController().signal, 'session')).rejects.toThrow(/metadata/)
  expect(kill).toHaveBeenCalledOnce()
  expect(select).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})
