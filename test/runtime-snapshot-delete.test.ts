import type { SnapshotInfo } from 'e2b'
import { SandboxRuntime } from '../src/runtime.js'
import { expect, it, vi } from 'vitest'

function pages(chunks: SnapshotInfo[][]) {
  let index = 0
  return {
    get hasNext() { return index < chunks.length },
    nextItems: vi.fn(async () => chunks[index++] ?? []),
  }
}

function runtimeFor(chunks: SnapshotInfo[][]) {
  const deleted = vi.fn(async () => true)
  const sandbox = { listSnapshots: vi.fn(() => pages(chunks)) }
  const selection = {}
  const runtime = {
    snapshotSelection: async (_session: string, _sandbox: string, _selection: string, _signal: AbortSignal,
      action: (selected: unknown) => Promise<boolean>) => action({
      sandbox, client: { Sandbox: { deleteSnapshot: deleted } }, selection,
    }),
    selections: { get: vi.fn(() => selection) },
  }
  return { runtime, sandbox, deleted }
}

async function remove(chunks: SnapshotInfo[][], snapshotId: string, name: string, allowed = () => true, signal = new AbortController().signal) {
  const fixture = runtimeFor(chunks)
  const result = await SandboxRuntime.prototype.deleteSnapshot.call(
    fixture.runtime, 'session', 'sandbox', 'selection', snapshotId, name, signal, allowed,
  )
  return { ...fixture, result }
}

it('lists the source without an ID name filter and deletes the exact confirmed object', async () => {
  const fixture = await remove([
    [{ snapshotId: 'other-id', names: ['project/live:default'] }],
    [{ snapshotId: 'target-id', names: ['project/live:default'] }],
  ], 'target-id', 'project/live:default')
  expect(fixture.sandbox.listSnapshots).toHaveBeenCalledWith({ limit: 100 })
  expect(fixture.deleted).toHaveBeenCalledWith('target-id', expect.objectContaining({ requestTimeoutMs: 300_000 }))
  expect(fixture.result).toBe(true)
})

it('does not delete a same-name different ID and enforces the allowed fence', async () => {
  const missing = await remove([[{ snapshotId: 'other-id', names: ['project/live:default'] }]], 'target-id', 'project/live:default')
  expect(missing.deleted).not.toHaveBeenCalled()
  await expect(remove([[{ snapshotId: 'target-id', names: ['project/live:default'] }]], 'target-id',
    'project/live:default', () => false)).rejects.toThrow('Sandbox selection changed')
})

it('returns false for an empty page and stops before listing when canceled', async () => {
  const empty = await remove([[]], 'target-id', 'project/live:default')
  expect(empty.result).toBe(false)
  const controller = new AbortController()
  controller.abort()
  await expect(remove([[{ snapshotId: 'target-id', names: ['project/live:default'] }]],
    'target-id', 'project/live:default', () => true, controller.signal)).rejects.toThrow()
})

it('rejects a changed confirmation name for the exact ID', async () => {
  await expect(remove([[{ snapshotId: 'target-id', names: ['project/live:default'] }]],
    'target-id', 'other-name')).rejects.toThrow('Snapshot name changed')
})
