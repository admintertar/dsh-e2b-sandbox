import type { Sandbox } from '@e2b/code-interpreter'
import { CODE_LANGUAGES, type CodeExecution, type CodeSnapshot, type OwnedContext } from './types.js'

export interface CodeScope {
  client?: Sandbox
  contexts: Map<string, OwnedContext>
  languages: Map<string, 'verified' | 'unavailable'>
  executions: CodeExecution[]
  creating: boolean
}

/** Bound retained output independently of the SDK's temporary execution object. */
export const MAX_CODE_TEXT = 64_000
export const MAX_EXECUTIONS = 12

export class CodeState {
  private readonly sessions = new Map<string, Map<string, CodeScope>>()
  private readonly listeners = new Map<string, Set<() => void>>()
  private version = 0

  scope(sessionId: string, connection: string, sandboxId: string): CodeScope {
    let scopes = this.sessions.get(sessionId)
    if (!scopes) this.sessions.set(sessionId, scopes = new Map())
    const key = JSON.stringify([connection, sandboxId])
    let scope = scopes.get(key)
    if (!scope) {
      scope = { contexts: new Map(), languages: new Map(), executions: [], creating: false }
      scopes.set(key, scope)
    }
    return scope
  }

  snapshot(sessionId: string, target: CodeSnapshot['target'], scope?: CodeScope): CodeSnapshot {
    return structuredClone({
      version: this.version, sessionId, target,
      contexts: scope ? [...scope.contexts.values()].map(item => item.view) : [],
      languages: CODE_LANGUAGES.map(language => ({ language, status: scope?.languages.get(language) ?? 'unknown' })),
      executions: scope?.executions ?? [],
    })
  }

  publish(sessionId: string): void {
    this.version++
    for (const listener of this.listeners.get(sessionId) ?? []) listener()
  }

  subscribe(sessionId: string, listener: () => void): () => void {
    let listeners = this.listeners.get(sessionId)
    if (!listeners) this.listeners.set(sessionId, listeners = new Set())
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (!listeners.size) this.listeners.delete(sessionId)
    }
  }

  forget(sessionId: string): void {
    this.sessions.delete(sessionId)
    this.publish(sessionId)
  }

  dispose(): void {
    this.sessions.clear()
    for (const sessionId of this.listeners.keys()) this.publish(sessionId)
    this.listeners.clear()
  }
}

export function appendLog(execution: CodeExecution, stream: 'stdout' | 'stderr', text: string): void {
  const used = execution.logs.reduce((total, item) => total + item.text.length, 0)
  const remaining = Math.max(0, MAX_CODE_TEXT - used)
  if (text.length > remaining) execution.truncated = true
  if (remaining > 0 && text) {
    const last = execution.logs.at(-1)
    if (last?.stream === stream) last.text += text.slice(0, remaining)
    else execution.logs.push({ stream, text: text.slice(0, remaining) })
  }
}
