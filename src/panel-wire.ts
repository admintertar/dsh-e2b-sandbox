/** Shared Remote descriptor. Both bundles use the same endpoint and cancellation contract. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { PanelSnapshot } from './panel.js'
import type { CommandSnapshot } from './commands/types.js'
import type { SandboxView } from './runtime/metadata.js'
import type { SandboxListFilter, SandboxListPage } from './runtime/provisioning.js'
import { PLUGIN_ID } from './plugin-id.js'

export const panelService = 'e2bSandboxPanel'
export type PanelAction = 'pause' | 'resume' | 'renew' | 'destroy'
export type PanelResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'rejected' | 'offline'
export type CommandStopResult = 'ok' | 'pending' | 'finished' | 'stale' | 'failed'
export interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal): Promise<RemoteResult<PanelResult>>
  watchCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal): AsyncIterable<CommandSnapshot>
  stopCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal): Promise<RemoteResult<CommandStopResult>>
  list(sessionId: string, filter: SandboxListFilter, signal: AbortSignal): Promise<RemoteResult<SandboxListPage>>
  connect(sessionId: string, sandboxId: string, signal: AbortSignal): Promise<RemoteResult<SandboxView>>
  create(sessionId: string, signal: AbortSignal): Promise<RemoteResult<SandboxView>>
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
  const commands = frame?.commands ?? []
  if (!frame || !Number.isSafeInteger(frame.version) || !Array.isArray(frame.activities) || !Array.isArray(commands)
    || (frame.sandbox !== null && typeof frame.sandbox?.sandboxId !== 'string')) {
    throw new TypeError('Invalid E2B panel snapshot')
  }
  identifier(frame.sessionId)
  return frame.commands === undefined ? { ...frame, commands } : frame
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

function commandStopResult(value: unknown): CommandStopResult {
  if (value === 'ok' || value === 'pending' || value === 'finished' || value === 'stale' || value === 'failed') return value
  throw new TypeError('Invalid E2B command result')
}

function parseCommandSnapshot(value: unknown): CommandSnapshot {
  const frame = value as CommandSnapshot
  if (!frame || !Number.isSafeInteger(frame.firstSequence) || frame.firstSequence < 0
    || !Number.isSafeInteger(frame.nextSequence) || frame.nextSequence < frame.firstSequence
    || !Array.isArray(frame.chunks) || frame.chunks.some(chunk => !Number.isSafeInteger(chunk.sequence)
      || !Number.isSafeInteger(chunk.lastSequence) || chunk.lastSequence < chunk.sequence
      || (chunk.stream !== 'stdout' && chunk.stream !== 'stderr') || typeof chunk.text !== 'string')) {
    throw new TypeError('Invalid E2B command snapshot')
  }
  identifier(frame.sessionId)
  identifier(frame.sandboxId)
  identifier(frame.selectionId)
  identifier(frame.commandId)
  return frame
}

function commandParameters() {
  return [parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'),
    parameter('selectionId', 'string'), parameter('commandId', 'string')]
}

export const watchCommandDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/watchCommand', service: panelService, namespace: panelService,
  method: 'watchCommand', mode: 'stream', invocation: { kind: 'direct' },
  parameters: commandParameters(), cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'CommandSnapshot', create: () => ({ parse: parseCommandSnapshot }) },
}

export const stopCommandDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/stopCommand', service: panelService, namespace: panelService,
  method: 'stopCommand', invocation: { kind: 'direct' }, parameters: commandParameters(),
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'CommandStopResult', create: () => ({ parse: commandStopResult }), decode: commandStopResult },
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

export const panelDescriptors = [
  panelDescriptor, manageDescriptor, listDescriptor, connectDescriptor, createDescriptor,
  watchCommandDescriptor, stopCommandDescriptor,
]
