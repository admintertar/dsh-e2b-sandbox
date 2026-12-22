/** Serialize lifecycle writes and keep their selection and expiry fences together. */
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { E2B, Sandbox } from 'e2b'
import type { PanelSandbox } from '../panel.js'
import type { PanelAction, PanelResult } from '../panel-wire.js'
import { PLUGIN_ID } from '../plugin-id.js'
import { isMissingSandbox, type SandboxView } from './metadata.js'
import type { SandboxSelections, SessionSandbox } from './selection-store.js'

export type AuthorizedSelection = SessionSandbox & {
  selection: SessionSandbox
  client: E2B
  redact: (error: unknown) => Error
}

interface LifecycleHooks {
  resolve(id: string, signal: AbortSignal): Promise<AuthorizedSelection>
  info(id: string, signal: AbortSignal, connection: string, allowDuringLifecycle?: boolean): Promise<SandboxView>
  select(
    agent: Agent | undefined, sandbox: Sandbox, connection: string, signal: AbortSignal,
    previous?: Map<string, PanelSandbox>, sessionId?: string, generation?: number,
  ): Promise<SandboxView>
}

/** Sanitized SDK errors retain their names and status-bearing messages. */
export function lifecycleResult(error: unknown, signal: AbortSignal): 'denied' | 'rejected' | 'offline' | 'failed' {
  const name = error instanceof Error ? error.name : ''
  if (signal.aborted || name === 'TypeError' || name === 'TimeoutError' || name === 'AbortError') return 'offline'
  const message = error instanceof Error ? error.message : String(error)
  const status = /(?:^|\b)(400|401|403|409|422|429)(?=\s*:|\s|$)/u.exec(message)?.[1]
  if (status === '401' || status === '403' || name === 'AuthenticationError') return 'denied'
  if (status || name === 'InvalidArgumentError' || name === 'RateLimitError') return 'rejected'
  return 'failed'
}

export class SandboxLifecycle {
  private readonly locks = new Map<string, symbol>()
  private readonly releaseWaiters = new Map<string, Set<() => void>>()
  private disposed = false

  constructor(private readonly selections: SandboxSelections, private readonly hooks: LifecycleHooks) {}

  acquire(connection: string, sandboxId: string): (() => void) | undefined {
    if (this.disposed) return
    const key = connection + ':' + sandboxId
    if (this.locks.has(key)) return
    const token = Symbol(key)
    this.locks.set(key, token)
    this.selections.beginLifecycle(connection, sandboxId)
    return () => {
      if (this.locks.get(key) !== token) return
      this.selections.endLifecycle(connection, sandboxId)
      this.locks.delete(key)
      const waiters = this.releaseWaiters.get(key)
      this.releaseWaiters.delete(key)
      for (const wake of waiters ?? []) wake()
    }
  }

  async acquireWhenAvailable(connection: string, sandboxId: string): Promise<() => void> {
    const key = connection + ':' + sandboxId
    while (true) {
      if (this.disposed) return () => {}
      const release = this.acquire(connection, sandboxId)
      if (release) return release
      await new Promise<void>(resolve => {
        const waiters = this.releaseWaiters.get(key) ?? new Set<() => void>()
        waiters.add(resolve)
        this.releaseWaiters.set(key, waiters)
      })
    }
  }

  private async agent<T>(
    agent: Agent, signal: AbortSignal, action: (selected: AuthorizedSelection) => Promise<T>,
  ): Promise<T> {
    const id = String(agent.session.id)
    const selected = await this.hooks.resolve(id, signal)
    const release = this.acquire(selected.connection, selected.sandbox.sandboxId)
    if (!release) throw new Error(`${PLUGIN_ID}: another lifecycle operation is in progress; retry later`)
    try {
      const active = await this.hooks.resolve(id, signal)
      if (active.selection !== selected.selection) throw new Error(`${PLUGIN_ID}: sandbox selection changed; retry`)
      return await action(active)
    } finally { release() }
  }

  pause(agent: Agent, signal: AbortSignal): Promise<boolean> {
    return this.agent(agent, signal, selected => this.change(selected, 'pause', signal))
  }

  destroy(agent: Agent, signal: AbortSignal): Promise<boolean> {
    return this.agent(agent, signal, selected => this.change(selected, 'destroy', signal))
  }

  resume(agent: Agent, signal: AbortSignal): Promise<SandboxView> {
    return this.agent(agent, signal, selected => this.resumeSelected(agent, String(agent.session.id), selected, signal))
  }

  renew(agent: Agent, timeoutMs: number, signal: AbortSignal): Promise<SandboxView> {
    return this.agent(agent, signal, selected => this.renewSelected(selected, timeoutMs, signal))
  }

  private failure(
    error: unknown, signal: AbortSignal, selected: AuthorizedSelection, previous: Map<string, PanelSandbox>,
  ): void {
    const { connection, sandbox } = selected
    if (isMissingSandbox(error)) this.selections.refresh(connection, sandbox.sandboxId, null, previous)
    else if (lifecycleResult(error, signal) === 'offline') {
      this.selections.refresh(connection, sandbox.sandboxId, { state: 'unknown' }, previous)
    }
  }

  private async change(selected: AuthorizedSelection, action: 'pause' | 'destroy', signal: AbortSignal): Promise<boolean> {
    const { sandbox, connection, redact } = selected
    const previous = this.selections.infoSnapshot()
    try {
      if (action === 'pause') {
        const paused = await sandbox.pause({ keepMemory: true, signal })
        signal.throwIfAborted()
        this.selections.refresh(connection, sandbox.sandboxId, { state: 'paused', pausedAt: paused ? new Date().toISOString() : undefined }, previous)
        return paused
      }
      const destroyed = await sandbox.kill({ signal })
      signal.throwIfAborted()
      this.selections.refresh(connection, sandbox.sandboxId, null, previous)
      return destroyed
    } catch (error) {
      this.failure(error, signal, selected, previous)
      throw redact(error)
    }
  }

  private async resumeSelected(
    agent: Agent | undefined, id: string, selected: AuthorizedSelection, signal: AbortSignal,
  ): Promise<SandboxView> {
    const { sandbox, client, connection, redact } = selected
    const previous = this.selections.infoSnapshot()
    const previousSelections = this.selections.snapshot()
    try {
      const resumed = await client.Sandbox.connect(sandbox.sandboxId, { signal })
      const result = await this.hooks.select(agent, resumed, connection, signal, previous, id)
      this.selections.replaceHandles(connection, sandbox.sandboxId, previousSelections, resumed)
      return result
    } catch (error) {
      this.failure(error, signal, selected, previous)
      throw redact(error)
    }
  }

  private async renewSelected(selected: AuthorizedSelection, timeoutMs: number, signal: AbortSignal): Promise<SandboxView> {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000) {
      throw new Error(`${PLUGIN_ID}: timeoutMs must be an integer of at least 1000`)
    }
    const { sandbox, connection, redact } = selected
    const previous = this.selections.infoSnapshot()
    let updated = false
    try {
      await sandbox.setTimeout(timeoutMs, { signal })
      updated = true
      const result = await this.hooks.info(sandbox.sandboxId, signal, connection, true)
      if (result.state !== 'running' && result.state !== 'paused') throw new Error(`${PLUGIN_ID}: sandbox is unavailable`)
      return result
    } catch (error) {
      this.failure(error, signal, selected, previous)
      if (updated) this.selections.refresh(connection, sandbox.sandboxId, { state: 'unknown' }, previous)
      throw redact(error)
    }
  }

  async manage(
    id: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal,
    allowed: () => boolean,
  ): Promise<PanelResult> {
    if (!allowed()) return 'stale'
    const selected = this.selections.get(id)
    if (!selected || selected.info.sandboxId !== sandboxId || selected.info.selectionId !== selectionId) return 'stale'
    const release = this.acquire(selected.connection, sandboxId)
    if (!release) return 'busy'
    try {
      const target = await this.hooks.resolve(id, signal)
      if (target.selection !== selected || !allowed()) return 'stale'
      if (selected.info.state === 'unknown'
        || (action === 'pause' && selected.info.state !== 'running')
        || (action === 'resume' && selected.info.state !== 'paused')) return 'stale'
      if (action === 'renew' && (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000)) return 'rejected'
      signal.throwIfAborted()
      if (action === 'resume') await this.resumeSelected(undefined, id, target, signal)
      else if (action === 'renew') await this.renewSelected(target, timeoutMs, signal)
      else if (action === 'pause' || action === 'destroy') {
        const changed = await this.change(target, action, signal)
        if (action === 'destroy' && !changed) return 'stale'
      } else return 'rejected'
      if (!allowed()) return 'stale'
      const current = this.selections.get(id)
      return current === selected || (action === 'destroy' && !current) ? 'ok' : 'stale'
    } catch (error) {
      if (this.selections.get(id) !== selected || !allowed()) return 'stale'
      return lifecycleResult(error, signal)
    } finally { release() }
  }

  /** A request may wake a paused sandbox even when its command exits unsuccessfully. */
  async checkWake(id: string, selected: AuthorizedSelection, signal: AbortSignal): Promise<void> {
    if (this.selections.get(id) !== selected.selection) return
    try {
      const active = await this.hooks.resolve(id, signal)
      if (active.selection !== selected.selection || this.locks.has(selected.connection + ':' + selected.sandbox.sandboxId)) return
      await this.hooks.info(selected.sandbox.sandboxId, signal, selected.connection)
    } catch (error) {
      if (this.selections.get(id) === selected.selection) this.failure(error, signal, selected, this.selections.infoSnapshot())
    }
  }

  dispose(): void {
    this.disposed = true
    for (const [key, waiters] of this.releaseWaiters) {
      if (this.locks.has(key)) continue
      this.releaseWaiters.delete(key)
      for (const wake of waiters) wake()
    }
  }
}
