import { randomUUID } from 'node:crypto'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../../runtime.js'
import { withUploadLock } from '../locks.js'
import { requireAgent } from '../shared.js'
import { collectFiles } from './file-scan.js'
import { hashBytes, prunePendingScans, sameManifest } from './manifest.js'
import {
  ensureWorkspaceDirectory, ensureWorkspaceParents, inspectRemotePaths, remoteFingerprint,
  sameRemoteManifest, verifyWorkspaceParents,
} from './remote-files.js'
import { MAX_WORKSPACE_FILE_BYTES, WORKSPACE_DIR, type LocalFile, type PendingScan, type WorkspaceSize, type WorkspaceUploadState } from './types.js'

export async function uploadWorkspace(
  ctx: Context, runtime: SandboxRuntime, state: WorkspaceUploadState,
  scanId: string | undefined, overwritePaths: string[] | undefined, exec: ToolRunContext,
) {
  const agent = requireAgent(exec)
  return runtime.withSelected(agent, exec.signal, async sandbox => {
    return withUploadLock(state.uploadLocks, sandbox.sandboxId, async () => {
      if (ctx.workingDirectory.host(agent.session)) {
        throw new ToolArgsError(['select a local DSH workspace before uploading'])
      }
      if (await runtime.selected(agent, exec.signal) !== sandbox) {
        throw new ToolArgsError(['the selected sandbox changed while waiting to upload. Scan again'])
      }
      return uploadWorkspaceLocked(ctx, sandbox, state.pendingScans, scanId, overwritePaths, agent, exec)
    })
  })
}

async function uploadWorkspaceLocked(
  ctx: Context, sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, pendingScans: Map<string, PendingScan>,
  scanId: string | undefined, overwritePaths: string[] | undefined, agent: NonNullable<ToolRunContext['agent']>, exec: ToolRunContext,
) {
  exec.signal.throwIfAborted()
  const sessionId = String(agent.session.id)
  prunePendingScans(pendingScans)
  // Consume before workspace I/O so validation failures and concurrent retries cannot replay a scan.
  const pending = scanId === undefined ? undefined : pendingScans.get(scanId)
  const requested = new Set(overwritePaths)
  if (scanId !== undefined) {
    if (!pending || pending.sessionId !== sessionId || pending.sandbox.deref() !== sandbox) {
      throw new ToolArgsError(['overwrite_scan_id is invalid, expired, or belongs to another session or sandbox'])
    }
    pendingScans.delete(scanId)
    const allowed = new Set([...pending.unchangedPaths, ...pending.conflictingPaths])
    if (!overwritePaths?.length || requested.size !== overwritePaths.length || overwritePaths.some(path => !allowed.has(path))) {
      throw new ToolArgsError(['overwrite_paths must list unique, exact duplicate paths reported by this scan'])
    }
  } else if (overwritePaths !== undefined) {
    throw new ToolArgsError(['overwrite_paths requires overwrite_scan_id'])
  } else {
    // A new scan supersedes earlier decisions for the same session.
    for (const [id, scan] of pendingScans) {
      if (scan.sessionId === sessionId) pendingScans.delete(id)
    }
  }
  const destination = { sandbox_id: sandbox.sandboxId, workspace_dir: WORKSPACE_DIR }
  const cwd = await ctx.workingDirectory.ensure(agent, exec.signal)
  const checkWorkspace = () => {
    exec.signal.throwIfAborted()
    if (ctx.workingDirectory.host(agent.session) || ctx.workingDirectory.get(agent.session) !== cwd) {
      throw new ToolArgsError(['the session workspace changed during upload. Scan again'])
    }
  }
  checkWorkspace()
  const root = await ctx.fs.resolve(cwd, { signal: exec.signal })
  if (pending && root.targetKey !== pending.rootKey) throw new ToolArgsError(['the workspace changed since the scan. Scan again'])
  const rootInfo = await ctx.fs.stat(root, exec.signal)
  if (rootInfo?.type !== 'directory') throw new ToolArgsError(['the current session workspace is unavailable'])
  const files: LocalFile[] = []
  const workspaceSize: WorkspaceSize = { totalBytes: 0 }
  await collectFiles(ctx, root, root, files, workspaceSize, exec.signal)
  checkWorkspace()
  if (pending) {
    const current = new Map(files.map(file => [file.path, file]))
    if (!sameManifest(pending.files, current)) {
      throw new ToolArgsError(['the workspace changed since the scan; scan again before uploading'])
    }
    await verifyWorkspaceParents(sandbox, files, exec.signal)
    const expectedRemote = pending.existing
    const currentRemote = await inspectRemotePaths(sandbox, files.map(file => file.path), exec.signal)
    if (!sameRemoteManifest(expectedRemote, currentRemote)) {
      throw new ToolArgsError(['the sandbox files changed since the scan; scan again before uploading'])
    }
    let uploaded = 0
    for (const path of requested) {
      exec.signal.throwIfAborted()
      const previous = pending.files.get(path)
      const local = current.get(path)
      if (previous === undefined || local === undefined) throw new ToolArgsError([`file is not part of the confirmed workspace: ${path}`])
      const bytes = await ctx.fs.readBytes(local.target, exec.signal, MAX_WORKSPACE_FILE_BYTES)
      if (hashBytes(bytes) !== previous.hash) throw new ToolArgsError([`local file changed since the scan: ${path}; scan again before upload`])
      const currentFingerprint = await remoteFingerprint(sandbox, WORKSPACE_DIR + '/' + path, exec.signal)
      const expectedFingerprint = expectedRemote.get(path)
      if (Date.now() >= pending.expiresAt || currentFingerprint === undefined || expectedFingerprint === undefined
        || currentFingerprint.kind !== expectedFingerprint.kind
        || currentFingerprint.hash !== expectedFingerprint.hash
        || currentFingerprint.size !== expectedFingerprint.size) {
        throw new ToolArgsError([`remote file changed since the scan: ${path}; scan again before upload`])
      }
      // Copy the exact view. A Node Buffer slice may share storage with unrelated files.
      checkWorkspace()
      await sandbox.files.write(WORKSPACE_DIR + '/' + path, new Uint8Array(bytes).buffer, { signal: exec.signal })
      uploaded += 1
    }
    const skippedPaths = [...pending.unchangedPaths, ...pending.conflictingPaths, ...pending.blockedPaths]
      .filter(path => !requested.has(path)).sort()
    const unchangedPaths = pending.unchangedPaths.filter(path => !requested.has(path))
    return {
      status: 'uploaded', ...destination, uploaded, uploaded_paths: [...requested], unchanged: unchangedPaths.length,
      unchanged_paths: unchangedPaths, skipped_paths: skippedPaths,
      conflicts: [], blocked_paths: pending.blockedPaths, message: 'Selected duplicate files were replaced. All other duplicate files were skipped.',
    }
  }
  const uploaded: string[] = []
  const unchangedPaths: string[] = []
  const conflictingPaths: string[] = []
  const blockedPaths: string[] = []
  await ensureWorkspaceDirectory(sandbox, exec.signal)
  for (const file of files) await ensureWorkspaceParents(sandbox, file.path, exec.signal)
  const existing = await inspectRemotePaths(sandbox, files.map(file => file.path), exec.signal)
  for (const file of files) {
    exec.signal.throwIfAborted()
    const targetPath = WORKSPACE_DIR + '/' + file.path
    await ensureWorkspaceParents(sandbox, file.path, exec.signal)
    let remote = existing.get(file.path)
    if (!remote) {
      const bytes = await ctx.fs.readBytes(file.target, exec.signal, MAX_WORKSPACE_FILE_BYTES)
      if (hashBytes(bytes) !== file.hash) throw new ToolArgsError(['local file changed during upload. Scan again'])
      // Recheck after local I/O. E2B has no conditional write across external clients.
      remote = await remoteFingerprint(sandbox, targetPath, exec.signal)
      if (!remote) {
        checkWorkspace()
        await sandbox.files.write(targetPath, new Uint8Array(bytes).buffer, { signal: exec.signal })
        uploaded.push(file.path)
        // Include new files in the snapshot. Only preexisting duplicates are eligible for replacement.
        existing.set(file.path, { kind: 'file', size: bytes.byteLength, hash: file.hash })
        continue
      }
      existing.set(file.path, remote)
    }
    if (remote.kind === 'other') blockedPaths.push(file.path)
    else if (remote.hash === file.hash) unchangedPaths.push(file.path)
    else conflictingPaths.push(file.path)
  }
  const skipped = [...unchangedPaths, ...conflictingPaths, ...blockedPaths].sort()
  const result = {
    ...destination, uploaded: uploaded.length, uploaded_paths: uploaded,
    unchanged: unchangedPaths.length, unchanged_paths: unchangedPaths, skipped_paths: skipped,
    conflicts: conflictingPaths, blocked_paths: blockedPaths,
  }
  if (!skipped.length) return { ...result, status: 'uploaded' }
  if (!unchangedPaths.length && !conflictingPaths.length) {
    return { ...result, status: 'blocked', message: 'Blocked paths cannot be replaced.' }
  }
  const id = randomUUID()
  pendingScans.set(id, {
    sessionId, sandbox: new WeakRef(sandbox), rootKey: root.targetKey,
    files: new Map(files.map(file => [file.path, file])), existing,
    unchangedPaths: [...unchangedPaths], conflictingPaths: [...conflictingPaths], blockedPaths: [...blockedPaths],
    expiresAt: Date.now() + 10 * 60_000,
  })
  prunePendingScans(pendingScans)
  return {
    ...result, status: 'duplicates', scan_id: id,
    message: 'Skipped duplicates. To replace selected files within 10 minutes, pass overwrite_scan_id and exact overwrite_paths from conflicts or unchanged_paths. Blocked paths cannot be replaced.',
  }
}
