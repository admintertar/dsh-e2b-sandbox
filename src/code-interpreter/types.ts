import { createHash } from 'node:crypto'
import type { Sandbox, Context } from '@e2b/code-interpreter'
import type { Sandbox as BaseSandbox } from 'e2b'

export const CODE_WORKSPACE = '/home/user/workspace'
export function codeSessionWorkspace(sessionId: string): string {
  const owner = createHash('sha256').update(sessionId).digest('hex').slice(0, 24)
  return CODE_WORKSPACE + '/.dsh-code/' + owner
}
export const CODE_LANGUAGES = ['python', 'javascript', 'typescript'] as const
export type CodeLanguage = typeof CODE_LANGUAGES[number]
export type CodeAction = 'create' | 'restart' | 'release' | 'refresh'
export interface CodeTarget { sandboxId: string; selectionId: string }
export interface CodeRequest extends CodeTarget {
  action: CodeAction
  contextId?: string
  name?: string
  language?: string
}
export interface CodeIssue {
  kind: 'environment' | 'language' | 'permission' | 'connection' | 'execution' | 'stale' | 'busy' | 'invalid'
  message: string
  hint: string
}
export interface CodeContextView {
  id: string
  name: string
  language: string
  cwd: string
  status: 'ready' | 'running' | 'restarting' | 'releasing' | 'missing'
}
export interface CodeArtifact { path: string; size: number }
export interface CodeResult {
  text?: string
  json?: string
  data?: Record<string, unknown>
  formats: string[]
}
export interface CodeExecution {
  id: string
  sandboxId: string
  contextId: string
  contextName: string
  language: string
  code: string
  status: 'running' | 'done' | 'failed' | 'canceled'
  startedAt: number
  endedAt?: number
  logs: { stream: 'stdout' | 'stderr'; text: string }[]
  results: CodeResult[]
  artifacts: CodeArtifact[]
  warnings: string[]
  error?: CodeIssue
  traceback?: string
  truncated: boolean
}
export interface CodeSnapshot {
  version: number
  sessionId: string
  target: (CodeTarget & { templateId: string }) | null
  contexts: CodeContextView[]
  languages: { language: string; status: 'verified' | 'unavailable' | 'unknown' }[]
  executions: CodeExecution[]
  issue?: CodeIssue
}
/** Host-only connection and currency checks, never serialized onto the wire. */
export interface CodeAccess extends CodeTarget {
  sessionId: string
  connection: string
  templateId: string
  sandbox: BaseSandbox
  connect(): Promise<Sandbox>
  assert(): Promise<void>
  redact(error: unknown): Error
}
export type CodeResolver = (sessionId: string, signal: AbortSignal, target?: CodeTarget) => Promise<CodeAccess>
export interface OwnedContext { view: CodeContextView; sdk: Context }
