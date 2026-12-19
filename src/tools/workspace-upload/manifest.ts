import { createHash } from 'node:crypto'
import type { LocalFile, PendingScan, RemoteFingerprint } from './types.js'

export function hashBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export function prunePendingScans(scans: Map<string, PendingScan>): void {
  const now = Date.now()
  for (const [id, scan] of scans) if (scan.expiresAt <= now) scans.delete(id)
  while (scans.size > 32) {
    const oldest = scans.keys().next().value as string | undefined
    if (oldest === undefined) break
    scans.delete(oldest)
  }
}

export function sameManifest(previous: Map<string, LocalFile>, current: Map<string, LocalFile>): boolean {
  if (previous.size !== current.size) return false
  for (const [path, before] of previous) {
    const after = current.get(path)
    if (after === undefined || before.target.targetKey !== after.target.targetKey || before.hash !== after.hash || before.version !== after.version || before.size !== after.size) return false
  }
  return true
}
