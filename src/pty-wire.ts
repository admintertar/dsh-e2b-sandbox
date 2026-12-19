/** JSON-safe PTY frames shared by Host and Client. */
import type { InvocationDescriptor, RemoteResult, TypertResource } from '@deepseek-ai/dsh-typert-protocol'
import type { PtyControlLease, PtyFrame, PtyRuntime, PtySnapshot, PtyTarget } from './pty-runtime.js'
export const ptyService = 'e2bSandboxPty'
export type PtyResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'network' | 'not-found' | 'invalid'
export interface PtyOpenOptions { ptyId?: string; cols: number; rows: number; cwd?: string; timeoutMs?: number; envs?: Record<string, string>; user?: string }
export interface PtySnapshotWire extends Omit<PtySnapshot, 'controller'> { controller: string }
export interface PtyDataFrameWire { type: 'data'; sequence: number; data: string }
export interface PtyStateFrameWire { type: 'state'; snapshot: PtySnapshotWire }
export type PtyFrameWire = PtyDataFrameWire | PtyStateFrameWire
export interface PtyRemote {
  list(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<RemoteResult<PtySnapshot[]>>
  open(sessionId: string, sandboxId: string, selectionId: string, options: PtyOpenOptions, signal: AbortSignal): Promise<RemoteResult<PtySnapshot | undefined>>
  reconnect(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtySnapshot | undefined>>
  watch(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): AsyncIterable<PtyFrameWire>
  input(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, control: PtyControlLease, data: string, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  resize(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, cols: number, rows: number, signal: AbortSignal): Promise<RemoteResult<PtySnapshot | undefined>>
  requestControl(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, source: 'agent' | 'user', signal: AbortSignal): Promise<RemoteResult<PtyControlLease | undefined>>
  releaseControl(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, control: PtyControlLease, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  disconnect(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtySnapshot | undefined>>
  close(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
}
function identifier(value: unknown, label: string): string { if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing PTY ' + label); return value }
function integer(value: unknown, label: string, minimum = 0): number { if (!Number.isSafeInteger(value) || (value as number) < minimum) throw new TypeError('Invalid PTY ' + label); return value as number }
export function encodeBytes(data: Uint8Array): string { if (!(data instanceof Uint8Array)) throw new TypeError('PTY data must be bytes'); return Buffer.from(data).toString('base64') }
export function decodeBytes(value: unknown): Uint8Array { if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new TypeError('Invalid PTY byte stream'); return new Uint8Array(Buffer.from(value, 'base64')) }
export function encodeSnapshot(snapshot: PtySnapshot): PtySnapshotWire { return { ...snapshot, controller: snapshot.controller } }
export function decodeSnapshot(value: unknown): PtySnapshot { const frame = value as Partial<PtySnapshotWire>; identifier(frame?.sessionId, 'session'); identifier(frame?.sandboxId, 'sandbox'); identifier(frame?.ptyId, 'id'); integer(frame.pid, 'pid'); integer(frame.cols, 'columns', 1); integer(frame.rows, 'rows', 1); integer(frame.sequence, 'sequence'); if (!['connecting', 'running', 'disconnected', 'exited', 'closed', 'invalid'].includes(String(frame.state))) throw new TypeError('Invalid PTY state'); if (!['agent', 'user', 'none'].includes(String(frame.controller))) throw new TypeError('Invalid PTY controller'); if (typeof frame.connected !== 'boolean' || typeof frame.createdAt !== 'string' || typeof frame.updatedAt !== 'string') throw new TypeError('Invalid PTY snapshot'); if (frame.cwd !== undefined && typeof frame.cwd !== 'string') throw new TypeError('Invalid PTY cwd'); return frame as PtySnapshot }
export function encodeFrame(frame: PtyFrame): PtyFrameWire { return frame.type === 'data' ? { type: 'data', sequence: integer(frame.sequence, 'sequence'), data: encodeBytes(frame.data) } : { type: 'state', snapshot: encodeSnapshot(frame.snapshot) } }
export function decodeFrame(value: unknown): PtyFrame { const frame = value as Partial<PtyFrameWire>; if (frame?.type === 'data') return { type: 'data', sequence: integer(frame.sequence, 'sequence', 1), data: decodeBytes(frame.data) }; if (frame?.type === 'state') return { type: 'state', snapshot: decodeSnapshot(frame.snapshot) }; throw new TypeError('Invalid PTY frame') }
export function target(sessionId: unknown, sandboxId: unknown, ptyId: unknown): PtyTarget { return { sessionId: identifier(sessionId, 'session'), sandboxId: identifier(sandboxId, 'sandbox'), ptyId: identifier(ptyId, 'id') } }
export function lease(value: unknown): PtyControlLease { const input = value as Partial<PtyControlLease>; const result = target(input?.sessionId, input?.sandboxId, input?.ptyId); return { ...result, source: identifier(input?.source, 'control source'), token: identifier(input?.token, 'control lease'), generation: integer(input?.generation, 'control generation') } }
export const decodeLease = lease

function parameter(name: string, typeSymbol: string, parse: (value: unknown) => unknown = value => identifier(value, name)): InvocationDescriptor['parameters'][number] { return { name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) } } }
const stringParameter = (name: string) => parameter(name, 'string')
const snapshot = (value: unknown) => decodeSnapshot(value)
const snapshots = (value: unknown) => { if (!Array.isArray(value)) throw new TypeError('Invalid PTY snapshots'); return value.map(snapshot) }
const openOptions = (value: unknown): PtyOpenOptions => { const input = value as Partial<PtyOpenOptions>; const cols = integer(input?.cols, 'columns', 1), rows = integer(input?.rows, 'rows', 1); if (input?.ptyId !== undefined) identifier(input.ptyId, 'id'); if (input?.cwd !== undefined && typeof input.cwd !== 'string') throw new TypeError('Invalid PTY cwd'); return { ...input, cols, rows } }
const result = (value: unknown): PtyResult => { if (!['ok', 'stale', 'failed', 'busy', 'denied', 'network', 'not-found', 'invalid'].includes(String(value))) throw new TypeError('Invalid PTY result'); return value as PtyResult }
const control = (value: unknown) => lease(value)
const source = (value: unknown) => value === 'agent' || value === 'user' ? value : (() => { throw new TypeError('Invalid PTY source') })()
const base = [stringParameter('sessionId'), stringParameter('sandboxId')]
const selection = [...base, stringParameter('selectionId')]
const ptyTarget = [...selection, stringParameter('ptyId')]
const descriptor = (id: string, method: string, parameters: InvocationDescriptor['parameters'], output: InvocationDescriptor['result'], mode?: 'stream'): InvocationDescriptor => ({ id: 'dsh-e2b-sandbox#' + id, service: ptyService, namespace: ptyService, method, mode, invocation: { kind: 'direct' }, parameters, cancellation: { parameter: 'signal' }, result: output })
const snapshotResult = { mode: 'strict' as const, typeSymbol: 'PtySnapshot', create: () => ({ parse: snapshot }) }
const snapshotsResult = { mode: 'strict' as const, typeSymbol: 'PtySnapshots', create: () => ({ parse: snapshots }) }
const resultResult = { mode: 'strict' as const, typeSymbol: 'PtyResult', create: () => ({ parse: result }), decode: result }
const leaseResult = { mode: 'strict' as const, typeSymbol: 'PtyControlLease', create: () => ({ parse: control }) }
const frameResult = { mode: 'strict' as const, typeSymbol: 'PtyFrame', create: () => ({ parse: (value: unknown) => encodeFrame(decodeFrame(value)) }) }
export const ptyDescriptors: InvocationDescriptor[] = [
  descriptor('list', 'list', selection, snapshotsResult), descriptor('open', 'open', [...selection, parameter('options', 'PtyOpenOptions', openOptions)], snapshotResult), descriptor('reconnect', 'reconnect', ptyTarget, snapshotResult), descriptor('watch', 'watch', [stringParameter('sessionId'), stringParameter('sandboxId'), stringParameter('selectionId'), stringParameter('ptyId')], frameResult, 'stream'), descriptor('input', 'input', [...selection, stringParameter('ptyId'), parameter('control', 'PtyControlLease', control), parameter('data', 'string')], resultResult), descriptor('resize', 'resize', [...ptyTarget, parameter('cols', 'number', value => integer(value, 'columns', 1)), parameter('rows', 'number', value => integer(value, 'rows', 1))], snapshotResult), descriptor('requestControl', 'requestControl', [...selection, stringParameter('ptyId'), parameter('source', 'PtyControlSource', source)], leaseResult), descriptor('releaseControl', 'releaseControl', [...selection, stringParameter('ptyId'), parameter('control', 'PtyControlLease', control)], resultResult), descriptor('disconnect', 'disconnect', ptyTarget, snapshotResult), descriptor('close', 'close', ptyTarget, resultResult),
]
declare module '@deepseek-ai/dsh-typert-protocol' { interface TypertResourceMap { sandbox: TypertResource<string>; pty: TypertResource<string> } }
declare module '@deepseek-ai/dsh-typert-protocol' { interface TypertRemoteNamespaceMap { e2bSandboxPty: PtyRemote } }
export type PtyRuntimeLike = Pick<PtyRuntime, 'list' | 'snapshot' | 'watch' | 'create' | 'reconnect' | 'sendInput' | 'resize' | 'requestControl' | 'releaseControl' | 'disconnect' | 'kill' | 'close'>
