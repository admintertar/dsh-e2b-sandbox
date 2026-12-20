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
import { uploadFileAtomically } from './transfer-file.js'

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
    const uploadedPaths: string[] = []
    let confirmedBytes = 0
    const failures: Array<{ path: string, status: string, confirmed_bytes: number, stage: string, cleanup_failed_paths: string[], failure: string }> = []
    for (const [index, path] of [...requested].entries()) {
      if (exec.signal.aborted) {
        for (const remaining of [...requested].slice(index)) failures.push({ path: remaining, status: 'cancelled', confirmed_bytes: 0, stage: 'chunks', cleanup_failed_paths: [], failure: 'Upload cancelled before this file started.' })
        break
      }
      const previous = pending.files.get(path)
      const local = current.get(path)
      const expectedFingerprint = expectedRemote.get(path)
      if (previous === undefined || local === undefined || expectedFingerprint === undefined) {
        failures.push({ path, status: 'stale_confirmation', confirmed_bytes: 0, stage: 'recheck', cleanup_failed_paths: [], failure: 'The confirmation no longer matches the scanned workspace.' })
        continue
      }
      const outcome = await attemptUploadFile(ctx, sandbox, local, expectedFingerprint, pending.expiresAt, exec.signal, checkWorkspace)
      confirmedBytes += outcome.confirmedBytes
      if (outcome.status === 'uploaded') {
        uploaded += 1
        uploadedPaths.push(path)
      } else failures.push({ path, status: outcome.status, confirmed_bytes: outcome.confirmedBytes, stage: outcome.stage, cleanup_failed_paths: outcome.cleanupFailedPaths, failure: outcome.failure })
      for (const temporaryPath of outcome.cleanupFailedPaths) failures.push({
        path, status: 'cleanup_failed', confirmed_bytes: outcome.confirmedBytes,
        stage: outcome.stage, cleanup_failed_paths: [temporaryPath], failure: 'Temporary upload data could not be removed.',
      })
      if (exec.signal.aborted) {
        for (const remaining of [...requested].slice(index + 1)) failures.push({ path: remaining, status: 'cancelled', confirmed_bytes: 0, stage: 'chunks', cleanup_failed_paths: [], failure: 'Upload cancelled before this file started.' })
        break
      }
    }
    const skippedPaths = [...pending.unchangedPaths, ...pending.conflictingPaths, ...pending.blockedPaths]
      .filter(path => !requested.has(path)).sort()
    const unchangedPaths = pending.unchangedPaths.filter(path => !requested.has(path))
    return {
      status: failures.length ? 'partial' : 'uploaded', ...destination, uploaded, uploaded_paths: uploadedPaths, unchanged: unchangedPaths.length,
      confirmed_bytes: confirmedBytes, failed_files: failures,
      unchanged_paths: unchangedPaths, skipped_paths: skippedPaths,
      conflicts: [], blocked_paths: pending.blockedPaths,
      message: failures.length
        ? 'Some selected files did not complete. Review failed_files and rescan before retrying.'
        : 'Selected duplicate files were replaced. All other duplicate files were skipped.',
    }
  }
  const uploaded: string[] = []
  const unchangedPaths: string[] = []
  const conflictingPaths: string[] = []
  const blockedPaths: string[] = []
  await ensureWorkspaceDirectory(sandbox, exec.signal)
  for (const file of files) await ensureWorkspaceParents(sandbox, file.path, exec.signal)
  const existing = await inspectRemotePaths(sandbox, files.map(file => file.path), exec.signal)
  let confirmedBytes = 0
  const failures: Array<{ path: string, status: string, confirmed_bytes: number, stage: string, cleanup_failed_paths: string[], failure: string }> = []
  for (const [index, file] of files.entries()) {
    if (exec.signal.aborted) {
      for (const remaining of files.slice(index)) failures.push({ path: remaining.path, status: 'cancelled', confirmed_bytes: 0, stage: 'chunks', cleanup_failed_paths: [], failure: 'Upload cancelled before this file started.' })
      break
    }
    const targetPath = WORKSPACE_DIR + '/' + file.path
    const remote = existing.get(file.path)
    if (!remote) {
      const outcome = await attemptUploadFile(ctx, sandbox, file, undefined, undefined, exec.signal, checkWorkspace)
      confirmedBytes += outcome.confirmedBytes
      if (outcome.status === 'uploaded') {
        uploaded.push(file.path)
        existing.set(file.path, { kind: 'file', size: file.size, hash: file.hash })
      }
      else failures.push({ path: file.path, status: outcome.status, confirmed_bytes: outcome.confirmedBytes, stage: outcome.stage, cleanup_failed_paths: outcome.cleanupFailedPaths, failure: outcome.failure })
      for (const temporaryPath of outcome.cleanupFailedPaths) failures.push({
        path: file.path, status: 'cleanup_failed', confirmed_bytes: outcome.confirmedBytes,
        stage: outcome.stage, cleanup_failed_paths: [temporaryPath], failure: 'Temporary upload data could not be removed.',
      })
      continue
    }
    if (remote.kind === 'other') blockedPaths.push(file.path)
    else if (remote.hash === file.hash) unchangedPaths.push(file.path)
    else conflictingPaths.push(file.path)
  }
  const skipped = [...unchangedPaths, ...conflictingPaths, ...blockedPaths].sort()
  const result = {
    ...destination, uploaded: uploaded.length, uploaded_paths: uploaded,
    confirmed_bytes: confirmedBytes, failed_files: failures,
    unchanged: unchangedPaths.length, unchanged_paths: unchangedPaths, skipped_paths: skipped,
    conflicts: conflictingPaths, blocked_paths: blockedPaths,
  }
  if (!skipped.length) return {
    ...result, status: failures.length ? 'partial' : 'uploaded',
    ...(failures.length ? { message: 'Some files did not complete. Review failed_files and rescan before retrying.' } : {}),
  }
  if (!unchangedPaths.length && !conflictingPaths.length) {
    return { ...result, status: failures.length ? 'partial' : 'blocked', message: 'Blocked paths cannot be replaced.' }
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
    ...result, status: failures.length ? 'partial' : 'duplicates', scan_id: id,
    message: failures.length
      ? 'Some files did not complete. Review failed_files. To replace selected conflicts, confirm this scan_id and exact overwrite_paths after reviewing the partial results.'
      : 'Skipped duplicates. To replace selected files within 10 minutes, pass overwrite_scan_id and exact overwrite_paths from conflicts or unchanged_paths. Blocked paths cannot be replaced.',
  }
}

async function uploadConfirmedFile(
  ctx: Context, sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, file: LocalFile,
  expectedRemote: Awaited<ReturnType<typeof remoteFingerprint>>, expiresAt: number | undefined,
  signal: AbortSignal, checkWorkspace: () => void,
 ) {
  const bytes = await ctx.fs.readBytes(file.target, signal, MAX_WORKSPACE_FILE_BYTES)
  if (hashBytes(bytes) !== file.hash) throw new ToolArgsError(['local file changed since the scan: ' + file.path + '; scan again before upload'])
  if (expiresAt !== undefined && Date.now() >= expiresAt) throw new ToolArgsError(['overwrite confirmation expired; scan again before upload'])
  const targetPath = WORKSPACE_DIR + '/' + file.path
  const currentRemote = await remoteFingerprint(sandbox, targetPath, signal)
  if (!sameFingerprint(expectedRemote, currentRemote)) throw new ToolArgsError(['remote file changed since the scan: ' + file.path + '; scan again before upload'])
  await ensureWorkspaceParents(sandbox, file.path, signal)
  return uploadFileAtomically(sandbox, targetPath, bytes, file.hash, expectedRemote, signal, checkWorkspace)
}

async function attemptUploadFile(
  ctx: Context, sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, file: LocalFile,
  expectedRemote: Awaited<ReturnType<typeof remoteFingerprint>>, expiresAt: number | undefined,
  signal: AbortSignal, checkWorkspace: () => void,
) {
  try {
    return await uploadConfirmedFile(ctx, sandbox, file, expectedRemote, expiresAt, signal, checkWorkspace)
  } catch {
    return {
      status: signal.aborted ? 'cancelled' as const : 'failed' as const, confirmedBytes: 0,
      stage: 'recheck' as const, cleanupFailedPaths: [],
      failure: signal.aborted
        ? 'Upload cancelled before this file completed.'
        : 'The source or remote target could not be revalidated. Rescan before retrying.',
    }
  }
}

function sameFingerprint(before: Awaited<ReturnType<typeof remoteFingerprint>>, after: Awaited<ReturnType<typeof remoteFingerprint>>): boolean {
  if (before === undefined || after === undefined) return before === after
  return before.kind === after.kind && before.size === after.size && before.hash === after.hash
}
