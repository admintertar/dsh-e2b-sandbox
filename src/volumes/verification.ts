import { randomUUID } from 'node:crypto'
import type { Sandbox } from 'e2b'
import type { VolumeAccessMode, VolumeMountPreset, VolumeMountRecord } from './types.js'

export interface VolumeAccessVerification {
  readonly expected: VolumeAccessMode
  readonly verified: 'read' | 'readWrite'
}

export function requireReportedMount(mounts: readonly VolumeMountRecord[] | undefined, mount: VolumeMountPreset) {
  if (!mounts?.some(item => item.name === mount.name && item.path === mount.path)) {
    throw new Error('service metadata does not confirm the requested volume and path')
  }
}

/** The named-volume API does not expose readOnly. Only read a known file for this mode. */
export async function verifyVolumeAccess(
  sandbox: Sandbox, path: string, mode: VolumeAccessMode, readProbePath: string | undefined, signal: AbortSignal,
): Promise<VolumeAccessVerification> {
  if (mode === 'readOnly') {
    if (!readProbePath || !readProbePath.startsWith(path + '/')) {
      throw new Error('read-only verification requires a known file inside the mounted directory')
    }
    await sandbox.files.read(readProbePath, { format: 'bytes', signal })
    return { expected: mode, verified: 'read' }
  }

  const samplePath = path + '/.dsh-volume-check-' + randomUUID()
  const expected = randomUUID()
  await sandbox.files.write(samplePath, expected, { signal })
  try {
    if (await sandbox.files.read(samplePath, { format: 'text', signal }) !== expected) {
      throw new Error('volume read-back did not match the written sample')
    }
  } finally { await sandbox.files.remove(samplePath, { signal: AbortSignal.timeout(10_000) }) }
  return { expected: 'readWrite', verified: 'readWrite' }
}
