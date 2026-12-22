import type { Sandbox, SnapshotInfo } from 'e2b'
import { expect, it, vi } from 'vitest'
import { findSnapshotById, saveSnapshot } from '../src/runtime/snapshots.js'

function sandboxWith(responses: SnapshotInfo[][]) {
  let call = 0
  return {
    createSnapshot: vi.fn(async () => ({ snapshotId: 'new-id', names: ['new-name'] })),
    listSnapshots: vi.fn(() => {
      const items = responses[Math.min(call++, responses.length - 1)] ?? []
      let read = false
      return {
      get hasNext() { return !read },
      nextItems: vi.fn(async () => { read = true; return items }),
      }
    }),
  } as unknown as Sandbox & { createSnapshot: ReturnType<typeof vi.fn>; listSnapshots: ReturnType<typeof vi.fn> }
}

it('recognizes provider-qualified default aliases before creating a duplicate', async () => {
  const sandbox = sandboxWith([[{ snapshotId: 'existing-id', names: ['project/name:default'] }]])
  await expect(saveSnapshot(sandbox, 'name', new AbortController().signal, () => true))
    .rejects.toThrow('snapshot name already exists')
  expect(sandbox.createSnapshot).not.toHaveBeenCalled()
})

it('reconciles a timed-out write by listing once without replaying it', async () => {
  const sandbox = sandboxWith([[], [{ snapshotId: 'created-id', names: ['project/name:default'] }]])
  sandbox.createSnapshot.mockRejectedValueOnce(Object.assign(new Error('request timed out'), { name: 'TimeoutError' }))
  await expect(saveSnapshot(sandbox, 'name', new AbortController().signal, () => true))
    .resolves.toMatchObject({ snapshotId: 'created-id' })
  expect(sandbox.createSnapshot).toHaveBeenCalledTimes(1)
  expect(sandbox.listSnapshots).toHaveBeenCalledTimes(2)
})

it('matches an exact ID from the source list when an ID name filter would miss it', async () => {
  const sandbox = sandboxWith([[{ snapshotId: 'target-id', names: ['project/issue10-live:default'] }]])
  const matching = await findSnapshotById(sandbox, 'target-id', new AbortController().signal)
  expect(matching?.snapshotId).toBe('target-id')
  expect(sandbox.listSnapshots).toHaveBeenCalledWith({ limit: 100 })
})
