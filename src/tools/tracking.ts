import { randomUUID } from 'node:crypto'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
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
  const selected = runtime.panel.snapshot(sessionId).sandbox
  const foreground = tool === 'e2b_run_command' && (args as { background?: unknown } | null)?.background !== true
  let sandboxId: string | undefined
  if (tool === 'e2b_connect_sandbox' || tool === 'e2b_get_sandbox_info') {
    const target = (args as { sandbox_id?: unknown } | null)?.sandbox_id
    if (typeof target === 'string' && /^[a-z0-9_-]{1,256}$/iu.test(target)) sandboxId = target
  } else if (tool !== 'e2b_create_sandbox' && tool !== 'e2b_list_sandboxes') {
    sandboxId = selected?.sandboxId
  }
  exec.signal.throwIfAborted()
  const commandPreview = sandboxId && foreground ? safeCommandPreview(args) : undefined
  const callId = exec.callId ?? randomUUID()
  const finish = runtime.panel.start(sessionId, {
    id: callId, tool, ...(sandboxId ? { sandboxId } : {}),
    ...(commandPreview ? { commandPreview } : {}),
  })
  const abort = () => finish('canceled')
  exec.signal.addEventListener('abort', abort, { once: true })
  try {
    const value = await execute()
    const result = value as { exitCode?: number, status?: string }
    const command = foreground && selected?.selectionId
      ? runtime.commandOutput.summary(sessionId, selected.selectionId, callId)
      : undefined
    if (command?.status === 'canceled') finish('canceled')
    else if (value === false || result.exitCode || result.status === 'blocked' || result.status === 'conflict') {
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
