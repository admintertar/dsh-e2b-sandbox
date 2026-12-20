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

it('verifies read-only access by reading the requested file and observing write denial', async () => {
  let readPath = ''
  const sandbox = { files: {
    read: async (path: string) => { readPath = path; return new Uint8Array() },
    write: async () => { throw Object.assign(new Error('permission denied'), { statusCode: 403 }) },
  } } as unknown as Sandbox
  await expect(verifyVolumeAccess(sandbox, '/mnt/workspace', 'readOnly', '/mnt/workspace/seed.txt', signal()))
    .resolves.toEqual({ expected: 'readOnly', verified: 'readOnly' })
  expect(readPath).toBe('/mnt/workspace/seed.txt')
})

it('rejects a read-only expectation when the mounted directory accepts writes', async () => {
  const sandbox = { files: {
    read: async () => new Uint8Array(),
    write: async () => undefined,
    remove: async () => undefined,
  } } as unknown as Sandbox
  await expect(verifyVolumeAccess(sandbox, '/mnt/workspace', 'readOnly', '/mnt/workspace/seed.txt', signal()))
    .rejects.toThrow(/configuration is writable/)
})
