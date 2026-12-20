import { FileType, type EntryInfo, type Sandbox } from 'e2b'
import { sandboxChildPath, sandboxWorkspacePath } from './paths.js'
import type { SandboxFileEntry, SandboxFileKind } from './types.js'

function kind(info: EntryInfo): SandboxFileKind {
  if (info.symlinkTarget !== undefined || info.type === FileType.SYMLINK) return 'symlink'
  if (info.type === FileType.DIR) return 'directory'
  if (info.type === FileType.FILE) return 'file'
  return 'other'
}

function entry(path: string, info: EntryInfo): SandboxFileEntry {
  return {
    name: info.name, path, kind: kind(info), size: info.size, mode: info.mode, permissions: info.permissions,
    ...(info.modifiedTime ? { modifiedAt: info.modifiedTime.toISOString() } : {}),
  }
}

/** Inspect every component because a regular leaf can sit beneath a symlink. */
export async function inspectSandboxPath(sandbox: Sandbox, relativePath: string, signal: AbortSignal): Promise<EntryInfo> {
  const components = sandboxWorkspacePath(relativePath).split('/').filter(Boolean)
  let path = ''
  let info: EntryInfo | undefined
  for (const [index, component] of components.entries()) {
    signal.throwIfAborted()
    path += '/' + component
    info = await sandbox.files.getInfo(path, { signal })
    if (kind(info) === 'symlink') throw new Error('symbolic links cannot be opened')
    if (index < components.length - 1 && kind(info) !== 'directory') throw new Error('sandbox path parent is not a directory')
  }
  return info!
}

/** List one directory without following links or converting errors to empty results. */
export async function listSandboxDirectory(sandbox: Sandbox, relativePath: string, signal: AbortSignal): Promise<SandboxFileEntry[]> {
  signal.throwIfAborted()
  const path = sandboxWorkspacePath(relativePath)
  const info = await inspectSandboxPath(sandbox, relativePath, signal)
  if (kind(info) !== 'directory') throw new Error('path does not refer to a directory')

  const entries = await sandbox.files.list(path, { signal })
  const after = await inspectSandboxPath(sandbox, relativePath, signal)
  if (kind(after) !== 'directory') throw new Error('sandbox directory changed; refresh the file list')
  signal.throwIfAborted()
  return entries
    .map(item => entry(sandboxChildPath(relativePath, item.name), item))
    .sort((left, right) => left.name.localeCompare(right.name))
}

export async function getSandboxEntry(sandbox: Sandbox, relativePath: string, signal: AbortSignal): Promise<EntryInfo> {
  if (!relativePath) throw new Error('a file path is required')
  return inspectSandboxPath(sandbox, relativePath, signal)
}

export { entry as projectSandboxEntry }
