/** Shared Remote descriptor. Both bundles use the same endpoint and cancellation contract. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { PanelSnapshot } from './panel.js'
import type { CommandSnapshot } from './command-output.js'
import { PLUGIN_ID } from './plugin-id.js'

export const panelService = 'e2bSandboxPanel'
export type PanelAction = 'pause' | 'destroy'
export type PanelResult = 'ok' | 'stale' | 'failed' | 'busy'
export interface PanelRemote {
  output(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): AsyncIterable<CommandSnapshot>
  stop(sessionId: string, sandboxId: string, selectionId: string, id: string, signal: AbortSignal): Promise<RemoteResult<PanelResult>>
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, signal: AbortSignal): Promise<RemoteResult<PanelResult>>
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

function parameter(name: string, typeSymbol: string, parse = identifier): InvocationDescriptor['parameters'][number] {
  return { name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) } }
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
    parameter('selectionId', 'string'), parameter('action', 'PanelAction', action),
  ],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'PanelResult', create: () => ({ parse: panelResult }), decode: panelResult },
}

function parseOutput(value: unknown): CommandSnapshot {
  const frame = value as CommandSnapshot
  identifier(frame?.sessionId)
  identifier(frame.sandboxId)
  identifier(frame.selectionId)
  if (!Array.isArray(frame.commands)) throw new TypeError('Invalid command output')
  for (const command of frame.commands) {
    identifier(command.id)
    identifier(command.callId)
    if (!Array.isArray(command.chunks) || command.chunks.some(chunk => !Number.isSafeInteger(chunk.sequence)
      || typeof chunk.text !== 'string' || (chunk.stream !== 'stdout' && chunk.stream !== 'stderr'))) {
      throw new TypeError('Invalid command chunk')
    }
  }
  return frame
}

const target = [parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'), parameter('selectionId', 'string')]
const outputDescriptor: InvocationDescriptor = {
  ...panelDescriptor, id: PLUGIN_ID + '#e2bSandboxPanel/output', method: 'output', parameters: target,
  result: { mode: 'strict', typeSymbol: 'CommandSnapshot', create: () => ({ parse: parseOutput }) },
}
const stopDescriptor: InvocationDescriptor = {
  ...manageDescriptor, id: PLUGIN_ID + '#e2bSandboxPanel/stop', method: 'stop',
  parameters: [...target, parameter('id', 'string')],
}

export const panelDescriptors = [panelDescriptor, manageDescriptor, outputDescriptor, stopDescriptor]
