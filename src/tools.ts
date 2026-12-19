/** Agent-facing E2B sandbox management, workspace transfer, command, and file tools. */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import { createHash, randomUUID } from 'node:crypto'
import { isAbsolute, posix, relative, resolve, sep } from 'node:path'
import { FileType } from 'e2b'
import type { FsTarget } from '@deepseek-ai/dsh-fs'
import type { SandboxRuntime, SandboxView } from './runtime.js'
import { PLUGIN_ID } from './plugin-id.js'

const RESULT_OBJECT = { type: 'json' as const }
const EMPTY_RESULT = { type: 'json' as const }
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024
const WORKSPACE_DIR = '/home/user/workspace'
const MAX_WORKSPACE_FILE_BYTES = 64 * 1024 * 1024
const MAX_WORKSPACE_FILES = 10_000
const MAX_WORKSPACE_BYTES = 256 * 1024 * 1024
const MAX_COMMAND_OUTPUT_CHARS = 100_000

/** Register all E2B tools for the calling Host plugin fiber. */
export function registerTools(ctx: Context, runtime: SandboxRuntime): void {
  const pendingScans = new Map<string, PendingScan>()
  const uploadLocks = new Map<string, Promise<void>>()
  const registrations: Array<() => void> = []
  const register = (tool: ReturnType<typeof defineTool>): void => {
    registrations.push(ctx.tools.register({
      ...tool,
      execute: (args, exec) => trackTool(runtime, tool.name, args, exec, () => tool.execute(args, exec)),
    }))
  }
  register(defineTool({
    name: 'e2b_create_sandbox',
    description: 'Create an E2B-compatible sandbox and select it for this session.',
    parameters: { template: { type: 'string', description: 'Optional configured template ID override.' } },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 180_000,
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const template = args.template?.trim() || undefined
      return sandboxView(await runtime.create(agent, template, exec.signal))
    },
  }))

  register(defineTool({
    name: 'e2b_list_sandboxes',
    description: 'List up to 50 sandboxes visible to the configured E2B API key.',
    parameters: {},
    output: { schema: { type: 'array', items: RESULT_OBJECT }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(_args, exec) { return (await runtime.list(exec.signal)).map(sandboxView) },
  }))

  register(defineTool({
    name: 'e2b_connect_sandbox',
    description: 'Connect to a sandbox ID and select it for this session. Connecting a paused sandbox resumes it.',
    parameters: { sandbox_id: { type: 'string', required: true, description: 'Sandbox ID visible to the configured E2B API key.' } },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(args, exec) { return sandboxView(await runtime.connect(requireAgent(exec), args.sandbox_id, exec.signal)) },
  }))

  register(defineTool({
    name: 'e2b_get_sandbox_info',
    description: 'Get current lifecycle information for a sandbox ID.',
    parameters: { sandbox_id: { type: 'string', required: true, description: 'Sandbox ID to inspect.' } },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) { return sandboxView(await runtime.getInfo(args.sandbox_id, exec.signal)) },
  }))

  register(defineTool({
    name: 'e2b_pause_sandbox',
    description: 'Pause the sandbox selected in this session. A paused Aliyun sandbox retains files and may still incur storage charges.',
    parameters: {},
    output: { schema: { type: 'boolean' }, render: (_args, value) => [{ type: 'text', text: `Paused: ${String(value)}` }] },
    host: 'independent',
    async execute(_args, exec) { return runtime.pause(requireAgent(exec), exec.signal) },
  }))

  register(defineTool({
    name: 'e2b_resume_sandbox',
    description: 'Resume the sandbox selected in this session.',
    parameters: {},
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(_args, exec) { return sandboxView(await runtime.resume(requireAgent(exec), exec.signal)) },
  }))

  register(defineTool({
    name: 'e2b_destroy_sandbox',
    description: 'Permanently destroy the sandbox selected in this session.',
    parameters: {},
    output: { schema: { type: 'boolean' }, render: (_args, value) => [{ type: 'text', text: `Destroyed: ${String(value)}` }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(_args, exec) { return runtime.destroy(requireAgent(exec), exec.signal) },
  }))

  register(defineTool({
    name: 'e2b_run_command',
    description: 'Run a shell command in the sandbox selected in this session.',
    parameters: {
      command: { type: 'string', required: true, description: 'Shell command to run inside the selected sandbox.' },
      cwd: { type: 'string', description: 'Optional absolute working directory inside the sandbox.' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          exitCode: { type: 'integer', required: true },
          stdout: { type: 'string', required: true },
          stderr: { type: 'string', required: true },
          truncated: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    host: 'independent',
    timeoutMs: 120_000,
    async execute(args, exec) {
      if (args.cwd !== undefined && !posix.isAbsolute(args.cwd)) throw new ToolArgsError(['cwd must be an absolute path inside the sandbox'])
      const result = await runtime.run(requireAgent(exec), args.command, args.cwd, exec.signal)
      const stdout = result.stdout.slice(0, MAX_COMMAND_OUTPUT_CHARS)
      const remaining = Math.max(0, MAX_COMMAND_OUTPUT_CHARS - stdout.length)
      const stderr = result.stderr.slice(0, remaining)
      return { exitCode: result.exitCode, stdout, stderr, truncated: stdout.length < result.stdout.length || stderr.length < result.stderr.length }
    },
  }))

  register(defineTool({
    name: 'e2b_read_file',
    description: 'Read a UTF-8 text file from the sandbox selected in this session.',
    parameters: { path: { type: 'string', required: true, description: 'Absolute sandbox path to a regular UTF-8 text file.' } },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { content: { type: 'string', required: true }, truncated: { type: 'boolean', required: true } } },
      render: (_args, value) => [{ type: 'text', text: value.content }],
    },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(args, exec) {
      const sandboxPath = absoluteSandboxPath(args.path)
      const sandbox = await runtime.selected(requireAgent(exec), exec.signal)
      const info = await sandbox.files.getInfo(sandboxPath, { signal: exec.signal })
      if (info.type !== 'file') throw new ToolArgsError(['path must point to a regular file'])
      if (info.size > MAX_TEXT_FILE_BYTES) throw new ToolArgsError([`file exceeds the ${MAX_TEXT_FILE_BYTES} byte text limit`])
      const content = await sandbox.files.read(sandboxPath, { format: 'text', signal: exec.signal })
      return { content, truncated: false }
    },
  }))

  register(defineTool({
    name: 'e2b_write_file',
    description: 'Write a UTF-8 text file in the sandbox selected in this session.',
    parameters: {
      path: { type: 'string', required: true, description: 'Absolute file path inside the sandbox.' },
      content: { type: 'string', required: true, description: 'Complete UTF-8 text content to write.' },
      overwrite: { type: 'boolean', description: 'Explicitly confirm replacing an existing remote file.' },
    },
    output: { schema: EMPTY_RESULT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(args, exec) {
      const sandboxPath = absoluteSandboxPath(args.path)
      const sandbox = await runtime.selected(requireAgent(exec), exec.signal)
      return withUploadLock(uploadLocks, sandbox.sandboxId, async () => {
        const exists = await sandbox.files.exists(sandboxPath, { signal: exec.signal })
        if (exists && args.overwrite !== true) {
          return { status: 'conflict', path: sandboxPath, message: 'Review the existing file before retrying with overwrite: true.' }
        }
        await sandbox.files.write(sandboxPath, args.content, { signal: exec.signal })
        return exists ? { status: 'updated', path: sandboxPath, message: '' } : { status: 'created', path: sandboxPath, message: '' }
      })
    },
  }))

  register(defineTool({
    name: 'e2b_upload_workspace',
    description: 'Upload new files from the DSH session workspace to /home/user/workspace in the selected sandbox. Excludes .git, node_modules, links, .env files and common private key names. Existing paths are reported and skipped. Tell the user which duplicates you will skip or replace. If intent is unclear or valuable data could be lost, ask first. To replace files call again with overwrite_scan_id set to the returned scan_id and exact overwrite_paths.',
    parameters: {
      overwrite_scan_id: { type: 'string', description: 'Scan ID returned by a previous upload call.' },
      overwrite_paths: { type: 'array', items: { type: 'string' }, description: 'Exact conflicting relative paths the Agent has chosen to overwrite.' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          status: { type: 'string', required: true },
          sandbox_id: { type: 'string', required: true },
          workspace_dir: { type: 'string', required: true },
          uploaded_paths: { type: 'array', items: { type: 'string' }, required: true },
          scan_id: { type: 'string' },
          uploaded: { type: 'integer', required: true },
          unchanged: { type: 'integer', required: true },
          unchanged_paths: { type: 'array', items: { type: 'string' }, required: true },
          skipped_paths: { type: 'array', items: { type: 'string' }, required: true },
          conflicts: { type: 'array', items: { type: 'string' }, required: true },
          blocked_paths: { type: 'array', items: { type: 'string' }, required: true },
          message: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    // Use DSH's local-host dispatch so remote sessions never fall back to local files.
    timeoutMs: 180_000,
    async execute(args, exec) {
      return uploadWorkspace(ctx, runtime, pendingScans, uploadLocks, args.overwrite_scan_id, args.overwrite_paths, exec)
    },
  }))
  ctx.effect(() => () => {
    for (const dispose of registrations.reverse()) dispose()
    pendingScans.clear()
  }, `${PLUGIN_ID}: agent tools`)
}

/** Only recognize complete, common command forms. Never transmit arbitrary arguments or paths. */
function safeCommandPreview(args: unknown): string | undefined {
  const value = (args as { command?: unknown } | null)?.command
  if (typeof value !== 'string' || value.length > 80 || /[\r\n]/u.test(value)) return
  const command = value.trim().replace(/[ \t]+/gu, ' ')
  if (/^(?:npm|pnpm|yarn|bun) (?:run )?(?:build|test|start|dev|lint|typecheck|install|ci)$/u.test(command)) return command
  if (/^(?:git (?:status|diff|log)|(?:python3?|node|npm) --version|pwd|ls|pytest|make|cargo (?:build|test))$/u.test(command)) return command
}

/** Start timing after the DSH dispatch gate, retaining only safe operation metadata. */
async function trackTool(
  runtime: SandboxRuntime, tool: string, args: unknown, exec: ToolRunContext, execute: () => Promise<unknown>,
): Promise<unknown> {
  const session = exec.agent?.session
  if (!session) return execute()
  const sessionId = String(session.id)
  let sandboxId: string | undefined
  if (tool === 'e2b_connect_sandbox' || tool === 'e2b_get_sandbox_info') {
    const target = (args as { sandbox_id?: unknown } | null)?.sandbox_id
    if (typeof target === 'string' && /^[a-z0-9_-]{1,256}$/iu.test(target)) sandboxId = target
  } else if (tool !== 'e2b_create_sandbox' && tool !== 'e2b_list_sandboxes') {
    sandboxId = runtime.panel.snapshot(sessionId).sandbox?.sandboxId
  }
  exec.signal.throwIfAborted()
  const commandPreview = sandboxId && tool === 'e2b_run_command' ? safeCommandPreview(args) : undefined
  const finish = runtime.panel.start(sessionId, {
    id: exec.callId ?? randomUUID(), tool, ...(sandboxId ? { sandboxId } : {}),
    ...(commandPreview ? { commandPreview } : {}),
  })
  const abort = () => finish('canceled')
  exec.signal.addEventListener('abort', abort, { once: true })
  try {
    const value = await execute()
    const result = value as { exitCode?: number, status?: string }
    if (value === false || result.exitCode || result.status === 'blocked' || result.status === 'conflict') {
      finish('failed')
    } else {
      finish('done', result.status === 'duplicates' ? 'duplicates' : 'ok')
    }
    return value
  } catch (error) {
    finish(exec.signal.aborted ? 'canceled' : 'failed')
    throw error
  } finally {
    exec.signal.removeEventListener('abort', abort)
  }
}

interface LocalFile { path: string; target: FsTarget; hash: string; version: string; size: number }
interface RemoteFingerprint {
  kind: 'file' | 'other'
  size: number
  hash?: string
}
interface PendingScan {
  sessionId: string
  sandbox: WeakRef<Awaited<ReturnType<SandboxRuntime['selected']>>>
  rootKey: string
  files: Map<string, LocalFile>
  existing: Map<string, RemoteFingerprint>
  unchangedPaths: string[]
  conflictingPaths: string[]
  blockedPaths: string[]
  expiresAt: number
}

async function uploadWorkspace(
  ctx: Context, runtime: SandboxRuntime, pendingScans: Map<string, PendingScan>, uploadLocks: Map<string, Promise<void>>,
  scanId: string | undefined, overwritePaths: string[] | undefined, exec: ToolRunContext,
) {
  const agent = requireAgent(exec)
  const sandbox = await runtime.selected(agent, exec.signal)
  return withUploadLock(uploadLocks, sandbox.sandboxId, async () => {
    if (ctx.workingDirectory.host(agent.session)) {
      throw new ToolArgsError(['select a local DSH workspace before uploading'])
    }
    if (await runtime.selected(agent, exec.signal) !== sandbox) {
      throw new ToolArgsError(['the selected sandbox changed while waiting to upload. Scan again'])
    }
    return uploadWorkspaceLocked(ctx, sandbox, pendingScans, scanId, overwritePaths, agent, exec)
  })
}

/** Serialize uploads to one sandbox so overlapping scans cannot invalidate each other's checks. */
async function withUploadLock<T>(locks: Map<string, Promise<void>>, sandboxId: string, action: () => Promise<T>): Promise<T> {
  const previous = locks.get(sandboxId) ?? Promise.resolve()
  let release!: () => void
  const current = new Promise<void>(resolve => { release = resolve })
  locks.set(sandboxId, current)
  await previous
  try {
    return await action()
  } finally {
    release()
    if (locks.get(sandboxId) === current) locks.delete(sandboxId)
  }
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

/** Exclude common credential files before resolving or reading any file contents. */
const EXCLUDED_NAMES = /^(?:[.]git|node_modules|[.]ssh|[.]aws|[.]npmrc|[.]netrc|[.]env(?:[.].*)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?|.*[.](?:key|pem|p12|pfx|ppk))$/iu

interface WorkspaceSize { totalBytes: number }

async function collectFiles(ctx: Context, root: FsTarget, directory: FsTarget, files: LocalFile[], sizeBudget: WorkspaceSize, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  const entries = await ctx.fs.listDir(directory, signal)
  for (const entry of entries) {
    signal.throwIfAborted()
    if (entry.type === 'other' || EXCLUDED_NAMES.test(entry.name)) continue
    if (!entry.name || entry.name === '.' || entry.name === '..' || /[\\/\0]/u.test(entry.name)) continue
    const lexicalPath = resolve(directory.displayPath, entry.name)
    const linkInfo = await ctx.fs.lstat(lexicalPath, undefined, signal)
    if (linkInfo === undefined || linkInfo.type === 'symlink' || linkInfo.type === 'other') continue
    const target = await ctx.fs.resolve(lexicalPath, { signal })
    if (!ctx.fs.contains(root, target) || target.targetKey === directory.targetKey) continue
    if (entry.type === 'directory' || linkInfo.type === 'directory') {
      await collectFiles(ctx, root, target, files, sizeBudget, signal)
      continue
    }
    const info = await ctx.fs.stat(target, signal)
    if (info?.type !== 'file') continue
    const filePath = relative(root.displayPath, lexicalPath).split(sep).join('/')
    if (filePath.startsWith('../') || filePath === '..' || isAbsolute(filePath)) continue
    if (files.length >= MAX_WORKSPACE_FILES) throw new ToolArgsError([`workspace contains more than ${MAX_WORKSPACE_FILES} files`])
    const size = info.size ?? 0
    if (size > MAX_WORKSPACE_FILE_BYTES) throw new ToolArgsError([`file exceeds the workspace upload file limit: ${filePath}`])
    if (sizeBudget.totalBytes + size > MAX_WORKSPACE_BYTES) {
      throw new ToolArgsError([`workspace exceeds the ${MAX_WORKSPACE_BYTES} byte upload limit`])
    }
    const limit = Math.min(MAX_WORKSPACE_FILE_BYTES, MAX_WORKSPACE_BYTES - sizeBudget.totalBytes)
    const bytes = await ctx.fs.readBytes(target, signal, limit)
    if (bytes.byteLength > limit) throw new ToolArgsError(['workspace upload limit exceeded'])
    sizeBudget.totalBytes += bytes.byteLength
    const after = await ctx.fs.stat(target, signal)
    if (after?.type !== 'file' || String(after.version) !== String(info.version) || (after.size !== undefined && after.size !== bytes.byteLength)) {
      throw new ToolArgsError([`workspace file changed while scanning: ${filePath}; scan again`])
    }
    files.push({ path: filePath, target, hash: hashBytes(bytes), version: String(after.version), size: bytes.byteLength })
  }
}

function requireAgent(exec: ToolRunContext) {
  if (exec.agent === undefined) throw new ToolContextUnavailableError('E2B tools require a calling Agent')
  return exec.agent
}

function absoluteSandboxPath(path: string): string {
  if (!posix.isAbsolute(path) || path.includes('\0')) throw new ToolArgsError(['path must be an absolute path inside the sandbox'])
  const normalized = posix.resolve('/', path)
  if (normalized !== path.replace(/\/+$/u, '') && normalized !== '/') {
    throw new ToolArgsError(['path must be normalized and must not contain traversal segments'])
  }
  return normalized
}

function hashBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function prunePendingScans(scans: Map<string, PendingScan>): void {
  const now = Date.now()
  for (const [id, scan] of scans) if (scan.expiresAt <= now) scans.delete(id)
  while (scans.size > 32) {
    const oldest = scans.keys().next().value as string | undefined
    if (oldest === undefined) break
    scans.delete(oldest)
  }
}

function sameManifest(previous: Map<string, LocalFile>, current: Map<string, LocalFile>): boolean {
  if (previous.size !== current.size) return false
  for (const [path, before] of previous) {
    const after = current.get(path)
    if (after === undefined || before.target.targetKey !== after.target.targetKey || before.hash !== after.hash || before.version !== after.version || before.size !== after.size) return false
  }
  return true
}

async function remoteFingerprint(sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, path: string, signal: AbortSignal): Promise<RemoteFingerprint | undefined> {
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
async function ensureWorkspaceDirectory(sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, signal: AbortSignal): Promise<void> {
  await ensureRemoteDirectory(sandbox, '/home', signal)
  await ensureRemoteDirectory(sandbox, '/home/user', signal)
  await ensureRemoteDirectory(sandbox, WORKSPACE_DIR, signal)
}

/** Create each workspace parent independently and reject symlink or non-directory components. */
async function ensureWorkspaceParents(sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, relativePath: string, signal: AbortSignal): Promise<void> {
  const parts = relativePath.split('/')
  let current = WORKSPACE_DIR
  for (const part of parts.slice(0, -1)) {
    signal.throwIfAborted()
    current += '/' + part
    await ensureRemoteDirectory(sandbox, current, signal)
  }
}

/** Recheck every parent before consuming an overwrite confirmation. Missing or replaced parents invalidate it. */
async function verifyWorkspaceParents(
  sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, files: LocalFile[], signal: AbortSignal,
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

async function verifyRemoteDirectory(sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, path: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  if (!(await sandbox.files.exists(path, { signal }))) {
    throw new ToolArgsError([`sandbox workspace directory changed since the scan: ${path}; scan again`])
  }
  const entry = await sandbox.files.getInfo(path, { signal })
  if (entry.type !== FileType.DIR || entry.symlinkTarget !== undefined) {
    throw new ToolArgsError([`sandbox workspace path is no longer a safe directory: ${path}; scan again`])
  }
}

async function ensureRemoteDirectory(sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, path: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  if (!(await sandbox.files.exists(path, { signal }))) await sandbox.files.makeDir(path, { signal })
  const entry = await sandbox.files.getInfo(path, { signal })
  if (entry.type !== FileType.DIR || entry.symlinkTarget !== undefined) {
    throw new ToolArgsError([`workspace upload path is not a safe directory: ${path}`])
  }
}

async function inspectRemotePaths(
  sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, paths: string[], signal: AbortSignal,
): Promise<Map<string, RemoteFingerprint>> {
  const entries = new Map<string, RemoteFingerprint>()
  for (const path of paths) {
    signal.throwIfAborted()
    const current = await remoteFingerprint(sandbox, WORKSPACE_DIR + '/' + path, signal)
    if (current !== undefined) entries.set(path, current)
  }
  return entries
}

function sameRemoteManifest(before: Map<string, RemoteFingerprint>, after: Map<string, RemoteFingerprint>): boolean {
  if (before.size !== after.size) return false
  for (const [path, fingerprint] of before) {
    const current = after.get(path)
    if (current === undefined || current.kind !== fingerprint.kind || current.size !== fingerprint.size || current.hash !== fingerprint.hash) return false
  }
  return true
}

function sandboxView(value: SandboxView) {
  return { sandboxId: value.sandboxId, templateId: value.templateId, state: value.state, endAt: value.endAt }
}
