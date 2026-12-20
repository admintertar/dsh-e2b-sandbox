import { expect, it } from 'vitest'
import type { Sandbox } from 'e2b'
import { verifyVolumeAccess } from '../src/volumes/verification.js'

const signal = () => new AbortController().signal

it('verifies read/write content with a temporary sample and removes it', async () => {
  let sample = ''
  let removed = false
  const sandbox = { files: {
    write: async (_path: string, value: string) => { sample = value },
    read: async () => sample,
    remove: async () => { removed = true },
  } } as unknown as Sandbox
  await expect(verifyVolumeAccess(sandbox, '/mnt/workspace', 'readWrite', undefined, signal()))
    .resolves.toEqual({ expected: 'readWrite', verified: 'readWrite' })
  expect(removed).toBe(true)
})

it('reads only the known file and never writes for read-only presets', async () => {
  let readPath = ''
  const sandbox = { files: {
    read: async (path: string) => { readPath = path; return new Uint8Array() },
  } } as unknown as Sandbox
  await expect(verifyVolumeAccess(sandbox, '/mnt/workspace', 'readOnly', '/mnt/workspace/seed.txt', signal()))
    .resolves.toEqual({ expected: 'readOnly', verified: 'read' })
  expect(readPath).toBe('/mnt/workspace/seed.txt')
})

it.each([401, 403])('does not treat an HTTP %s denial as a read-only filesystem', async statusCode => {
  const sandbox = { files: {
    read: async () => { throw Object.assign(new Error('permission denied'), { statusCode }) },
  } } as unknown as Sandbox
  await expect(verifyVolumeAccess(sandbox, '/mnt/workspace', 'readOnly', '/mnt/workspace/seed.txt', signal()))
    .rejects.toThrow(/permission denied/)
})
