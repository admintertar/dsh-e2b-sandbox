import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { PLUGIN_ID } from '../plugin-id.js'
import type { PreviewSnapshot } from './remote.js'

export const previewService = 'e2bSandboxPreview'
export interface PreviewRemote {
  list(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<RemoteResult<PreviewSnapshot[]>>
  open(sessionId: string, sandboxId: string, selectionId: string, taskRef: string, port: number, signal: AbortSignal): Promise<RemoteResult<PreviewSnapshot>>
  close(sessionId: string, sandboxId: string, selectionId: string, routeId: string, signal: AbortSignal): Promise<RemoteResult<boolean>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap { e2bSandboxPreview: PreviewRemote }
}

function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || /[\u0000-\u001f\u007f]/u.test(value)) throw new TypeError('Invalid preview identifier')
  return value
}
function taskRef(value: unknown): string {
  const result = identifier(value)
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(result)) throw new TypeError('Invalid preview task reference')
  return result
}
function port(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > 65535 || value === 49983) throw new TypeError('Invalid preview port')
  return value as number
}
function snapshot(value: unknown): PreviewSnapshot {
  const item = value as PreviewSnapshot
  taskRef(item?.taskRef); identifier(item?.sandboxId)
  if (item.routeId !== '' && !/^[a-f0-9-]{36}$/u.test(item.routeId)) throw new TypeError('Invalid preview route')
  port(item.port)
  if (!['public', 'protected'].includes(item.access) || !['starting', 'not_listening', 'ready', 'stopped', 'expired', 'unavailable', 'denied', 'unverified'].includes(item.status)) throw new TypeError('Invalid preview snapshot')
  if (item.publicUrl !== undefined && typeof item.publicUrl !== 'string') throw new TypeError('Invalid preview URL')
  return item
}
function list(value: unknown): PreviewSnapshot[] {
  if (!Array.isArray(value) || value.length > 256) throw new TypeError('Invalid preview list')
  return value.map(snapshot)
}
function parameter(name: string, typeSymbol: string, parse: (value: unknown) => unknown = identifier): InvocationDescriptor['parameters'][number] {
  return { name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) } }
}
const descriptor = { namespace: previewService, service: previewService, invocation: { kind: 'direct' as const }, cancellation: { parameter: 'signal' as const } }
const selection = [parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'), parameter('selectionId', 'string')]
export const previewDescriptors: InvocationDescriptor[] = [
  { ...descriptor, id: PLUGIN_ID + '#e2bSandboxPreview/list', method: 'list', parameters: selection, result: { mode: 'strict', typeSymbol: 'PreviewSnapshot[]', create: () => ({ parse: list }), decode: list } },
  { ...descriptor, id: PLUGIN_ID + '#e2bSandboxPreview/open', method: 'open', parameters: [...selection, parameter('taskRef', 'string', taskRef), parameter('port', 'number', port)], result: { mode: 'strict', typeSymbol: 'PreviewSnapshot', create: () => ({ parse: snapshot }), decode: snapshot } },
  { ...descriptor, id: PLUGIN_ID + '#e2bSandboxPreview/close', method: 'close', parameters: [...selection, parameter('routeId', 'string')], result: { mode: 'strict', typeSymbol: 'boolean', create: () => ({ parse: value => { if (typeof value !== 'boolean') throw new TypeError('Invalid preview close result'); return value } }) } },
]
