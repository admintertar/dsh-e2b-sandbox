/** Two-phase Host network updates preserve complete rules and require confirmation. */
import { randomUUID } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Sandbox } from 'e2b'
import { PLUGIN_ID } from '../plugin-id.js'
import { completeNetworkUpdate, networkSummary, parseTargets, type EgressUpdate } from './configuration.js'
import { serviceFailure } from './service-errors.js'

interface PendingPolicy {
  readonly sandbox: Sandbox
  readonly update: ReturnType<typeof completeNetworkUpdate>
  readonly expiresAt: number
}

export interface NetworkPolicyDiff {
  readonly confirmationId: string
  readonly sandboxId: string
  readonly current: ReturnType<typeof networkSummary>
  readonly updated: ReturnType<typeof networkSummary>
}

type ResolveSelected = (agent: Agent, signal: AbortSignal) => Promise<{ sandbox: Sandbox; redact: (error: unknown) => Error }>

export class SandboxNetworkPolicy {
  private readonly pending = new Map<string, PendingPolicy>()

  constructor(private readonly selected: ResolveSelected) {}

  async prepare(agent: Agent, requested: { allowOut: string; denyOut: string }, signal: AbortSignal): Promise<NetworkPolicyDiff> {
    const selected = await this.selected(agent, signal)
    const { sandbox } = selected
    let info: Awaited<ReturnType<Sandbox['getInfo']>>
    try { info = await sandbox.getInfo({ signal }) }
    catch (error) { throw serviceFailure(error, selected.redact, 'reading the current network policy') }
    const update: EgressUpdate = {
      allowOut: parseTargets(requested.allowOut, 'allowOut'),
      denyOut: parseTargets(requested.denyOut, 'denyOut'),
    }
    const complete = completeNetworkUpdate(info.network, update, info.allowInternetAccess)
    const confirmationId = randomUUID()
    const current = networkSummary(info.network, info.allowInternetAccess)
    const updated = { ...current, allowOut: [...update.allowOut], denyOut: [...update.denyOut] }
    this.pending.set(confirmationId, { sandbox, update: complete, expiresAt: Date.now() + 120_000 })
    return { confirmationId, sandboxId: sandbox.sandboxId, current, updated }
  }

  async apply(agent: Agent, confirmationId: string, confirmed: boolean, signal: AbortSignal): Promise<boolean> {
    if (!confirmed) throw new Error(`${PLUGIN_ID}: network update requires explicit confirmation`)
    const pending = this.pending.get(confirmationId)
    if (!pending || pending.expiresAt <= Date.now()) {
      this.pending.delete(confirmationId)
      throw new Error(`${PLUGIN_ID}: network confirmation expired; read the current policy again`)
    }
    const active = await this.selected(agent, signal)
    if (active.sandbox !== pending.sandbox) {
      this.pending.delete(confirmationId)
      throw new Error(`${PLUGIN_ID}: selected sandbox changed; read the current policy again`)
    }
    try { await pending.sandbox.updateNetwork(pending.update, { signal }) }
    catch (error) { throw serviceFailure(error, active.redact, 'updating the network policy') }
    this.pending.delete(confirmationId)
    return true
  }

  clear(): void {
    this.pending.clear()
  }
}
