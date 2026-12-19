/** Session-bound file browser contract shared by Host and Client bundles. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ReturnComparison, ReturnResult } from './file-return.js'
import { PLUGIN_ID } from './plugin-id.js'

export interface FileTarget { sessionId: string; sandboxId: string; selectionId: string }
export interface FileEntry {
  name: string
  path: string
  type: 'file' | 'dir' | 'symlink' | 'other'
  size: number
  modifiedAt?: string
}
export interface DirectoryFrame extends FileTarget {
  path: string
  status: 'ready' | 'missing' | 'failed' | 'disconnected' | 'stale'
  entries: FileEntry[]
}
export interface FileContent {
  status: 'ok' | 'failed' | 'stale' | 'unsupported' | 'too-large'
  path: string
  mime: string
  size: number
  kind: 'text' | 'image' | 'binary'
  data?: string
  text?: string
  hash?: string
}
export type FileMutation =
  | { kind: 'mkdir'; path: string }
  | { kind: 'rename'; path: string; name: string }
  | { kind: 'delete'; path: string; confirmedPath: string }
export interface FileOperation { status: 'ok' | 'failed' | 'stale' | 'conflict' | 'canceled'; path: string; message?: string }
export interface FileUpload { path: string; data: string; scanId?: string }
export interface FileUploadResult extends Omit<FileOperation, 'status'> {
  status: FileOperation['status'] | 'confirm'
  scanId?: string
  confirmedBytes?: number
  totalBytes?: number
  phase?: string
  cleaned?: boolean
}
export interface FilesRemote {
  watch(target: FileTarget, path: string, signal: AbortSignal): AsyncIterable<DirectoryFrame>
  read(target: FileTarget, path: string, preview: boolean, signal: AbortSignal): Promise<RemoteResult<FileContent>>
  mutate(target: FileTarget, request: FileMutation, signal: AbortSignal): Promise<RemoteResult<FileOperation>>
  upload(target: FileTarget, request: FileUpload, signal: AbortSignal): Promise<RemoteResult<FileUploadResult>>
  compare(target: FileTarget, path: string, paths: string[], signal: AbortSignal): Promise<RemoteResult<ReturnComparison>>
  apply(target: FileTarget, scanId: string, paths: string[], overwritePaths: string[], signal: AbortSignal): Promise<RemoteResult<ReturnResult>>
  cancel(target: FileTarget, scanId: string, signal: AbortSignal): Promise<RemoteResult<boolean>>
}
export const filesService = 'e2bSandboxFiles'
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap { e2bSandboxFiles: FilesRemote }
}

function text(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0')) throw new TypeError('Invalid file parameter')
  return value
}
function target(value: unknown): FileTarget {
  const item = value as FileTarget
  return { sessionId: text(item?.sessionId), sandboxId: text(item?.sandboxId), selectionId: text(item?.selectionId) }
}
function paths(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 1000) throw new TypeError('Invalid file paths')
  return value.map(text)
}
function mutation(value: unknown): FileMutation {
  const item = value as FileMutation
  const path = text(item?.path)
  if (item.kind === 'mkdir') return { kind: item.kind, path }
  if (item.kind === 'rename') return { kind: item.kind, path, name: text(item.name) }
  if (item.kind === 'delete') return { kind: item.kind, path, confirmedPath: text(item.confirmedPath) }
  throw new TypeError('Invalid file mutation')
}
function upload(value: unknown): FileUpload {
  const item = value as FileUpload
  const path = text(item?.path)
  if (typeof item.data !== 'string' || item.data.length > 90 * 1024 * 1024) throw new TypeError('Invalid file bytes')
  return { path, data: item.data, ...(item.scanId === undefined ? {} : { scanId: text(item.scanId) }) }
}
function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new TypeError('Invalid file flag')
  return value
}
function record(value: unknown) {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid file response')
  return value
}
function parameter(name: string, parse: (value: unknown) => unknown): InvocationDescriptor['parameters'][number] {
  return { name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol: name, create: () => ({ parse }) } }
}
function descriptor(method: string, parameters: InvocationDescriptor['parameters'], stream = false): InvocationDescriptor {
  return {
    id: PLUGIN_ID + '#' + filesService + '/' + method, service: filesService, namespace: filesService, method,
    ...(stream ? { mode: 'stream' as const } : {}), invocation: { kind: 'direct' },
    parameters: [parameter('target', target), ...parameters], cancellation: { parameter: 'signal' },
    result: { mode: 'strict', typeSymbol: method + 'Result', create: () => ({ parse: record }), decode: record },
  }
}
export const filesDescriptors: InvocationDescriptor[] = [
  descriptor('watch', [parameter('path', text)], true),
  descriptor('read', [parameter('path', text), parameter('preview', boolean)]),
  descriptor('mutate', [parameter('request', mutation)]),
  descriptor('upload', [parameter('request', upload)]),
  descriptor('compare', [parameter('path', text), parameter('paths', paths)]),
  descriptor('apply', [parameter('scanId', text), parameter('paths', paths), parameter('overwritePaths', paths)]),
  { ...descriptor('cancel', [parameter('scanId', text)]), result: { mode: 'strict', typeSymbol: 'boolean', create: () => ({ parse: boolean }), decode: boolean } },
]
