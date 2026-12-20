/** Host-only creation and service-filtered list operations. */
import { randomUUID } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { E2B, Sandbox, SandboxState } from 'e2b'
import type { ResolvedConfig } from '../config.js'
import { PLUGIN_ID } from '../plugin-id.js'
import { createConfiguration, createNetwork, volumePreset } from './configuration.js'
import { view, type SandboxView } from './metadata.js'
import { serviceFailure } from './service-errors.js'
import { classifyVolumeFailure } from '../volumes/aliyun.js'
import type { VolumeMountPreset } from '../volumes/types.js'
import { requireReportedMount, verifyVolumeAccess } from '../volumes/verification.js'

export interface SandboxListFilter {
  readonly nextToken?: string
  readonly state?: SandboxState
  readonly template?: string
  readonly projectId?: string
}

export interface SandboxListPage {
  readonly items: SandboxView[]
  readonly nextToken?: string
}

interface ProvisioningHooks {
  readonly deployment: (signal: AbortSignal) => Promise<{
    client: E2B
    settings: ResolvedConfig
    connection: string
    redact: (error: unknown) => Error
  }>
  readonly resolveEnvironment: (settings: ResolvedConfig, signal: AbortSignal) => Promise<Record<string, string>>
  readonly select: (agent: Agent | undefined, sandbox: Sandbox, connection: string, signal: AbortSignal,
    previousInfo?: undefined, sessionId?: string, allowed?: () => boolean) => Promise<SandboxView>
  readonly assertActive: (signal: AbortSignal) => void
  readonly warnCleanup: (sandboxId: string) => void
}

export class SandboxProvisioning {
  private readonly uncertainCreates = new Map<string, { operationId?: string; mount?: VolumeMountPreset }>()
  private readonly creating = new Set<string>()

  constructor(private readonly hooks: ProvisioningHooks) {}

  async create(agent: Agent | undefined, template: string | undefined, signal: AbortSignal, sessionId?: string,
    allowed: () => boolean = () => true): Promise<SandboxView> {
    const { client, settings, connection, redact } = await this.hooks.deployment(signal)
    const configuration = createConfiguration(settings)
    const envs = await this.hooks.resolveEnvironment(settings, signal)
    const owner = sessionId ?? (agent ? String(agent.session.id) : 'unknown-session')
    const fence = settings.apiUrl + '|' + settings.domain + '|' + owner
    const supportsMetadataLookup = settings.provider !== 'custom'
    const pending = this.uncertainCreates.get(fence)
    if (pending) {
      const { operationId, mount } = pending
      if (operationId && supportsMetadataLookup) {
        const recovered = await this.findCreated(client, agent, connection, operationId, signal, sessionId, allowed, mount).catch(() => undefined)
        if (recovered) {
          this.uncertainCreates.delete(fence)
          return recovered
        }
      }
      throw new Error(PLUGIN_ID + ': a previous creation result is still unconfirmed. Check the service and sandbox list before creating again.')
    }
    if (this.creating.has(fence)) throw new Error(PLUGIN_ID + ': a sandbox creation is already in progress for this session')
    this.creating.add(fence)
    const operationId = randomUUID()
    const mount = volumePreset(settings)
    const lifecycle = settings.timeoutAction === 'pause'
      ? { onTimeout: { action: 'pause' as const, keepMemory: true }, autoResume: settings.autoResume ?? false }
      : undefined
    const network = createNetwork(configuration)
    try {
      let sandbox: Sandbox
      try {
        sandbox = await client.Sandbox.create(template ?? settings.template, {
          timeoutMs: settings.timeoutMs,
          ...(supportsMetadataLookup ? {
            metadata: { dsh_operation_id: operationId, ...(configuration.projectId ? { project_id: configuration.projectId } : {}) },
          } : {}),
          ...(configuration.cpuCount === undefined ? {} : { cpuCount: configuration.cpuCount }),
          ...(configuration.memoryMB === undefined ? {} : { memoryMB: configuration.memoryMB }),
          ...(Object.keys(envs).length ? { envs } : {}),
          ...(configuration.allowInternetAccess === undefined ? {} : { allowInternetAccess: configuration.allowInternetAccess }),
          ...(network ? { network } : {}),
          ...(configuration.volumeMounts ? { volumeMounts: configuration.volumeMounts } : {}),
          ...(lifecycle ? { lifecycle } : {}), signal,
        })
      } catch (error) {
        if (!this.uncertain(error)) {
          if (configuration.volumeMounts) throw classifyVolumeFailure(error, redact(error))
          throw serviceFailure(error, redact, 'creating a sandbox')
        }
        this.uncertainCreates.set(fence, { operationId: supportsMetadataLookup ? operationId : undefined, mount })
        const recovered = supportsMetadataLookup
          ? await this.findCreated(client, agent, connection, operationId, signal, sessionId, allowed, mount).catch(() => undefined)
          : undefined
        if (recovered) {
          this.uncertainCreates.delete(fence)
          return recovered
        }
        const guidance = supportsMetadataLookup ? 'Check operation ' + operationId + ' before retrying.' : 'Verify the result with the service before retrying.'
        const cause = mount ? classifyVolumeFailure(error, redact(error)) : redact(error)
        throw new Error(PLUGIN_ID + ': creation result is not confirmed. ' + guidance + ' ' + cause.message)
      }
      try {
        if (mount) await this.verifyCreated(sandbox, mount, signal, allowed)
        return await this.hooks.select(agent, sandbox, connection, signal, undefined, sessionId, allowed)
      } catch (error) {
        try { await sandbox.kill({ requestTimeoutMs: 10_000 }) }
        catch { this.hooks.warnCleanup(sandbox.sandboxId) }
        throw serviceFailure(error, redact, 'selecting a created sandbox')
      }
    } finally { this.creating.delete(fence) }
  }

  async list(signal: AbortSignal, filter: SandboxListFilter = {}): Promise<SandboxListPage> {
    const { client, redact } = await this.hooks.deployment(signal)
    try {
      const query = {
        ...(filter.state ? { state: [filter.state] } : {}),
        ...(filter.template ? { template: filter.template } : {}),
        ...(filter.projectId ? { metadata: { project_id: filter.projectId } } : {}),
      }
      const paginator = client.Sandbox.list({
        limit: 50, ...(filter.nextToken ? { nextToken: filter.nextToken } : {}),
        ...(Object.keys(query).length ? { query } : {}), requestTimeoutMs: 25_000,
      })
      const items = paginator.hasNext ? await paginator.nextItems({ signal }) : []
      this.hooks.assertActive(signal)
      return { items: items.map(view), ...(paginator.nextToken ? { nextToken: paginator.nextToken } : {}) }
    } catch (error) {
      throw serviceFailure(error, redact, 'listing sandboxes')
    }
  }

  private async findCreated(
    client: E2B, agent: Agent | undefined, connection: string, operationId: string, signal: AbortSignal,
    sessionId: string | undefined, allowed: () => boolean, mount?: VolumeMountPreset,
  ) {
    const checkSignal = AbortSignal.timeout(10_000)
    const paginator = client.Sandbox.list({ limit: 2, query: { metadata: { dsh_operation_id: operationId } } })
    const matches = paginator.hasNext ? await paginator.nextItems({ signal: checkSignal }) : []
    if (matches.length !== 1 || signal.aborted) return undefined
    const sandbox = await client.Sandbox.connect(matches[0].sandboxId, { signal: checkSignal })
    if (mount) await this.verifyCreated(sandbox, mount, AbortSignal.any([signal, checkSignal]), allowed)
    return this.hooks.select(agent, sandbox, connection, checkSignal, undefined, sessionId, allowed)
  }

  private async verifyCreated(sandbox: Sandbox, mount: VolumeMountPreset, signal: AbortSignal, allowed: () => boolean) {
    const info = await sandbox.getInfo({ signal })
    if (info.sandboxId !== sandbox.sandboxId || info.state !== 'running' || !allowed()) throw new Error('created sandbox unavailable')
    requireReportedMount(info.volumeMounts, mount)
    await verifyVolumeAccess(sandbox, mount.path, mount.accessMode, mount.readProbePath, signal)
  }

  private uncertain(error: unknown): boolean {
    if (!(error instanceof Error)) return false
    const status = (error as Error & { statusCode?: number }).statusCode
    return error.name === 'AbortError' || error.name === 'TimeoutError' || status === undefined
      || status === 408 || status === 429 || status >= 500
  }

}
