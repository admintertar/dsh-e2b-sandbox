/** Shared Remote descriptor. Both bundles use the same endpoint and cancellation contract. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { PanelSnapshot } from './panel.js'
import type { CommandSnapshot } from './commands/types.js'
import { PLUGIN_ID } from './plugin-id.js'

export const panelService = 'e2bSandboxPanel'
export type PanelAction = 'pause' | 'destroy'
export type PanelResult = 'ok' | 'stale' | 'failed' | 'busy'
export type CommandStopResult = 'ok' | 'pending' | 'finished' | 'stale' | 'failed'
export interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, signal: AbortSignal): Promise<RemoteResult<PanelResult>>
  watchCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal): AsyncIterable<CommandSnapshot>
  stopCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal): Promise<RemoteResult<CommandStopResult>>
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
  if (value !== 'pause' && value !== 'destroy') throw new TypeError('Invalid E2B panel action')
  return value
}

function panelResult(value: unknown): PanelResult {
  if (value === 'ok' || value === 'stale' || value === 'failed' || value === 'busy') return value
  throw new TypeError('Invalid E2B panel result')
}

function commandStopResult(value: unknown): CommandStopResult {
  if (value === 'ok' || value === 'pending' || value === 'finished' || value === 'stale' || value === 'failed') return value
  throw new TypeError('Invalid E2B command result')
}

function parseCommandSnapshot(value: unknown): CommandSnapshot {
  const frame = value as CommandSnapshot
  if (!frame || !Number.isSafeInteger(frame.firstSequence) || !Number.isSafeInteger(frame.nextSequence)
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

function parameter(name: string, typeSymbol: string, parse = identifier): InvocationDescriptor['parameters'][number] {
  return { name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) } }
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
    parameter('selectionId', 'string'), parameter('action', 'PanelAction', action),
  ],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'PanelResult', create: () => ({ parse: panelResult }), decode: panelResult },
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

export const panelDescriptors = [panelDescriptor, manageDescriptor, watchCommandDescriptor, stopCommandDescriptor]
