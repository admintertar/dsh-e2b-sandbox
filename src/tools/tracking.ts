import { randomUUID } from 'node:crypto'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { UploadProgress } from '../panel-types.js'
import type { SandboxRuntime } from '../runtime.js'

function safeCommandPreview(args: unknown): string | undefined {
  const value = (args as { command?: unknown } | null)?.command
  if (typeof value !== 'string' || value.length > 80 || /[\r\n]/u.test(value)) return
  const command = value.trim().replace(/[ \t]+/gu, ' ')
  if (/^(?:npm|pnpm|yarn|bun) (?:run )?(?:build|test|start|dev|lint|typecheck|install|ci)$/u.test(command)) return command
  if (/^(?:git (?:status|diff|log)|(?:python3?|node|npm) --version|pwd|ls|pytest|make|cargo (?:build|test))$/u.test(command)) return command
}

/** Start timing after the DSH dispatch gate, retaining only safe operation metadata. */
export async function trackTool(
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
  const upload: UploadProgress | undefined = tool === 'e2b_upload_workspace' ? {
    stage: 'scan', confirmedBytes: 0, uploaded: 0, failed: 0, canceled: 0, cleanupFailed: 0,
    fileIndex: 0, fileCount: 0, fileBytes: 0, fileConfirmedBytes: 0,
  } : undefined
  const finish = runtime.panel.start(sessionId, {
    id: exec.callId ?? randomUUID(), tool, ...(sandboxId ? { sandboxId } : {}),
    ...(commandPreview ? { commandPreview } : {}),
    ...(upload && { upload }),
  })
  const abort = () => {
    // An in-flight write or replacement can still succeed. Wait for cleanup and its actual result.
    if (upload) runtime.panel.updateUpload(sessionId, exec.callId, { cancelRequested: true })
    else finish('canceled')
  }
  exec.signal.addEventListener('abort', abort, { once: true })
  try {
    const value = await execute()
    const result = value as { exitCode?: number, status?: string, failed_files?: { status: string }[] }
    if (upload && result.failed_files?.some(file => file.status === 'cancelled')) {
      finish('canceled')
    } else if (value === false || result.exitCode || result.status === 'blocked' || result.status === 'conflict' || result.status === 'partial') {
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
