/** Shared Host/Client wire contract for long-lived PTY sessions. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { PLUGIN_ID } from './plugin-id.js'

export const ptyService = 'e2bSandboxPty'
export type PtyState = 'connecting' | 'connected' | 'disconnected' | 'exited' | 'paused' | 'expired' | 'invalid'
export type PtyFrameKind = 'data' | 'heartbeat' | 'status' | 'closed'
export type PtyLeaseOwner = 'agent' | 'user'
export type PtyResult = 'ok' | 'stale' | 'lease-held' | 'lease-missing' | 'invalid-selection' | 'sandbox-paused' | 'sandbox-expired' | 'credential-revoked' | 'offline' | 'failed'

export interface PtyDescriptor {
  readonly sessionId: string
  readonly ptyId: string
  readonly sandboxId: string
  readonly selectionId: string
  readonly pid: number
  readonly cwd: string
  readonly state: PtyState
  readonly sequence: number
  readonly leaseOwner?: PtyLeaseOwner
  readonly leaseGeneration: number
  readonly createdAt: number
  readonly exitCode?: number
  readonly reason?: string
}

export interface PtyLease {
  readonly token: string
  readonly owner: PtyLeaseOwner
  readonly generation: number
}

export interface PtyFrame {
  readonly sessionId: string
  readonly ptyId: string
  readonly sequence: number
  readonly kind: PtyFrameKind
  readonly data?: string
  readonly state?: PtyState
  readonly reason?: string
  readonly exitCode?: number
  readonly leaseOwner?: PtyLeaseOwner
  readonly leaseGeneration?: number
}

export interface PtyRemote {
  list(sessionId: string, signal: AbortSignal): Promise<RemoteResult<readonly PtyDescriptor[]>>
  create(sessionId: string, sandboxId: string, selectionId: string, cwd: string | undefined, cols: number, rows: number, signal: AbortSignal): Promise<RemoteResult<PtyDescriptor>>
  connect(sessionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtyDescriptor>>
  watch(sessionId: string, ptyId: string, afterSequence: number, signal: AbortSignal): AsyncIterable<PtyFrame>
  acquireInput(sessionId: string, ptyId: string, owner: PtyLeaseOwner, takeover: boolean, signal: AbortSignal): Promise<RemoteResult<PtyLease>>
  releaseInput(sessionId: string, ptyId: string, token: string, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  sendInput(sessionId: string, ptyId: string, token: string, data: string, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  resize(sessionId: string, ptyId: string, cols: number, rows: number, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  kill(sessionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap { e2bSandboxPty: PtyRemote }
}

function text(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(message)
  return value
}
function session(value: unknown): string { return text(value, 'Missing PTY session ID') }
function pty(value: unknown): string { return text(value, 'Missing PTY ID') }
function owner(value: unknown): PtyLeaseOwner {
  if (value === 'agent' || value === 'user') return value
  throw new TypeError('Invalid PTY lease owner')
}
function boolean(value: unknown): boolean {
  if (value === undefined) return false
  if (typeof value !== 'boolean') throw new TypeError('Invalid PTY takeover flag')
  return value
}
function size(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 1000) throw new TypeError('Invalid PTY size')
  return value
}
function sequence(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid PTY sequence')
  return value
}
function optionalText(value: unknown): string | undefined { return value === undefined ? undefined : text(value, 'Invalid PTY cwd') }
function result(value: unknown): PtyResult {
  if (value === 'ok' || value === 'stale' || value === 'lease-held' || value === 'lease-missing' || value === 'invalid-selection'
    || value === 'sandbox-paused' || value === 'sandbox-expired' || value === 'credential-revoked' || value === 'offline' || value === 'failed') return value
  throw new TypeError('Invalid PTY result')
}
function descriptor(value: unknown): PtyDescriptor {
  const item = value as PtyDescriptor
  if (!item || !Number.isSafeInteger(item.pid) || item.pid < 1 || !Number.isSafeInteger(item.sequence) || item.sequence < 0
    || !Number.isSafeInteger(item.leaseGeneration) || item.leaseGeneration < 0 || !Number.isFinite(item.createdAt)
    || (item.exitCode !== undefined && !Number.isSafeInteger(item.exitCode))) throw new TypeError('Invalid PTY descriptor')
  session(item.sessionId); pty(item.ptyId); text(item.sandboxId, 'Missing PTY sandbox ID'); text(item.selectionId, 'Missing PTY selection ID'); text(item.cwd, 'Missing PTY cwd')
  return item
}
function lease(value: unknown): PtyLease {
  const item = value as PtyLease
  if (!item || !Number.isSafeInteger(item.generation) || item.generation < 1) throw new TypeError('Invalid PTY lease')
  text(item.token, 'Missing PTY lease token'); owner(item.owner)
  return item
}
function frame(value: unknown): PtyFrame {
  const item = value as PtyFrame
  if (!item || !Number.isSafeInteger(item.sequence) || item.sequence < 0) throw new TypeError('Invalid PTY frame')
  session(item.sessionId); pty(item.ptyId)
  if (item.kind !== 'data' && item.kind !== 'heartbeat' && item.kind !== 'status' && item.kind !== 'closed') throw new TypeError('Invalid PTY frame kind')
  if (item.data !== undefined) text(item.data, 'Invalid PTY frame data')
  if (item.exitCode !== undefined && !Number.isSafeInteger(item.exitCode)) throw new TypeError('Invalid PTY exit code')
  if (item.leaseGeneration !== undefined && (!Number.isSafeInteger(item.leaseGeneration) || item.leaseGeneration < 0)) throw new TypeError('Invalid PTY lease generation')
  if (item.leaseOwner !== undefined) owner(item.leaseOwner)
  return item
}
function array(value: unknown): readonly PtyDescriptor[] {
  if (!Array.isArray(value)) throw new TypeError('Invalid PTY list')
  return value.map(descriptor)
}
function parameter(name: string, typeSymbol: string, parse: (value: unknown) => unknown, acceptsUndefined = false): InvocationDescriptor['parameters'][number] {
  return { name, wire: name, source: 'json', ...(acceptsUndefined ? { acceptsUndefined: true as const } : {}), codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) } }
}
function rpc(id: string, method: string, parameters: InvocationDescriptor['parameters'], parse: (value: unknown) => unknown): InvocationDescriptor {
  return { id: PLUGIN_ID + '#' + ptyService + '/' + method, service: ptyService, namespace: ptyService, method, invocation: { kind: 'direct' }, parameters, cancellation: { parameter: 'signal' }, result: { mode: 'strict', typeSymbol: id, create: () => ({ parse }), decode: parse } }
}
const s = parameter('sessionId', 'SessionId', session)
const p = parameter('ptyId', 'string', pty)
const ownerParam = parameter('owner', 'PtyLeaseOwner', owner)
const takeover = parameter('takeover', 'boolean', boolean, true)
const token = parameter('token', 'string', value => text(value, 'Missing PTY lease token'))
const cols = parameter('cols', 'number', size)
const rows = parameter('rows', 'number', size)
const afterSequence = parameter('afterSequence', 'number', sequence)
const encoded = parameter('data', 'string', value => text(value, 'Missing PTY input bytes'))
const sandbox = parameter('sandboxId', 'string', value => text(value, 'Missing PTY sandbox ID'))
const selection = parameter('selectionId', 'string', value => text(value, 'Missing PTY selection ID'))
const cwd = parameter('cwd', 'string', optionalText, true)

export const ptyDescriptors: InvocationDescriptor[] = [
  rpc('PtyList', 'list', [s], array),
  rpc('PtyCreate', 'create', [s, sandbox, selection, cwd, cols, rows], descriptor),
  rpc('PtyConnect', 'connect', [s, p], descriptor),
  { ...rpc('PtyWatch', 'watch', [s, p, afterSequence], frame), mode: 'stream' },
  rpc('PtyLease', 'acquireInput', [s, p, ownerParam, takeover], lease),
  rpc('PtyLeaseResult', 'releaseInput', [s, p, token], result),
  rpc('PtyInputResult', 'sendInput', [s, p, token, encoded], result),
  rpc('PtyResizeResult', 'resize', [s, p, cols, rows], result),
  rpc('PtyKillResult', 'kill', [s, p], result),
]
export const ptyDescriptor = ptyDescriptors[3]

export function encodePtyBytes(value: Uint8Array): string {
  let raw = ''
  for (const byte of value) raw += String.fromCharCode(byte)
  return btoa(raw)
}
export function decodePtyBytes(value: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]*={0,2}$/u.test(value) || value.length % 4 === 1) throw new TypeError('Invalid PTY byte encoding')
  const raw = atob(value)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}
