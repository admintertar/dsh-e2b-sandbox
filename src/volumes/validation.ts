import { randomUUID } from 'node:crypto'
import type { VolumeMountConflict, VolumeMountPreset, VolumeMountRecord } from './types.js'

const blockedRoots = ['/bin', '/dev', '/opt', '/var']

export function isPathOverlap(left: string, right: string): boolean {
  return left === right || left.startsWith(right + '/') || right.startsWith(left + '/')
}

export function validateVolumeName(name: string): string | undefined {
  if (!name.trim()) return 'volume name is required'
  if (name !== name.trim()) return 'volume name must not have leading or trailing spaces'
  if (name.includes('/') || /[\u0000\r\n]/u.test(name)) return 'volume name must be a Team volume name, not an ID or path'
  if (name.length > 128) return 'volume name is too long'
  return undefined
}

export function validateVolumePath(path: string): string | undefined {
  if (!path || !path.startsWith('/') || path === '/') return 'mount path must be a non-root absolute Unix path'
  if (path !== path.trim() || path.includes('\u0000') || path.includes('//')) return 'mount path must be normalized without spaces or repeated separators'
  const parts = path.split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || part.startsWith('.'))) {
    return 'mount path must not contain traversal or hidden directory segments'
  }
  if (blockedRoots.some(root => path === root || path.startsWith(root + '/'))) {
    return 'mount path cannot be a system directory'
  }
  if (path.length > 128) return 'mount path is limited to 128 characters'
  return undefined
}

export function validateVolumeMount(
  mount: VolumeMountPreset, existing: readonly VolumeMountRecord[] = [], targetNonEmpty = false, confirmed = false,
): VolumeMountConflict | undefined {
  if (mount.provider !== 'aliyun') {
    return { kind: 'unsupported', message: 'named volume mounts are supported only by Alibaba Cloud' }
  }
  const nameError = validateVolumeName(mount.name)
  if (nameError) return { kind: 'unsupported', message: nameError }
  const pathError = validateVolumePath(mount.path)
  if (pathError) return { kind: 'path', path: mount.path, message: pathError }
  if (mount.accessMode !== 'readOnly' && mount.accessMode !== 'readWrite') {
    return { kind: 'unsupported', message: 'access mode must be readOnly or readWrite' }
  }
  if (mount.accessMode === 'readOnly' && (!mount.readProbePath || validateVolumePath(mount.readProbePath)
    || !mount.readProbePath.startsWith(mount.path + '/'))) {
    return { kind: 'unsupported', message: 'read-only verification requires an existing file path inside the mounted directory' }
  }
  const overlap = existing.find(item => isPathOverlap(item.path, mount.path))
  if (overlap) {
    const kind = overlap.name === mount.name && overlap.path === mount.path ? 'duplicate' : 'path'
    return { kind, path: overlap.path, message: kind === 'duplicate' ? 'the volume is already mounted at this path' : `mount path overlaps existing mount ${overlap.path}` }
  }
  if (targetNonEmpty && !confirmed && !mount.allowNonEmpty) {
    return { kind: 'non-empty', path: mount.path, confirmationId: randomUUID(), message: `mount path ${mount.path} is not empty; confirm that existing files may be hidden while mounted` }
  }
  return undefined
}

export function buildCreateVolumeMounts(mount: VolumeMountPreset, nonEmptyConfirmed = false): Record<string, string> {
  const conflict = validateVolumeMount(mount)
  if (conflict) throw new Error(conflict.message)
  if (!nonEmptyConfirmed) throw new Error('confirm that existing files at the mount path may be hidden before saving this preset')
  return { [mount.path]: mount.name }
}
