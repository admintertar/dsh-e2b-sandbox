/** Shared Remote descriptor. Both bundles use the same endpoint and cancellation contract. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { PanelSnapshot } from './panel.js'
import { PLUGIN_ID } from './plugin-id.js'

export const panelService = 'e2bSandboxPanel'
export type PanelAction = 'pause' | 'resume' | 'renew' | 'destroy'
export type PanelResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'rejected' | 'offline'
export interface PanelSnapshotInfo { snapshotId: string; names: string[] }
export interface PanelSnapshotCopy { sandboxId?: string; error?: string }
export type PanelSnapshotResult = { status: string; snapshot?: PanelSnapshotInfo; copies?: PanelSnapshotCopy[]; message?: string }
export interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal): Promise<RemoteResult<PanelResult>>
  snapshots(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<PanelSnapshotInfo[]>
  createSnapshot(sessionId: string, sandboxId: string, selectionId: string, name: string, signal: AbortSignal): Promise<PanelSnapshotResult>
  createSnapshotCopies(sessionId: string, snapshotId: string, signal: AbortSignal): Promise<PanelSnapshotResult>
  deleteSnapshot(sessionId: string, snapshotId: string, name: string, signal: AbortSignal): Promise<PanelSnapshotResult>
  selectSnapshotCopy(sessionId: string, sandboxId: string, signal: AbortSignal): Promise<PanelSnapshotResult>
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

function parseSnapshotList(value: unknown): PanelSnapshotInfo[] {
  if (!Array.isArray(value) || value.some(item => !item || typeof item.snapshotId !== 'string' || !Array.isArray(item.names))) {
    throw new TypeError('Invalid E2B snapshot list')
  }
  return value as PanelSnapshotInfo[]
}

function parseSnapshotResult(value: unknown): PanelSnapshotResult {
  const result = value as PanelSnapshotResult
  if (!result || typeof result.status !== 'string') throw new TypeError('Invalid E2B snapshot result')
  return result
}

function snapshotInvocation(method: string, parameters: InvocationDescriptor['parameters']): InvocationDescriptor {
  return {
    id: `${PLUGIN_ID}#e2bSandboxPanel/${method}`, service: panelService, namespace: panelService, method,
    invocation: { kind: 'direct' }, parameters, cancellation: { parameter: 'signal' },
    result: { mode: 'strict', typeSymbol: method === 'snapshots' ? 'PanelSnapshotInfo[]' : 'PanelSnapshotResult',
      create: () => ({ parse: method === 'snapshots' ? parseSnapshotList : parseSnapshotResult }) },
  }
}

const sessionParameter = parameter('sessionId', 'SessionId')
const sandboxParameter = parameter('sandboxId', 'string')
const selectionParameter = parameter('selectionId', 'string')
const snapshotIdParameter = parameter('snapshotId', 'string')
const signalParameters = (items: InvocationDescriptor['parameters']): InvocationDescriptor['parameters'] => items

export const panelDescriptors = [panelDescriptor, manageDescriptor,
  snapshotInvocation('snapshots', signalParameters([sessionParameter, sandboxParameter, selectionParameter])),
  snapshotInvocation('createSnapshot', signalParameters([sessionParameter, sandboxParameter, selectionParameter, parameter('name', 'string')])),
  snapshotInvocation('createSnapshotCopies', signalParameters([sessionParameter, snapshotIdParameter])),
  snapshotInvocation('deleteSnapshot', signalParameters([sessionParameter, snapshotIdParameter, parameter('name', 'string')])),
  snapshotInvocation('selectSnapshotCopy', signalParameters([sessionParameter, sandboxParameter])),
]
