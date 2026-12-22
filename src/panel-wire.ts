/** Shared Remote descriptor. Both bundles use the same endpoint and cancellation contract. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { PanelSnapshot } from './panel.js'
import type { ChangeResult, Comparison, FileBrowseResult, FileChange, FileDownloadResult, FileNotice, FilePreview } from './files/types.js'
import { PLUGIN_ID } from './plugin-id.js'

export const panelService = 'e2bSandboxPanel'
export type PanelAction = 'pause' | 'resume' | 'renew' | 'destroy'
export type PanelResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'rejected' | 'offline'
export interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal): Promise<RemoteResult<PanelResult>>
  watchFiles(sessionId: string, sandboxId: string, selectionId: string, path: string, signal: AbortSignal): AsyncIterable<FileNotice>
  previewFile(sessionId: string, sandboxId: string, selectionId: string, path: string, signal: AbortSignal): Promise<RemoteResult<FilePreview>>
  changeFile(sessionId: string, sandboxId: string, selectionId: string, change: FileChange, signal: AbortSignal): Promise<RemoteResult<ChangeResult>>
  compareFiles(sessionId: string, sandboxId: string, selectionId: string, paths: string[], signal: AbortSignal): Promise<RemoteResult<Comparison>>
  browseFiles(sessionId: string, sandboxId: string, selectionId: string, path: string, signal: AbortSignal): Promise<RemoteResult<FileBrowseResult>>
  downloadFile(sessionId: string, sandboxId: string, selectionId: string, path: string, destinationPath: string, overwriteVersion: string | undefined, signal: AbortSignal): Promise<RemoteResult<FileDownloadResult>>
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

function relativePath(value: unknown): string {
  if (typeof value !== 'string' || value.includes('\0') || value.includes('\\') || value.startsWith('/')) {
    throw new TypeError('Invalid E2B workspace-relative path')
  }
  if (value !== '' && value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new TypeError('Invalid E2B workspace-relative path segments')
  }
  return value
}

function optionalVersion(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !value) throw new TypeError('Invalid local workspace version')
  return value
}

function fileBrowseResult(value: unknown): FileBrowseResult {
  const result = value as FileBrowseResult
  if (!result || !['ok', 'error', 'stale'].includes(result.status) || typeof result.path !== 'string' || !Array.isArray(result.entries)) {
    throw new TypeError('Invalid E2B file browse result')
  }
  for (const item of result.entries) {
    if (!item || typeof item.name !== 'string' || typeof item.path !== 'string'
      || !['file', 'directory', 'symlink', 'other'].includes(item.kind)
      || !Number.isSafeInteger(item.size) || item.size < 0 || !Number.isSafeInteger(item.mode)
      || typeof item.permissions !== 'string' || item.modifiedAt !== undefined && typeof item.modifiedAt !== 'string') {
      throw new TypeError('Invalid E2B file entry')
    }
  }
  if (result.error !== undefined && typeof result.error !== 'string') throw new TypeError('Invalid E2B file error')
  return result
}

function fileDownloadResult(value: unknown): FileDownloadResult {
  const result = value as FileDownloadResult
  if (!result || !['downloaded', 'conflict', 'failed', 'cancelled', 'stale'].includes(result.status) || typeof result.sourcePath !== 'string') {
    throw new TypeError('Invalid E2B file download result')
  }
  if (result.targetPath !== undefined && typeof result.targetPath !== 'string'
    || result.bytes !== undefined && (!Number.isSafeInteger(result.bytes) || result.bytes < 0)
    || result.files !== undefined && (!Number.isSafeInteger(result.files) || result.files < 0)
    || result.overwriteVersion !== undefined && typeof result.overwriteVersion !== 'string'
    || result.message !== undefined && typeof result.message !== 'string') {
    throw new TypeError('Invalid E2B file download result fields')
  }
  return result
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

export const browseFilesDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/browseFiles', service: panelService, namespace: panelService,
  method: 'browseFiles', invocation: { kind: 'direct' },
  parameters: [
    parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'), parameter('selectionId', 'string'),
    parameter('path', 'string', relativePath),
  ],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'FileBrowseResult', create: () => ({ parse: fileBrowseResult }), decode: fileBrowseResult },
}

export const downloadFileDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/downloadFile', service: panelService, namespace: panelService,
  method: 'downloadFile', invocation: { kind: 'direct' },
  parameters: [
    parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'), parameter('selectionId', 'string'),
    parameter('path', 'string', relativePath), parameter('destinationPath', 'string', relativePath),
    parameter('overwriteVersion', 'string', optionalVersion, true),
  ],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'FileDownloadResult', create: () => ({ parse: fileDownloadResult }), decode: fileDownloadResult },
}

function changeRequest(value: unknown): FileChange {
  const request = value as FileChange
  if (!request || !['mkdir', 'rename', 'delete', 'upload'].includes(request.action)
    || typeof request.value !== 'string' || !request.value) throw new TypeError('Invalid file change')
  relativePath(request.path)
  if (request.action === 'upload') relativePath(request.value)
  if (request.action === 'delete' && (!request.path || request.value !== '/home/user/workspace/' + request.path)) {
    throw new TypeError('Invalid deletion confirmation')
  }
  return request
}

function selectedPaths(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 10000 || new Set(value).size !== value.length
    || value.some(item => !relativePath(item))) throw new TypeError('Invalid file selection')
  return value
}

function comparison(value: unknown): Comparison {
  const result = value as Comparison
  if (!result || typeof result.scanId !== 'string' || typeof result.workspace !== 'string' || !Array.isArray(result.items)
    || result.error !== undefined && typeof result.error !== 'string') throw new TypeError('Invalid file comparison')
  for (const item of result.items) {
    if (!item || !relativePath(item.path) || !['new', 'conflict', 'same', 'blocked'].includes(item.status)
      || item.message !== undefined && typeof item.message !== 'string'
      || item.difference !== undefined && typeof item.difference !== 'string') throw new TypeError('Invalid comparison item')
  }
  return result
}

function preview(value: unknown): FilePreview {
  const result = value as FilePreview
  if (result?.kind === 'error' && typeof result.message === 'string') return result
  if (result?.kind === 'text' && typeof result.content === 'string') return result
  if (result?.kind === 'image' && typeof result.content === 'string'
    && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/]+=*$/u.test(result.content)) return result
  throw new TypeError('Invalid file preview')
}

function changeResult(value: unknown): ChangeResult {
  const result = value as ChangeResult
  if (!result || !['ok', 'error'].includes(result.status) || typeof result.message !== 'string') throw new TypeError('Invalid file result')
  return result
}

function notice(value: unknown): FileNotice {
  if (value !== 'refresh' && value !== 'disconnected') throw new TypeError('Invalid file event')
  return value
}

function fileDescriptor(method: keyof PanelRemote, input: InvocationDescriptor['parameters'][number],
  typeSymbol: string, parse: (value: unknown) => unknown): InvocationDescriptor {
  return {
    id: PLUGIN_ID + '#' + panelService + '/' + method, service: panelService, namespace: panelService,
    method, invocation: { kind: 'direct' }, ...(method === 'watchFiles' ? { mode: 'stream' as const } : {}),
    parameters: [...browseFilesDescriptor.parameters.slice(0, 3), input], cancellation: { parameter: 'signal' },
    result: { mode: 'strict', typeSymbol, create: () => ({ parse }), decode: parse },
  }
}

export const panelDescriptors = [
  panelDescriptor, manageDescriptor, browseFilesDescriptor, downloadFileDescriptor,
  fileDescriptor('watchFiles', parameter('path', 'string', relativePath), 'FileNotice', notice),
  fileDescriptor('previewFile', parameter('path', 'string', relativePath), 'FilePreview', preview),
  fileDescriptor('changeFile', parameter('change', 'FileChange', changeRequest), 'ChangeResult', changeResult),
  fileDescriptor('compareFiles', parameter('paths', 'string[]', selectedPaths), 'Comparison', comparison),
]
