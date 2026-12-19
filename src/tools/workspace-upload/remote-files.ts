import { createHash } from 'node:crypto'
import { FileType } from 'e2b'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { SelectedSandbox, LocalFile, RemoteFingerprint } from './types.js'
import { MAX_WORKSPACE_FILE_BYTES, WORKSPACE_DIR } from './types.js'

export async function remoteFingerprint(sandbox: SelectedSandbox, path: string, signal: AbortSignal): Promise<RemoteFingerprint | undefined> {
  if (!(await sandbox.files.exists(path, { signal }))) return undefined
  const entry = await sandbox.files.getInfo(path, { signal })
  if (entry.type !== FileType.FILE || entry.symlinkTarget !== undefined) return { kind: 'other', size: entry.size }
  if (entry.size > MAX_WORKSPACE_FILE_BYTES) return { kind: 'other', size: entry.size }
  const stream = await sandbox.files.read(path, { format: 'stream', signal, streamIdleTimeoutMs: 15_000 })
  const reader = stream.getReader()
  const hash = createHash('sha256')
  let size = 0
  let complete = false
  try {
    while (true) {
      signal.throwIfAborted()
      const part = await reader.read()
      if (part.done) { complete = true; break }
      size += part.value.byteLength
      if (size > MAX_WORKSPACE_FILE_BYTES) {
        const after = await sandbox.files.getInfo(path, { signal })
        return { kind: 'other', size: after.size }
      }
      hash.update(part.value)
    }
  } finally {
    if (!complete) {
      try { await reader.cancel() } catch { /* Cancellation already closed the remote stream. */ }
    }
    reader.releaseLock()
  }
  const after = await sandbox.files.getInfo(path, { signal })
  if (after.type !== FileType.FILE || after.size !== size || entry.size !== size) {
    throw new ToolArgsError([`remote file changed while scanning: ${path}; scan again`])
  }
  return { kind: 'file', size, hash: hash.digest('hex') }
}

/** Refuse remote symlinks along the upload root so relative workspace paths cannot escape it. */
export async function ensureWorkspaceDirectory(sandbox: SelectedSandbox, signal: AbortSignal): Promise<void> {
  await ensureRemoteDirectory(sandbox, '/home', signal)
  await ensureRemoteDirectory(sandbox, '/home/user', signal)
  await ensureRemoteDirectory(sandbox, WORKSPACE_DIR, signal)
}

/** Create each workspace parent independently and reject symlink or non-directory components. */
export async function ensureWorkspaceParents(sandbox: SelectedSandbox, relativePath: string, signal: AbortSignal): Promise<void> {
  const parts = relativePath.split('/')
  let current = WORKSPACE_DIR
  for (const part of parts.slice(0, -1)) {
    signal.throwIfAborted()
    current += '/' + part
    await ensureRemoteDirectory(sandbox, current, signal)
  }
}

/** Recheck every parent before consuming an overwrite confirmation. Missing or replaced parents invalidate it. */
export async function verifyWorkspaceParents(
  sandbox: SelectedSandbox, files: LocalFile[], signal: AbortSignal,
): Promise<void> {
  await verifyRemoteDirectory(sandbox, '/home', signal)
  await verifyRemoteDirectory(sandbox, '/home/user', signal)
  await verifyRemoteDirectory(sandbox, WORKSPACE_DIR, signal)
  for (const file of files) {
    const parts = file.path.split('/')
    let current = WORKSPACE_DIR
    for (const part of parts.slice(0, -1)) {
      current += '/' + part
      await verifyRemoteDirectory(sandbox, current, signal)
    }
  }
}

async function verifyRemoteDirectory(sandbox: SelectedSandbox, path: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  if (!(await sandbox.files.exists(path, { signal }))) {
    throw new ToolArgsError([`sandbox workspace directory changed since the scan: ${path}; scan again`])
  }
  const entry = await sandbox.files.getInfo(path, { signal })
  if (entry.type !== FileType.DIR || entry.symlinkTarget !== undefined) {
    throw new ToolArgsError([`sandbox workspace path is no longer a safe directory: ${path}; scan again`])
  }
}

async function ensureRemoteDirectory(sandbox: SelectedSandbox, path: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  if (!(await sandbox.files.exists(path, { signal }))) await sandbox.files.makeDir(path, { signal })
  const entry = await sandbox.files.getInfo(path, { signal })
  if (entry.type !== FileType.DIR || entry.symlinkTarget !== undefined) {
    throw new ToolArgsError([`workspace upload path is not a safe directory: ${path}`])
  }
}

export async function inspectRemotePaths(
  sandbox: SelectedSandbox, paths: string[], signal: AbortSignal,
): Promise<Map<string, RemoteFingerprint>> {
  const entries = new Map<string, RemoteFingerprint>()
  for (const path of paths) {
    signal.throwIfAborted()
    const current = await remoteFingerprint(sandbox, WORKSPACE_DIR + '/' + path, signal)
    if (current !== undefined) entries.set(path, current)
  }
  return entries
}

export function sameRemoteManifest(before: Map<string, RemoteFingerprint>, after: Map<string, RemoteFingerprint>): boolean {
  if (before.size !== after.size) return false
  for (const [path, fingerprint] of before) {
    const current = after.get(path)
    if (current === undefined || current.kind !== fingerprint.kind || current.size !== fingerprint.size || current.hash !== fingerprint.hash) return false
  }
  return true
}
