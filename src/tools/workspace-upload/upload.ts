import { randomUUID } from 'node:crypto'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { UploadProgress } from '../../panel-types.js'
import type { SandboxRuntime } from '../../runtime.js'
import { withUploadLock } from '../locks.js'
import { requireAgent } from '../shared.js'
import { collectFiles } from './file-scan.js'
import { hashBytes, prunePendingScans, sameManifest } from './manifest.js'
import {
  ensureWorkspaceDirectory, ensureWorkspaceParents, inspectRemotePaths, remoteFingerprint,
  sameRemoteManifest, verifyWorkspaceParents,
} from './remote-files.js'
import { MAX_WORKSPACE_FILE_BYTES, WORKSPACE_DIR, type LocalFile, type PendingScan, type RemoteFingerprint, type WorkspaceSize, type WorkspaceUploadState } from './types.js'
import { uploadFileAtomically, type FileTransferResult, type ReportTransfer } from './transfer-file.js'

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
      const report = (update: Partial<UploadProgress>) => runtime.panel.updateUpload(String(agent.session.id), exec.callId, update)
      return uploadWorkspaceLocked(ctx, sandbox, state.pendingScans, scanId, overwritePaths, agent, exec, report)
    })
  })
}

async function uploadWorkspaceLocked(
  ctx: Context, sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, pendingScans: Map<string, PendingScan>,
  scanId: string | undefined, overwritePaths: string[] | undefined, agent: NonNullable<ToolRunContext['agent']>, exec: ToolRunContext,
  report: (update: Partial<UploadProgress>) => void,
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
  const current = new Map(files.map(file => [file.path, file]))
  if (pending) {
    report({ stage: 'recheck' })
    if (!sameManifest(pending.files, current)) {
      throw new ToolArgsError(['the workspace changed since the scan; scan again before uploading'])
    }
    await verifyWorkspaceParents(sandbox, files, exec.signal)
  } else {
    await ensureWorkspaceDirectory(sandbox, exec.signal)
    for (const file of files) await ensureWorkspaceParents(sandbox, file.path, exec.signal)
  }
  const existing = await inspectRemotePaths(sandbox, files.map(file => file.path), exec.signal)
  if (pending && !sameRemoteManifest(pending.existing, existing)) {
    throw new ToolArgsError(['the sandbox files changed since the scan; scan again before uploading'])
  }

  const paths = [...requested]
  const unchangedPaths: string[] = []
  const conflictingPaths: string[] = []
  const blockedPaths: string[] = []
  if (!pending) {
    for (const file of files) {
      const remote = existing.get(file.path)
      if (!remote) paths.push(file.path)
      else if (remote.kind === 'other') blockedPaths.push(file.path)
      else if (remote.hash === file.hash) unchangedPaths.push(file.path)
      else conflictingPaths.push(file.path)
    }
  }

  // Only actual writes contribute to the progress denominator. Both modes use the same result ledger.
  const uploaded: string[] = []
  const failures: UploadFailure[] = []
  let confirmedBytes = 0
  let failed = 0
  let canceled = 0
  let cleanupFailed = 0
  let failureStage: UploadProgress['stage'] | undefined
  for (const [index, path] of paths.entries()) {
    if (exec.signal.aborted) {
      for (const remaining of paths.slice(index)) {
        failures.push({
          path: remaining, status: 'cancelled', confirmed_bytes: 0, stage: 'chunks',
          cleanup_failed_paths: [], failure: 'Upload cancelled before this file started.',
        })
        canceled++
      }
      report({ canceled, fileCount: paths.length })
      break
    }
    const file = current.get(path)
    const expected = pending?.existing.get(path)
    if (!file || (pending && !expected)) {
      failures.push({
        path, status: 'stale_confirmation', confirmed_bytes: 0, stage: 'recheck',
        cleanup_failed_paths: [], failure: 'The confirmation no longer matches the scanned workspace.',
      })
      failureStage ??= 'recheck'
      report({ failed: ++failed, failureStage })
      continue
    }
    report({ stage: 'recheck', fileIndex: index + 1, fileCount: paths.length, fileBytes: file.size, fileConfirmedBytes: 0 })
    const outcome = await attemptUploadFile(ctx, sandbox, file, expected, pending?.expiresAt, exec.signal, checkWorkspace,
      (stage, fileConfirmedBytes) => report({ stage, fileConfirmedBytes, confirmedBytes: confirmedBytes + fileConfirmedBytes }))
    confirmedBytes += outcome.confirmedBytes
    if (outcome.status === 'uploaded') {
      uploaded.push(path)
      existing.set(path, { kind: 'file', size: file.size, hash: file.hash })
    } else {
      if (outcome.status === 'cancelled') canceled++
      else failed++
      failureStage ??= outcome.stage
      failures.push({
        path, status: outcome.status, confirmed_bytes: outcome.confirmedBytes, stage: outcome.stage,
        cleanup_failed_paths: outcome.cleanupFailedPaths, failure: outcome.failure,
      })
    }
    for (const temporaryPath of outcome.cleanupFailedPaths) {
      cleanupFailed++
      failureStage ??= 'cleanup'
      failures.push({
        path, status: 'cleanup_failed', confirmed_bytes: outcome.confirmedBytes,
        stage: outcome.stage, cleanup_failed_paths: [temporaryPath], failure: 'Temporary upload data could not be removed.',
      })
    }
    report({ uploaded: uploaded.length, failed, canceled, cleanupFailed, failureStage })
  }
  const transfer = {
    ...destination, uploaded: uploaded.length, uploaded_paths: uploaded,
    confirmed_bytes: confirmedBytes, failed_files: failures,
  }
  if (pending) {
    const skippedPaths = [...pending.unchangedPaths, ...pending.conflictingPaths, ...pending.blockedPaths]
      .filter(path => !requested.has(path)).sort()
    const unchanged = pending.unchangedPaths.filter(path => !requested.has(path))
    return {
      ...transfer, status: failures.length ? 'partial' : 'uploaded',
      unchanged: unchanged.length, unchanged_paths: unchanged, skipped_paths: skippedPaths,
      conflicts: [], blocked_paths: pending.blockedPaths,
      message: failures.length
        ? 'Some selected files did not complete. Review failed_files and rescan before retrying.'
        : 'Selected duplicate files were replaced. All other duplicate files were skipped.',
    }
  }
  const skipped = [...unchangedPaths, ...conflictingPaths, ...blockedPaths].sort()
  const result = {
    ...transfer, unchanged: unchangedPaths.length, unchanged_paths: unchangedPaths, skipped_paths: skipped,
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
    files: current, existing,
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

interface UploadFailure {
  path: string
  status: 'failed' | 'cancelled' | 'cleanup_failed' | 'stale_confirmation'
  confirmed_bytes: number
  stage: FileTransferResult['stage']
  cleanup_failed_paths: string[]
  failure: string
}

async function uploadConfirmedFile(
  ctx: Context, sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, file: LocalFile,
  expectedRemote: RemoteFingerprint | undefined, expiresAt: number | undefined,
  signal: AbortSignal, checkWorkspace: () => void, report: ReportTransfer,
) {
  const bytes = await ctx.fs.readBytes(file.target, signal, MAX_WORKSPACE_FILE_BYTES)
  if (hashBytes(bytes) !== file.hash) throw new ToolArgsError(['local file changed since the scan: ' + file.path + '; scan again before upload'])
  if (expiresAt !== undefined && Date.now() >= expiresAt) throw new ToolArgsError(['overwrite confirmation expired; scan again before upload'])
  const targetPath = WORKSPACE_DIR + '/' + file.path
  const currentRemote = await remoteFingerprint(sandbox, targetPath, signal)
  if (!sameFingerprint(expectedRemote, currentRemote)) throw new ToolArgsError(['remote file changed since the scan: ' + file.path + '; scan again before upload'])
  await ensureWorkspaceParents(sandbox, file.path, signal)
  return uploadFileAtomically(sandbox, targetPath, bytes, file.hash, expectedRemote, signal, checkWorkspace, report)
}

async function attemptUploadFile(
  ctx: Context, sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, file: LocalFile,
  expectedRemote: RemoteFingerprint | undefined, expiresAt: number | undefined,
  signal: AbortSignal, checkWorkspace: () => void, report: ReportTransfer,
) {
  try {
    return await uploadConfirmedFile(ctx, sandbox, file, expectedRemote, expiresAt, signal, checkWorkspace, report)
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
