/** Agent-facing E2B sandbox management, workspace transfer, command, and file tools. */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import { randomUUID } from 'node:crypto'
import { isAbsolute, posix, relative, resolve, sep } from 'node:path'
import { FileType } from 'e2b'
import type { FsTarget } from '@deepseek-ai/dsh-fs'
import type { SandboxRuntime, SandboxView } from './runtime.js'
import { hashBytes, MAX_WORKSPACE_FILE_BYTES, remoteFingerprint, transferFile, type RemoteFingerprint, type UploadProgress } from './transfer.js'
import { PLUGIN_ID } from './plugin-id.js'

const RESULT_OBJECT = { type: 'json' as const }
const EMPTY_RESULT = { type: 'json' as const }
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024
const WORKSPACE_DIR = '/home/user/workspace'
const MAX_WORKSPACE_FILES = 10_000
const MAX_WORKSPACE_BYTES = 256 * 1024 * 1024

function sameCommandRequest(args: unknown): boolean {
  const command = (args as { command?: unknown } | null)?.command
  const cwd = (args as { cwd?: unknown } | null)?.cwd
  return typeof command === 'string' && (cwd === undefined || typeof cwd === 'string')
}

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
    isConcurrencySafe: sameCommandRequest,
    timeoutMs: 120_000,
    async execute(args, exec) {
      if (args.cwd !== undefined && !posix.isAbsolute(args.cwd)) throw new ToolArgsError(['cwd must be an absolute path inside the sandbox'])
      const result = await runtime.run(requireAgent(exec), args.command, args.cwd, exec.signal, exec.callId, safeCommandPreview(args))
      return { ...result, truncated: result.truncated ?? false }
    },
  }))

  register(defineTool({
    name: 'e2b_start_background_command',
    description: 'Start an ordinary background command in the selected sandbox and return its task reference immediately. Use e2b_list_background_tasks to query it and e2b_send_background_input only when stdin was opened at launch. Background commands have no plugin lifetime deadline by default. The sandbox lease still limits process lifetime.',
    parameters: {
      command: { type: 'string', required: true, description: 'Shell command to run in the sandbox.' },
      cwd: { type: 'string', description: 'Optional absolute working directory inside the sandbox.' },
      stdin: { type: 'boolean', description: 'Open standard input before start so later input can be sent. Defaults to false.' },
      timeout_ms: { type: 'integer', description: 'Optional task deadline in milliseconds. On expiry the manager verifies and stops only this process.' },
    },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(args, exec) {
      if (args.cwd !== undefined && !posix.isAbsolute(args.cwd)) throw new ToolArgsError(['cwd must be an absolute path inside the sandbox'])
      if (args.stdin !== undefined && typeof args.stdin !== 'boolean') throw new ToolArgsError(['stdin must be a boolean'])
      if (args.timeout_ms !== undefined && (!Number.isSafeInteger(args.timeout_ms) || args.timeout_ms < 1_000 || args.timeout_ms > 604_800_000)) {
        throw new ToolArgsError(['timeout_ms must be an integer from 1000 to 604800000'])
      }
      const task = await runtime.runBackgroundTool(
        requireAgent(exec), args.command, args.cwd, exec.signal, exec.callId ?? randomUUID(), safeCommandPreview(args),
        { stdinOpen: args.stdin === true, timeoutMs: args.timeout_ms },
      )
      return { task_id: task.id, status: task.status, started_at: task.startedAt,
        stdin_open: task.stdinOpen,
        ...(task.timeoutAt === undefined ? {} : { timeout_at: task.timeoutAt }),
        ...(task.sandboxEndAt === undefined ? {} : { sandbox_end_at: task.sandboxEndAt }), }
    },
  }))

  register(defineTool({
    name: 'e2b_list_background_tasks',
    description: 'List background commands registered by this plugin in the selected session and sandbox, including task status, elapsed time, exit code, bounded recent output, and any output gap after reconnection.',
    parameters: {},
    output: { schema: { type: 'array', items: RESULT_OBJECT }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 20_000,
    async execute(_args, exec) {
      const tasks = await runtime.listBackground(requireAgent(exec), exec.signal)
      return tasks.map(task => ({
        task_id: task.id, call_id: task.callId, ...(task.commandPreview === undefined ? {} : { command: task.commandPreview }),
        status: task.status, elapsed_ms: Math.max(0, (task.endedAt ?? Date.now()) - task.startedAt),
        started_at: task.startedAt,
        ...(task.endedAt === undefined ? {} : { ended_at: task.endedAt }),
        ...(task.exitCode === undefined ? {} : { exit_code: task.exitCode }),
        stdin_open: task.stdinOpen, identity_verified: task.identityVerified, history_gap: task.historyGap,
        ...(task.timeoutAt === undefined ? {} : { timeout_at: task.timeoutAt }),
        ...(task.sandboxEndAt === undefined ? {} : { sandbox_end_at: task.sandboxEndAt }), truncated: task.truncated,
        stdout_stderr: task.chunks.map(chunk => ({ stream: chunk.stream, text: chunk.text, at: chunk.at })),
        ...(task.stderrTail === undefined ? {} : { stderr_tail: task.stderrTail }),
      }))
    },
  }))

  register(defineTool({
    name: 'e2b_send_background_input',
    description: 'Send text to a running ordinary background command. It succeeds only if the command was started with stdin open and the Host can still verify its registered task identity. PTY input is separate.',
    parameters: {
      task_id: { type: 'string', required: true, description: 'Opaque task_id returned by e2b_start_background_command.' },
      input: { type: 'string', required: true, description: 'Text to send to the open stdin stream.' },
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    host: 'independent',
    timeoutMs: 15_000,
    async execute(args, exec) {
      if (typeof args.task_id !== 'string' || !args.task_id.trim()) throw new ToolArgsError(['task_id must be a non-empty string'])
      if (typeof args.input !== 'string' || !args.input.length || args.input.length > 16_384) throw new ToolArgsError(['input must be a non-empty string up to 16384 characters'])
      const context = await runtime.selectionForBackground(requireAgent(exec), exec.signal)
      const result = await runtime.sendBackgroundInput(args.task_id, args.input, context.sessionId, context.sandboxId, context.selectionId, exec.signal)
      if (result !== 'ok') {
        if (result === 'unsupported') throw new Error('Standard input was not opened for this task')
        if (result === 'unverified') throw new Error('Task identity could not be verified, so input was rejected')
        if (result === 'stale') throw new Error('Task was not found or has ended')
        throw new Error('Input failed while the task was running')
      }
      return 'Input sent'
    },
  }))

  register(defineTool({
    name: 'e2b_stop_background_task',
    description: 'Stop one verified ordinary background task and wait for its remote end event. Other tasks in the sandbox keep running.',
    parameters: { task_id: { type: 'string', required: true, description: 'Opaque task_id returned by e2b_start_background_command.' } },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    host: 'independent',
    timeoutMs: 20_000,
    async execute(args, exec) {
      if (typeof args.task_id !== 'string' || !args.task_id.trim()) throw new ToolArgsError(['task_id must be a non-empty string'])
      const context = await runtime.selectionForBackground(requireAgent(exec), exec.signal)
      const result = await runtime.stopBackground(args.task_id, context.sessionId, context.sandboxId, context.selectionId, exec.signal)
      if (result !== 'ok') {
        if (result === 'unverified') throw new Error('Task identity could not be verified, so it was not stopped')
        if (result === 'stale') throw new Error('Task was not found or has ended')
        if (result === 'busy') throw new Error('Task is already stopping')
        throw new Error('Task stop failed and can be retried')
      }
      return 'Task stopped'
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
          uploaded_bytes: { type: 'integer', required: true },
          cleanup_failed_paths: { type: 'array', items: { type: 'string' }, required: true },
          failed_path: { type: 'string' },
          failed_phase: { type: 'string' },
          failed_chunk: { type: 'integer' },
          confirmed_bytes: { type: 'integer' },
          total_bytes: { type: 'integer' },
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
    if (value === false || result.exitCode || result.status === 'blocked' || result.status === 'conflict' || result.status === 'failed') {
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
    return uploadWorkspaceLocked(ctx, runtime, sandbox, pendingScans, scanId, overwritePaths, agent, exec)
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
  ctx: Context, runtime: SandboxRuntime, sandbox: Awaited<ReturnType<SandboxRuntime['selected']>>, pendingScans: Map<string, PendingScan>,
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
  const selected = runtime.panel.snapshot(sessionId).sandbox
  const cwd = await ctx.workingDirectory.ensure(agent, exec.signal)
  const checkWorkspace = () => {
    exec.signal.throwIfAborted()
    if (selected && runtime.panel.snapshot(sessionId).sandbox?.selectionId !== selected.selectionId) {
      throw new ToolArgsError(['the selected sandbox changed during upload. Scan again'])
    }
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
  const local = new Map(files.map(file => [file.path, file]))
  if (pending) {
    if (!sameManifest(pending.files, local)) {
      throw new ToolArgsError(['the workspace changed since the scan; scan again before uploading'])
    }
    await verifyWorkspaceParents(sandbox, files, exec.signal)
  } else {
    await ensureWorkspaceDirectory(sandbox, exec.signal)
    for (const file of files) await ensureWorkspaceParents(sandbox, file.path, exec.signal)
  }
  const existing = await inspectRemotePaths(sandbox, [...local.keys()], exec.signal)
  if (pending && !sameRemoteManifest(pending.existing, existing)) {
    throw new ToolArgsError(['the sandbox files changed since the scan; scan again before uploading'])
  }

  const uploaded: string[] = []
  let uploadedBytes = 0
  const cleanupFailed: string[] = []
  const unchangedPaths = pending?.unchangedPaths.filter(path => !requested.has(path)) ?? []
  const conflictingPaths = pending?.conflictingPaths.filter(path => !requested.has(path)) ?? []
  const blockedPaths = pending?.blockedPaths ?? []
  function summary() {
    return {
      ...destination, uploaded: uploaded.length, uploaded_paths: uploaded, uploaded_bytes: uploadedBytes,
      cleanup_failed_paths: cleanupFailed, unchanged: unchangedPaths.length, unchanged_paths: unchangedPaths,
      skipped_paths: [...unchangedPaths, ...conflictingPaths, ...blockedPaths].sort(),
      conflicts: conflictingPaths, blocked_paths: blockedPaths,
    }
  }
  const checkSource = () => {
    checkWorkspace()
    if (pending && Date.now() >= pending.expiresAt) throw new ToolArgsError(['confirmation expired. Scan again'])
  }
  const progress = (state: UploadProgress) => runtime.panel.uploadProgress(sessionId, exec.callId, state)
  for (const path of pending ? requested : local.keys()) {
    const file = local.get(path)!
    const target = WORKSPACE_DIR + '/' + path
    try {
      checkSource()
      let remote = existing.get(path)
      let bytes: Uint8Array | undefined
      if (pending || !remote) {
        await verifyWorkspaceParents(sandbox, [file], exec.signal)
        bytes = await ctx.fs.readBytes(file.target, exec.signal, MAX_WORKSPACE_FILE_BYTES)
        if (hashBytes(bytes) !== file.hash) throw new ToolArgsError(['local file changed during upload. Scan again'])
        if (!pending) remote = await remoteFingerprint(sandbox, target, exec.signal)
      }
      if (!pending && remote) {
        existing.set(path, remote)
        if (remote.kind === 'other') blockedPaths.push(path)
        else if (remote.hash === file.hash) unchangedPaths.push(path)
        else conflictingPaths.push(path)
        continue
      }
      const transfer = await transferFile(sandbox, target, bytes!, {
        signal: exec.signal, provider: selected?.provider ?? 'custom', hash: file.hash, expected: remote,
        checkSource, checkParents: () => verifyWorkspaceParents(sandbox, [file], exec.signal), progress,
      })
      if (!transfer.cleaned) cleanupFailed.push(path)
      if (!transfer.ok) {
        return {
          ...summary(), status: 'failed', failed_path: path, failed_phase: transfer.phase,
          failed_chunk: transfer.chunk, confirmed_bytes: transfer.confirmed, total_bytes: transfer.total,
          message: transfer.reason + '. Rescan with {} and review conflicts before retrying.',
        }
      }
      uploaded.push(path)
      uploadedBytes += file.size
      // Include new files in the snapshot, but only preexisting duplicates can be confirmed.
      existing.set(path, { kind: 'file', size: file.size, hash: file.hash })
    } catch (error) {
      if (!uploaded.length && error instanceof ToolArgsError) throw error
      return {
        ...summary(), status: 'failed', failed_path: path, failed_phase: 'prepare',
        message: 'File preparation failed. Rescan with {} and review conflicts before retrying.',
      }
    }
  }
  const result = summary()
  if (pending) {
    return {
      ...result, status: 'uploaded', conflicts: [],
      message: 'Selected duplicate files were replaced. All other duplicate files were skipped.',
    }
  }
  const skipped = result.skipped_paths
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
    if (size > MAX_WORKSPACE_FILE_BYTES) {
      throw new ToolArgsError([`${filePath} exceeds the 64 MiB workspace upload file limit. Reduce it or use configured external storage.`])
    }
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
