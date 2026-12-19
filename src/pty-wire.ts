/** JSON-safe PTY frames shared by Host and Client. */
import type { InvocationDescriptor, RemoteResult, TypertResource } from '@deepseek-ai/dsh-typert-protocol'
import type { PtyControlLease, PtyFrame, PtyRuntime, PtySnapshot, PtyTarget } from './pty-runtime.js'
import { PLUGIN_ID } from './plugin-id.js'

export const ptyService = 'e2bSandboxPty'
export type PtyResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'network' | 'not-found' | 'invalid'
export interface PtyOpenOptions {
  ptyId?: string
  cols: number
  rows: number
  cwd?: string
  envs?: Record<string, string>
  user?: string
}
/** A Client receives user control only for the selection that granted it. */
export interface PtyRemoteLease extends PtyControlLease {
  readonly source: 'user'
  readonly selectionId: string
}
/** Process IDs stay inside the Host runtime. Clients address only opaque PTY IDs. */
export type PtySnapshotWire = Omit<PtySnapshot, 'pid'>
export interface PtyDataFrameWire { type: 'data'; sequence: number; data: string }
export interface PtyStateFrameWire { type: 'state'; snapshot: PtySnapshotWire }
export type PtyFrameWire = PtyDataFrameWire | PtyStateFrameWire
export type PtyDecodedFrame = { type: 'data'; sequence: number; data: Uint8Array }
  | { type: 'state'; snapshot: PtySnapshotWire }
export interface PtyRemote {
  list(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<RemoteResult<PtySnapshotWire[]>>
  open(sessionId: string, sandboxId: string, selectionId: string, options: PtyOpenOptions, signal: AbortSignal): Promise<RemoteResult<PtySnapshotWire | undefined>>
  reconnect(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtySnapshotWire | undefined>>
  watch(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): AsyncIterable<PtyFrameWire>
  input(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, data: string, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  resize(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, cols: number, rows: number, signal: AbortSignal): Promise<RemoteResult<PtySnapshotWire | undefined>>
  requestControl(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, source: 'user', signal: AbortSignal): Promise<RemoteResult<PtyRemoteLease | undefined>>
  releaseControl(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  returnControl(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, control: PtyRemoteLease, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
  disconnect(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtySnapshotWire | undefined>>
  close(sessionId: string, sandboxId: string, selectionId: string, ptyId: string, signal: AbortSignal): Promise<RemoteResult<PtyResult>>
}

function identifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing PTY ' + label)
  return value
}
function integer(value: unknown, label: string, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) {
    throw new TypeError('Invalid PTY ' + label)
  }
  return value as number
}
function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return
  if (typeof value !== 'string') throw new TypeError('Invalid PTY ' + label)
  return value
}

/** Browser and Host share a byte codec that preserves non-UTF-8 output. */
export function encodeBytes(data: Uint8Array): string {
  if (!(data instanceof Uint8Array)) throw new TypeError('PTY data must be bytes')
  let binary = ''
  for (let offset = 0; offset < data.length; offset += 8192) {
    binary += String.fromCharCode(...data.subarray(offset, offset + 8192))
  }
  return btoa(binary)
}
export function decodeBytes(value: unknown): Uint8Array {
  if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new TypeError('Invalid PTY byte stream')
  }
  const binary = atob(value)
  const data = Uint8Array.from(binary, character => character.charCodeAt(0))
  if (encodeBytes(data) !== value) throw new TypeError('Invalid PTY byte stream')
  return data
}

/** Project known fields and omit absent values before crossing JSON. */
export function decodeSnapshot(value: unknown): PtySnapshotWire {
  const frame = value as Partial<PtySnapshot>
  if (!['connecting', 'running', 'disconnected', 'exited', 'closed', 'invalid'].includes(String(frame?.state))) {
    throw new TypeError('Invalid PTY state')
  }
  if (!['agent', 'user', 'none'].includes(String(frame.controller))) throw new TypeError('Invalid PTY controller')
  if (typeof frame.connected !== 'boolean') throw new TypeError('Invalid PTY connection state')
  if (frame.outputTruncated !== undefined && typeof frame.outputTruncated !== 'boolean') {
    throw new TypeError('Invalid PTY output retention state')
  }
  const cwd = optionalString(frame.cwd, 'cwd')
  const exitCode = frame.exitCode === undefined ? undefined : integer(frame.exitCode, 'exit code', -Number.MAX_SAFE_INTEGER)
  return {
    sessionId: identifier(frame.sessionId, 'session'),
    sandboxId: identifier(frame.sandboxId, 'sandbox'),
    ptyId: identifier(frame.ptyId, 'id'),
    cols: integer(frame.cols, 'columns', 1, 1000),
    rows: integer(frame.rows, 'rows', 1, 1000),
    state: frame.state as PtySnapshot['state'],
    controller: frame.controller as PtySnapshot['controller'],
    sequence: integer(frame.sequence, 'sequence'),
    outputTruncated: frame.outputTruncated ?? false,
    connected: frame.connected,
    createdAt: identifier(frame.createdAt, 'creation time'),
    updatedAt: identifier(frame.updatedAt, 'update time'),
    ...(cwd === undefined ? {} : { cwd }),
    ...(exitCode === undefined ? {} : { exitCode }),
  }
}
export function encodeSnapshot(snapshot: PtySnapshot): PtySnapshotWire {
  const { pid: _pid, ...publicSnapshot } = snapshot
  return decodeSnapshot(publicSnapshot)
}
export function encodeFrame(frame: PtyFrame): PtyFrameWire {
  return frame.type === 'data'
    ? { type: 'data', sequence: integer(frame.sequence, 'sequence', 1), data: encodeBytes(frame.data) }
    : { type: 'state', snapshot: encodeSnapshot(frame.snapshot) }
}
export function decodeFrame(value: unknown): PtyDecodedFrame {
  const frame = value as Partial<PtyFrameWire>
  if (frame?.type === 'data') return { type: 'data', sequence: integer(frame.sequence, 'sequence', 1), data: decodeBytes(frame.data) }
  if (frame?.type === 'state') return { type: 'state', snapshot: decodeSnapshot(frame.snapshot) }
  throw new TypeError('Invalid PTY frame')
}
export function target(sessionId: unknown, sandboxId: unknown, ptyId: unknown): PtyTarget {
  return { sessionId: identifier(sessionId, 'session'), sandboxId: identifier(sandboxId, 'sandbox'), ptyId: identifier(ptyId, 'id') }
}
export function lease(value: unknown): PtyRemoteLease {
  const input = value as Partial<PtyRemoteLease>
  if (input?.source !== 'user') throw new TypeError('Invalid PTY control source')
  return {
    ...target(input.sessionId, input.sandboxId, input.ptyId),
    selectionId: identifier(input.selectionId, 'selection'),
    source: 'user',
    token: identifier(input.token, 'control lease'),
    generation: integer(input.generation, 'control generation'),
  }
}
export const decodeLease = lease

function parameter(name: string, typeSymbol: string, parse: (value: unknown) => unknown = value => identifier(value, name)): InvocationDescriptor['parameters'][number] {
  return { name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) } }
}
function openOptions(value: unknown): PtyOpenOptions {
  const input = value as Partial<PtyOpenOptions>
  const ptyId = input?.ptyId === undefined ? undefined : identifier(input.ptyId, 'id')
  const cwd = optionalString(input?.cwd, 'cwd')
  const user = optionalString(input?.user, 'user')
  let envs: Record<string, string> | undefined
  if (input?.envs !== undefined) {
    if (!input.envs || typeof input.envs !== 'object' || Array.isArray(input.envs)
      || Object.values(input.envs).some(item => typeof item !== 'string')) throw new TypeError('Invalid PTY environment')
    envs = { ...input.envs }
  }
  return {
    cols: integer(input?.cols, 'columns', 1, 1000),
    rows: integer(input?.rows, 'rows', 1, 1000),
    ...(ptyId === undefined ? {} : { ptyId }),
    ...(cwd === undefined ? {} : { cwd }),
    ...(user === undefined ? {} : { user }),
    ...(envs === undefined ? {} : { envs }),
  }
}
function result(value: unknown): PtyResult {
  if (!['ok', 'stale', 'failed', 'busy', 'denied', 'network', 'not-found', 'invalid'].includes(String(value))) {
    throw new TypeError('Invalid PTY result')
  }
  return value as PtyResult
}
function source(value: unknown): 'user' {
  if (value !== 'user') throw new TypeError('Invalid PTY source')
  return 'user'
}
function snapshots(value: unknown): PtySnapshotWire[] {
  if (!Array.isArray(value)) throw new TypeError('Invalid PTY snapshots')
  return value.map(decodeSnapshot)
}
const optionalSnapshot = (value: unknown) => value === undefined ? undefined : decodeSnapshot(value)
const optionalLease = (value: unknown) => value === undefined ? undefined : lease(value)
function frame(value: unknown): PtyFrameWire {
  const input = value as Partial<PtyFrameWire>
  if (input?.type === 'data') {
    const sequence = integer(input.sequence, 'sequence', 1)
    const data = encodeBytes(decodeBytes(input.data))
    return { type: 'data', sequence, data }
  }
  if (input?.type === 'state') return { type: 'state', snapshot: decodeSnapshot(input.snapshot) }
  throw new TypeError('Invalid PTY frame')
}
const stringParameter = (name: string) => parameter(name, 'string')
const selection = [stringParameter('sessionId'), stringParameter('sandboxId'), stringParameter('selectionId')]
const ptyTarget = [...selection, stringParameter('ptyId')]
const descriptor = (method: string, parameters: InvocationDescriptor['parameters'], output: InvocationDescriptor['result'], mode?: 'stream'): InvocationDescriptor => ({
  id: PLUGIN_ID + '#' + ptyService + '/' + method,
  service: ptyService, namespace: ptyService, method,
  ...(mode ? { mode } : {}),
  invocation: { kind: 'direct' }, parameters, cancellation: { parameter: 'signal' }, result: output,
})
const snapshotResult: InvocationDescriptor['result'] = {
  mode: 'strict', typeSymbol: 'PtySnapshotWire | undefined', create: () => ({ parse: optionalSnapshot }), encode: optionalSnapshot, decode: optionalSnapshot,
}
const snapshotsResult: InvocationDescriptor['result'] = {
  mode: 'strict', typeSymbol: 'PtySnapshotWire[]', create: () => ({ parse: snapshots }), encode: snapshots, decode: snapshots,
}
const resultResult: InvocationDescriptor['result'] = {
  mode: 'strict', typeSymbol: 'PtyResult', create: () => ({ parse: result }), decode: result,
}
const leaseResult: InvocationDescriptor['result'] = {
  mode: 'strict', typeSymbol: 'PtyRemoteLease | undefined', create: () => ({ parse: optionalLease }), encode: optionalLease, decode: optionalLease,
}
const frameResult: InvocationDescriptor['result'] = {
  mode: 'strict', typeSymbol: 'PtyFrameWire', create: () => ({ parse: frame }),
}
export const ptyDescriptors: InvocationDescriptor[] = [
  descriptor('list', selection, snapshotsResult),
  descriptor('open', [...selection, parameter('options', 'PtyOpenOptions', openOptions)], snapshotResult),
  descriptor('reconnect', ptyTarget, snapshotResult),
  descriptor('watch', ptyTarget, frameResult, 'stream'),
  descriptor('input', [...ptyTarget, parameter('control', 'PtyRemoteLease', lease), parameter('data', 'string', value => encodeBytes(decodeBytes(value)))], resultResult),
  descriptor('resize', [...ptyTarget, parameter('control', 'PtyRemoteLease', lease), parameter('cols', 'number', value => integer(value, 'columns', 1, 1000)), parameter('rows', 'number', value => integer(value, 'rows', 1, 1000))], snapshotResult),
  descriptor('requestControl', [...ptyTarget, parameter('source', 'PtyControlSource', source)], leaseResult),
  descriptor('releaseControl', [...ptyTarget, parameter('control', 'PtyRemoteLease', lease)], resultResult),
  descriptor('returnControl', [...ptyTarget, parameter('control', 'PtyRemoteLease', lease)], resultResult),
  descriptor('disconnect', ptyTarget, snapshotResult),
  descriptor('close', ptyTarget, resultResult),
]
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertResourceMap { sandbox: TypertResource<string>; pty: TypertResource<string> }
  interface TypertRemoteNamespaceMap { e2bSandboxPty: PtyRemote }
}
export type PtyRuntimeLike = Pick<PtyRuntime, 'list' | 'snapshot' | 'watch' | 'create' | 'reconnect' | 'sendInput' | 'resize' | 'requestControl' | 'releaseControl' | 'disconnect' | 'kill' | 'close'>
