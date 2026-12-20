import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../runtime.js'
import type { ToolRegistrar } from './types.js'
import { requireAgent } from './shared.js'

const SNAPSHOT_TIMEOUT_MS = 300_000
const SNAPSHOT_RESULT = {
  schema: { type: 'json' as const },
  render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: JSON.stringify(value) }],
}

function snapshotName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) {
    throw new ToolArgsError(['name must contain 1 to 128 characters'])
  }
  return value.trim()
}

function snapshotId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new ToolArgsError(['snapshot_id is required'])
  return value.trim()
}

function failure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  const status = /\b(404|409|429|503)\b/u.exec(message)?.[1]
  const kind = status === '404' ? 'expired_or_missing'
    : status === '409' || status === '429' || status === '503' ? 'service_busy_or_conflict'
      : /timeout|timed out/iu.test(message) ? 'result_unknown' : 'failed'
  return { status: kind, message }
}

export function registerSnapshotTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_list_snapshots',
    description: 'List snapshots created from the sandbox selected in this session.',
    parameters: {}, output: SNAPSHOT_RESULT, host: 'independent', timeoutMs: 330_000,
    async execute(_args, exec) {
      const agent = requireAgent(exec)
      const selected = await runtime.selected(agent, exec.signal)
      const info = await runtime.getInfo(selected.sandboxId, exec.signal)
      if (info.state !== 'running' && info.state !== 'paused') return { status: 'unavailable', snapshots: [] }
      const current = runtime.panel.snapshot(String(agent.session.id)).sandbox
      if (!current?.selectionId) return { status: 'selection_changed', snapshots: [] }
      try {
        const snapshots = await runtime.listSnapshots(String(agent.session.id), selected.sandboxId, current.selectionId, exec.signal)
        return { status: 'ok', snapshots: snapshots.map(item => ({ snapshotId: item.snapshotId, names: item.names })) }
      } catch (error) { return failure(error) }
    },
  }))
  register(defineTool({
    name: 'e2b_create_snapshot',
    description: 'Save a named snapshot of the currently selected running sandbox. The request can take up to five minutes.',
    parameters: { name: { type: 'string', required: true, description: 'Unique snapshot name, up to 128 characters.' } },
    output: SNAPSHOT_RESULT, host: 'independent', timeoutMs: 330_000,
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const selected = await runtime.selected(agent, exec.signal)
      const current = runtime.panel.snapshot(String(agent.session.id)).sandbox
      if (!current?.selectionId) return { status: 'selection_changed', message: 'Sandbox selection changed; retry.' }
      try {
        const snapshot = await runtime.createSnapshot(
          String(agent.session.id), selected.sandboxId, current.selectionId, snapshotName(args.name), exec.signal,
        )
        return { status: 'created', snapshot: { snapshotId: snapshot.snapshotId, names: snapshot.names } }
      } catch (error) { return failure(error) }
    },
  }))
  register(defineTool({
    name: 'e2b_create_snapshot_copies',
    description: 'Create two independent sandboxes from one snapshot. Each result reports its own sandbox ID or error.',
    parameters: { snapshot_id: { type: 'string', required: true, description: 'Snapshot ID returned by e2b_list_snapshots.' } },
    output: SNAPSHOT_RESULT, host: 'independent', timeoutMs: 660_000,
    async execute(args, exec) {
      try {
        const copies = await runtime.createSnapshotCopies(String(requireAgent(exec).session.id), snapshotId(args.snapshot_id), exec.signal)
        return { status: 'completed', copies }
      } catch (error) { return failure(error) }
    },
  }))
  register(defineTool({
    name: 'e2b_delete_snapshot',
    description: 'Delete a snapshot by its exact snapshot ID after the user confirms its name and ID.',
    parameters: { snapshot_id: { type: 'string', required: true, description: 'Exact snapshot ID to delete.' } },
    output: SNAPSHOT_RESULT, host: 'independent', timeoutMs: 330_000,
    async execute(args, exec) {
      try {
        const sessionId = String(requireAgent(exec).session.id)
        const selected = runtime.panel.snapshot(sessionId).sandbox
        if (!selected?.selectionId) return { status: 'expired_or_missing' }
        const id = snapshotId(args.snapshot_id)
        const snapshots = await runtime.listSnapshots(sessionId, selected.sandboxId, selected.selectionId, exec.signal)
        const snapshot = snapshots.find(item => item.snapshotId === id)
        if (!snapshot) return { status: 'expired_or_missing' }
        const deleted = await runtime.deleteSnapshot(sessionId, selected.sandboxId, selected.selectionId, id,
          snapshot.names[0] ?? id, exec.signal)
        return { status: deleted ? 'deleted' : 'expired_or_missing' }
      } catch (error) { return failure(error) }
    },
  }))
}
