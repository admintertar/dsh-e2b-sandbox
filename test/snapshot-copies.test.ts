import { expect, it, vi } from 'vitest'
import { createSnapshotCopies } from '../src/runtime/snapshot-copies.js'

it('creates two different IDs and preserves each independent result', async () => {
  let nextId = 0
  const create = vi.fn(async () => ({ sandboxId: 'copy-' + ++nextId }))
  const result = await createSnapshotCopies(create, error => new Error(String(error)))
  expect(create).toHaveBeenCalledTimes(2)
  expect(result).toEqual([{ sandboxId: 'copy-1' }, { sandboxId: 'copy-2' }])
})

it('retains a successful copy when its sibling fails', async () => {
  let nextId = 0
  const result = await createSnapshotCopies(async () => {
    nextId++
    if (nextId === 1) return { sandboxId: 'copy-ok' }
    throw new Error('quota reached')
  }, error => error instanceof Error ? error : new Error(String(error)))
  expect(result).toEqual([{ sandboxId: 'copy-ok' }, { error: 'quota reached' }])
})
