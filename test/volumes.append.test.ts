import { expect, it, vi } from 'vitest'
import type { Sandbox } from 'e2b'
import { appendVolume } from '../src/volumes/append.js'
import { VolumeMountStateStore } from '../src/volumes/state.js'

const mount = { provider: 'aliyun', name: 'example', path: '/mnt/a', accessMode: 'readOnly', readProbePath: '/mnt/a/item' } as const

function fixture() {
  let mounted = false
  const volumeRequest = vi.fn(async () => {
    mounted = true
    return { status: 204, body: '' }
  })
  const read = vi.fn(async () => new Uint8Array())
  const files = { exists: async () => true, list: async () => [{}], read }
  const context = {
    sandbox: { sandboxId: 'sandbox', files } as unknown as Sandbox,
    signal: new AbortController().signal,
    states: new VolumeMountStateStore(),
    authorize: vi.fn(async () => ({ volumeRequest, redact: () => new Error('safe failure') })),
    info: vi.fn(async () => ({ sandboxId: 'sandbox', templateId: 'base', state: 'running', endAt: '',
      volumeMounts: mounted ? [{ name: mount.name, path: mount.path }] : [] })),
    progress: vi.fn(),
  }
  return { context, read, volumeRequest }
}

it('binds each confirmation to the requested target and rejects replay after success', async () => {
  const { context, volumeRequest } = fixture()
  const first = await appendVolume(context, { ...mount, allowNonEmpty: true })
  const token = first.conflict?.confirmationId
  expect(token).toBeTruthy()
  const other = { ...mount, path: '/mnt/b', readProbePath: '/mnt/b/item' }
  expect((await appendVolume(context, other, token)).status).toBe('conflict')
  expect(volumeRequest).not.toHaveBeenCalled()
  expect((await appendVolume(context, mount, token)).status).toBe('mounted')
  expect((await appendVolume(context, mount, token)).conflict?.kind).toBe('duplicate')
  expect(volumeRequest).toHaveBeenCalledOnce()
})

it('rechecks metadata and retries only file access after 204 and a failed read', async () => {
  const { context, volumeRequest, read } = fixture()
  const token = (await appendVolume(context, mount)).conflict?.confirmationId
  read.mockRejectedValueOnce(new Error('private response'))
  const result = await appendVolume(context, mount, token)
  expect(result).toMatchObject({ status: 'failed', requestApplied: true })
  expect(result.reason).not.toContain('private response')
  expect((await appendVolume(context, mount)).status).toBe('mounted')
  expect(read).toHaveBeenCalledTimes(2)
  expect(volumeRequest).toHaveBeenCalledOnce()
})

it('checks selection authorization again after inspection and before append', async () => {
  const { context, volumeRequest } = fixture()
  const token = (await appendVolume(context, mount)).conflict?.confirmationId
  context.sandbox.files.list = vi.fn(async () => {
    context.authorize.mockRejectedValueOnce(new Error('changed'))
    return [{}]
  }) as never
  expect((await appendVolume(context, mount, token)).status).toBe('failed')
  expect(volumeRequest).not.toHaveBeenCalled()
})
