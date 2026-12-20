import { randomUUID } from 'node:crypto'
import type { Sandbox } from 'e2b'
import type { VolumeAccessMode } from './types.js'

export interface VolumeAccessVerification {
  readonly expected: VolumeAccessMode
  readonly verified: VolumeAccessMode
}

function permissionDenied(error: unknown): boolean {
  const status = (error as { statusCode?: number; status?: number } | null)?.statusCode
    ?? (error as { status?: number } | null)?.status
  return status === 401 || status === 403 || /permission denied|read.only|read only|not permitted|access denied/iu.test(String((error as Error)?.message ?? error))
}

/** Verify content access and that a requested read-only mount rejects a fresh write. */
export async function verifyVolumeAccess(
  sandbox: Sandbox, path: string, mode: VolumeAccessMode, readProbePath: string | undefined, signal: AbortSignal,
): Promise<VolumeAccessVerification> {
  if (mode === 'readOnly') {
    if (!readProbePath || !readProbePath.startsWith(path + '/')) {
      throw new Error('read-only verification requires a known file inside the mounted directory')
    }
    await sandbox.files.read(readProbePath, { format: 'bytes', signal })
    const probe = path + '/.dsh-volume-mode-check-' + randomUUID()
    try {
      await sandbox.files.write(probe, randomUUID(), { signal })
    } catch (error) {
      if (permissionDenied(error)) return { expected: 'readOnly', verified: 'readOnly' }
      throw error
    }
    await sandbox.files.remove(probe, { signal })
    throw new Error('volume configuration is writable but the preset expects read-only access')
  }

  const samplePath = path + '/.dsh-volume-check-' + randomUUID()
  const expected = randomUUID()
  await sandbox.files.write(samplePath, expected, { signal })
  try {
    if (await sandbox.files.read(samplePath, { format: 'text', signal }) !== expected) {
      throw new Error('volume read-back did not match the written sample')
    }
  } finally { await sandbox.files.remove(samplePath, { signal }) }
  return { expected: 'readWrite', verified: 'readWrite' }
}
