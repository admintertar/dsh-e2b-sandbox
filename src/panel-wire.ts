/** Shared Remote descriptor. Both bundles use the same endpoint and cancellation contract. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { PanelSnapshot } from './panel.js'
import type { SandboxView } from './runtime/metadata.js'
import type { VolumeMountPreset, VolumeMountState } from './volumes/types.js'
import type { SandboxListFilter, SandboxListPage } from './runtime/provisioning.js'
import { PLUGIN_ID } from './plugin-id.js'

export const panelService = 'e2bSandboxPanel'
export type PanelAction = 'pause' | 'resume' | 'renew' | 'destroy'
export type PanelResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'rejected' | 'offline'
export interface VolumeMountRemoteResult { readonly ok: boolean; readonly state?: VolumeMountState; readonly error?: string }
export interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal): Promise<RemoteResult<PanelResult>>
  list(sessionId: string, filter: SandboxListFilter, signal: AbortSignal): Promise<RemoteResult<SandboxListPage>>
  connect(sessionId: string, sandboxId: string, signal: AbortSignal): Promise<RemoteResult<SandboxView>>
  create(sessionId: string, signal: AbortSignal): Promise<RemoteResult<SandboxView>>
  mountVolume(sessionId: string, sandboxId: string, selectionId: string, mount: VolumeMountPreset,
    confirmNonEmpty: boolean, confirmationId: string | undefined, signal: AbortSignal): Promise<RemoteResult<VolumeMountRemoteResult>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    e2bSandboxPanel: PanelRemote
  }
}

function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing E2B panel identifier')
  return value
}

function action(value: unknown): PanelAction {
  if (value !== 'pause' && value !== 'resume' && value !== 'renew' && value !== 'destroy') throw new TypeError('Invalid E2B panel action')
  return value
}

function timeout(value: unknown): number {
  if (value === undefined) return 0
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid E2B lifecycle timeout')
  return value
}

function panelResult(value: unknown): PanelResult {
  if (value === 'ok' || value === 'stale' || value === 'failed' || value === 'busy'
    || value === 'denied' || value === 'rejected' || value === 'offline') return value
  throw new TypeError('Invalid E2B panel result')
}

function volumeMount(value: unknown): VolumeMountPreset {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid volume mount request')
  const mount = value as Record<string, unknown>
  if (mount.provider !== 'aliyun' || typeof mount.name !== 'string' || typeof mount.path !== 'string'
    || (mount.accessMode !== 'readOnly' && mount.accessMode !== 'readWrite')
    || (mount.readProbePath !== undefined && typeof mount.readProbePath !== 'string')) throw new TypeError('Invalid volume mount request')
  return { provider: 'aliyun', name: mount.name, path: mount.path, accessMode: mount.accessMode,
    ...(mount.readProbePath ? { readProbePath: mount.readProbePath } : {}) }
}

function volumeMountResult(value: unknown): VolumeMountRemoteResult {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid volume mount result')
  const result = value as Record<string, unknown>
  if (typeof result.ok !== 'boolean' || (result.error !== undefined && typeof result.error !== 'string')) {
    throw new TypeError('Invalid volume mount result')
  }
  if (result.state !== undefined) {
    if (!result.state || typeof result.state !== 'object') throw new TypeError('Invalid volume mount state')
    const state = result.state as Record<string, unknown>
    if (!['checking', 'conflict', 'mounting', 'mounted', 'failed'].includes(String(state.status))
      || typeof state.updatedAt !== 'number' || !Number.isFinite(state.updatedAt)
      || (state.reason !== undefined && typeof state.reason !== 'string')) throw new TypeError('Invalid volume mount state')
    if (state.conflict !== undefined) {
      const conflict = state.conflict as Record<string, unknown>
      if (!conflict || typeof conflict.message !== 'string' || !['path', 'duplicate', 'non-empty', 'unsupported'].includes(String(conflict.kind))
        || (conflict.confirmationId !== undefined && typeof conflict.confirmationId !== 'string')) throw new TypeError('Invalid volume conflict')
    }
    if (state.mount !== undefined) {
      if (!state.mount || typeof state.mount !== 'object') throw new TypeError('Invalid volume mount record')
      const mount = state.mount as Record<string, unknown>
      if (typeof mount.name !== 'string' || typeof mount.path !== 'string'
        || (mount.accessMode !== undefined && mount.accessMode !== 'readOnly' && mount.accessMode !== 'readWrite')) {
        throw new TypeError('Invalid volume mount record')
      }
    }
  }
  return result as unknown as VolumeMountRemoteResult
}

function listFilter(value: unknown): SandboxListFilter {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid E2B sandbox list filter')
  const filter = value as Record<string, unknown>
  if (filter.state !== undefined && filter.state !== 'running' && filter.state !== 'paused') throw new TypeError('Invalid E2B sandbox state filter')
  for (const field of ['nextToken', 'template', 'projectId']) {
    if (filter[field] !== undefined && typeof filter[field] !== 'string') throw new TypeError('Invalid E2B sandbox filter')
  }
  return filter as SandboxListFilter
}

function sandboxView(value: unknown): SandboxView {
  const sandbox = value as SandboxView
  if (!sandbox || typeof sandbox.sandboxId !== 'string' || typeof sandbox.templateId !== 'string'
    || typeof sandbox.state !== 'string' || typeof sandbox.endAt !== 'string'
    || (sandbox.cpuCount !== undefined && typeof sandbox.cpuCount !== 'number')
    || (sandbox.memoryMB !== undefined && typeof sandbox.memoryMB !== 'number')) throw new TypeError('Invalid E2B sandbox view')
  if (sandbox.network !== undefined) {
    const network = sandbox.network
    if (!network || !Array.isArray(network.allowOut) || !network.allowOut.every(item => typeof item === 'string')
      || !Array.isArray(network.denyOut) || !network.denyOut.every(item => typeof item === 'string')
      || !Array.isArray(network.credentialRuleHosts) || !network.credentialRuleHosts.every(item => typeof item === 'string')
      || typeof network.credentialRuleCount !== 'number' || (network.proxy !== null && typeof network.proxy !== 'string')
      || (network.allowInternetAccess !== null && typeof network.allowInternetAccess !== 'boolean')) {
      throw new TypeError('Invalid E2B sandbox network summary')
    }
  }
  return sandbox
}

function sandboxListPage(value: unknown): SandboxListPage {
  const page = value as SandboxListPage
  if (!page || !Array.isArray(page.items) || (page.nextToken !== undefined && typeof page.nextToken !== 'string')) {
    throw new TypeError('Invalid E2B sandbox list page')
  }
  return { ...page, items: page.items.map(sandboxView) }
}

function parameter(
  name: string, typeSymbol: string, parse: (value: unknown) => unknown = identifier, acceptsUndefined = false,
): InvocationDescriptor['parameters'][number] {
  return {
    name, wire: name, source: 'json', ...(acceptsUndefined ? { acceptsUndefined: true as const } : {}),
    codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) },
  }
}

/** Reject incomplete frames before they reach the panel observer. */
export function parseSnapshot(value: unknown): PanelSnapshot {
  const frame = value as PanelSnapshot
  if (!frame || !Number.isSafeInteger(frame.version) || !Array.isArray(frame.activities)
    || (frame.sandbox !== null && typeof frame.sandbox?.sandboxId !== 'string')) {
    throw new TypeError('Invalid E2B panel snapshot')
  }
  identifier(frame.sessionId)
  return frame
}

export const panelDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/watch', service: panelService, namespace: panelService,
  method: 'watch', mode: 'stream', invocation: { kind: 'direct' },
  parameters: [parameter('sessionId', 'SessionId')],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'PanelSnapshot', create: () => ({ parse: parseSnapshot }) },
}

export const manageDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/manage', service: panelService, namespace: panelService,
  method: 'manage', invocation: { kind: 'direct' },
  parameters: [
    parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'),
    parameter('selectionId', 'string'), parameter('action', 'PanelAction', action), parameter('timeoutMs', 'number', timeout, true),
  ],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'PanelResult', create: () => ({ parse: panelResult }), decode: panelResult },
}

export const listDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/list', service: panelService, namespace: panelService,
  method: 'list', invocation: { kind: 'direct' },
  parameters: [parameter('sessionId', 'SessionId'), parameter('filter', 'SandboxListFilter', listFilter)],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'SandboxListPage', create: () => ({ parse: sandboxListPage }), decode: sandboxListPage },
}

export const connectDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/connect', service: panelService, namespace: panelService,
  method: 'connect', invocation: { kind: 'direct' },
  parameters: [parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string')],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'SandboxView', create: () => ({ parse: sandboxView }), decode: sandboxView },
}

export const createDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/create', service: panelService, namespace: panelService,
  method: 'create', invocation: { kind: 'direct' },
  parameters: [parameter('sessionId', 'SessionId')],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'SandboxView', create: () => ({ parse: sandboxView }), decode: sandboxView },
}

export const mountVolumeDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/mountVolume', service: panelService, namespace: panelService,
  method: 'mountVolume', invocation: { kind: 'direct' },
  parameters: [parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'), parameter('selectionId', 'string'),
    parameter('mount', 'VolumeMountPreset', volumeMount), parameter('confirmNonEmpty', 'boolean', value => {
      if (typeof value !== 'boolean') throw new TypeError('Invalid volume confirmation')
      return value
    }), parameter('confirmationId', 'string', value => {
      if (value !== undefined && typeof value !== 'string') throw new TypeError('Invalid volume confirmation ID')
      return value
    }, true)],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'VolumeMountRemoteResult', create: () => ({ parse: volumeMountResult }), decode: volumeMountResult },
}

export const panelDescriptors = [panelDescriptor, manageDescriptor, listDescriptor, connectDescriptor, createDescriptor, mountVolumeDescriptor]
