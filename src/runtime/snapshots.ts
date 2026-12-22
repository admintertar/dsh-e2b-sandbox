import type { Sandbox, SnapshotInfo } from 'e2b'
import { PLUGIN_ID } from '../plugin-id.js'

export async function readSnapshots(pages: ReturnType<Sandbox['listSnapshots']>, signal: AbortSignal) {
  const items: SnapshotInfo[] = []
  while (pages.hasNext) {
    signal.throwIfAborted()
    items.push(...await pages.nextItems({ signal }))
  }
  signal.throwIfAborted()
  return items
}

export async function findSnapshotById(sandbox: Sandbox, snapshotId: string, signal: AbortSignal) {
  return (await readSnapshots(sandbox.listSnapshots({ limit: 100 }), signal))
    .find(snapshot => snapshot.snapshotId === snapshotId)
}

// Aliyun qualifies a short name as project/name:default, E2B uses :latest.
function matchesName(fullName: string, requested: string) {
  const name = requested.includes('/') ? fullName : fullName.slice(fullName.lastIndexOf('/') + 1)
  if (name === requested) return true
  return !requested.includes(':') && (name === requested + ':default' || name === requested + ':latest')
}

export async function saveSnapshot(sandbox: Sandbox, name: string, signal: AbortSignal, current: () => boolean) {
  async function matching() {
    const items = await readSnapshots(sandbox.listSnapshots({ name, limit: 100 }), signal)
    return items.filter(item => item.snapshotId === name || item.names.some(alias => matchesName(alias, name)))
  }
  if ((await matching()).length) throw new Error(PLUGIN_ID + ': snapshot name already exists')
  if (!current()) throw new Error(PLUGIN_ID + ': sandbox selection changed; retry')
  try {
    return await sandbox.createSnapshot({ name, requestTimeoutMs: 300_000, signal })
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof Error) || (error.name !== 'TimeoutError' && !/timeout|timed out|\b(408|504)\b/iu.test(error.message))) throw error
    // Reconcile against this source only. Never replay an ambiguous write.
    const found = await matching().catch(() => [])
    signal.throwIfAborted()
    if (found.length === 1) return found[0]
    throw new Error(PLUGIN_ID + ': snapshot result unknown after timeout; refresh snapshots before retrying')
  }
}

export function snapshotFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  const name = error instanceof Error ? error.name : ''
  if (name === 'SandboxNotFoundError' || /\b(404|410)\b|expired/iu.test(message)) return { status: 'expired_or_missing', message }
  if (name === 'RateLimitError' || name === 'ServiceBusyError' || /\b(409|429|503)\b|already exists|operation is in progress/iu.test(message)) {
    return { status: 'service_busy_or_conflict', message }
  }
  if (name === 'TimeoutError' || /timeout|timed out/iu.test(message)) return { status: 'result_unknown', message }
  return { status: 'failed', message }
}
