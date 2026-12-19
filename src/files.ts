/** Host-only sandbox file operations. Credentials and signed URLs stay in the SDK. */
import { randomUUID } from 'node:crypto'
import { posix } from 'node:path'
import { FileType, type Sandbox, type WatchHandle } from 'e2b'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { DirectoryFrame, FileContent, FileEntry, FileMutation, FileOperation, FileTarget, FileUpload, FileUploadResult } from './files-wire.js'
import { hashBytes, MAX_WORKSPACE_FILE_BYTES, remoteFingerprint, transferFile, type RemoteFingerprint } from './transfer.js'

export interface FileAccess extends FileTarget { sandbox: Sandbox; check: () => void }
const PREVIEW_BYTES = 8 * 1024 * 1024
const TEXT_BYTES = 2 * 1024 * 1024

export function sandboxPath(value: string): string {
  const path = posix.resolve('/', value)
  if (!posix.isAbsolute(value) || value.includes('\0') || path !== (value.replace(/\/+$/u, '') || '/')) {
    throw new ToolArgsError(['Use a normalized absolute sandbox path'])
  }
  return path
}

/** Inspect every component before following a file path. Directory links stay visible in listings. */
export async function safeSandboxPath(sandbox: Sandbox, value: string, signal: AbortSignal, includeLeaf = true): Promise<void> {
  const path = sandboxPath(value)
  const parts = path.split('/').filter(Boolean)
  const directories = includeLeaf ? parts : parts.slice(0, -1)
  let current = ''
  for (const [index, part] of directories.entries()) {
    signal.throwIfAborted()
    current += '/' + part
    const entry = await sandbox.files.getInfo(current, { signal })
    if (entry.type === FileType.SYMLINK || entry.symlinkTarget !== undefined
      || (index < parts.length - 1 && entry.type !== FileType.DIR)) {
      throw new ToolArgsError(['Sandbox path contains a symbolic link or non-directory component'])
    }
  }
}

function sameFingerprint(a: RemoteFingerprint | undefined, b: RemoteFingerprint | undefined): boolean {
  return a?.kind === b?.kind && a?.size === b?.size && a?.hash === b?.hash
}

/** Bound each SDK stream and verify bytes against the shared transfer fingerprint. */
export async function verifiedFileBytes(sandbox: Sandbox, path: string, signal: AbortSignal, limit = MAX_WORKSPACE_FILE_BYTES): Promise<Uint8Array> {
  await safeSandboxPath(sandbox, path, signal)
  const before = await remoteFingerprint(sandbox, path, signal)
  if (before?.kind !== 'file' || before.size > limit) throw new ToolArgsError(['File is unavailable or exceeds the file limit'])
  const stream = await sandbox.files.read(path, { format: 'stream', signal, streamIdleTimeoutMs: 15_000 })
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  let complete = false
  try {
    while (true) {
      signal.throwIfAborted()
      const part = await reader.read()
      if (part.done) { complete = true; break }
      size += part.value.byteLength
      if (size > limit) throw new ToolArgsError(['File exceeds the file limit'])
      chunks.push(part.value)
    }
  } finally {
    if (!complete) {
      try { await reader.cancel() } catch { /* The aborted stream may already be closed. */ }
    }
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  await safeSandboxPath(sandbox, path, signal)
  const after = await remoteFingerprint(sandbox, path, signal)
  if (size !== before.size || hashBytes(bytes) !== before.hash || !sameFingerprint(before, after)) {
    throw new ToolArgsError(['File changed while reading. Refresh and retry'])
  }
  return bytes
}

function contentType(bytes: Uint8Array): { mime: string; kind: FileContent['kind']; text?: string } {
  const start = Buffer.from(bytes.subarray(0, 16))
  if (start.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { mime: 'image/png', kind: 'image' }
  if (start[0] === 255 && start[1] === 216 && start[2] === 255) return { mime: 'image/jpeg', kind: 'image' }
  if (/^GIF8[79]a/u.test(start.toString('ascii'))) return { mime: 'image/gif', kind: 'image' }
  if (start.toString('ascii', 0, 4) === 'RIFF' && start.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', kind: 'image' }
  if (start[0] === 66 && start[1] === 77) return { mime: 'image/bmp', kind: 'image' }
  if (start.toString('ascii', 0, 5) === '%PDF-') return { mime: 'application/pdf', kind: 'binary' }
  if (start[0] === 80 && start[1] === 75 && start[2] === 3 && start[3] === 4) return { mime: 'application/zip', kind: 'binary' }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)) throw new Error('Binary content')
    return { mime: 'text/plain;charset=utf-8', kind: 'text', text }
  } catch { return { mime: 'application/octet-stream', kind: 'binary' } }
}

export async function readSandboxFile(target: FileAccess, value: string, preview: boolean, signal: AbortSignal): Promise<FileContent> {
  const path = sandboxPath(value)
  const fallback: FileContent = { status: 'failed', path, mime: 'application/octet-stream', size: 0, kind: 'binary' }
  try {
    target.check()
    await safeSandboxPath(target.sandbox, path, signal)
    const info = await target.sandbox.files.getInfo(path, { signal })
    fallback.size = info.size
    if (info.type !== FileType.FILE) return { ...fallback, status: 'unsupported' }
    if (info.size > (preview ? PREVIEW_BYTES : MAX_WORKSPACE_FILE_BYTES)) return { ...fallback, status: 'too-large' }
    const bytes = await verifiedFileBytes(target.sandbox, path, signal, preview ? PREVIEW_BYTES : MAX_WORKSPACE_FILE_BYTES)
    target.check()
    const content = contentType(bytes)
    const result = { ...fallback, ...content, size: bytes.byteLength, hash: hashBytes(bytes) }
    if (preview && (content.kind === 'binary' || (content.kind === 'text' && bytes.byteLength > TEXT_BYTES))) {
      return { ...result, text: undefined, status: content.kind === 'binary' ? 'unsupported' : 'too-large' }
    }
    return { ...result, status: 'ok', ...(!preview || content.kind === 'image' ? { data: Buffer.from(bytes).toString('base64') } : {}) }
  } catch { return fallback }
}

async function directory(target: FileAccess, path: string, signal: AbortSignal): Promise<DirectoryFrame> {
  const frame: DirectoryFrame = { sessionId: target.sessionId, sandboxId: target.sandboxId, selectionId: target.selectionId, path, status: 'failed', entries: [] }
  try {
    target.check()
    if (!(await target.sandbox.files.exists(path, { signal }))) return { ...frame, status: 'missing' }
    await safeSandboxPath(target.sandbox, path, signal)
    const raw = await target.sandbox.files.list(path, { depth: 1, signal })
    target.check()
    const entries: FileEntry[] = raw.filter(entry => entry.name && entry.name !== '.' && entry.name !== '..' && !/[\/\0]/u.test(entry.name))
      .map(entry => ({
        name: entry.name, path: posix.join(path, entry.name), size: Math.max(0, entry.size),
        type: entry.symlinkTarget !== undefined ? 'symlink' : entry.type === FileType.FILE ? 'file' : entry.type === FileType.DIR ? 'dir' : entry.type === FileType.SYMLINK ? 'symlink' : 'other',
        ...(entry.modifiedTime instanceof Date && Number.isFinite(entry.modifiedTime.getTime()) ? { modifiedAt: entry.modifiedTime.toISOString() } : {}),
      }))
    entries.sort((a, b) => Number(b.type === 'dir') - Number(a.type === 'dir') || a.name.localeCompare(b.name))
    return { ...frame, status: 'ready', entries }
  } catch {
    try { target.check() } catch { frame.status = 'stale' }
    return frame
  }
}

/** One SDK watch per opened directory. Events mark a dirty bit and never queue snapshots. */
export async function* watchSandboxDirectory(target: FileAccess, value: string, signal: AbortSignal): AsyncGenerator<DirectoryFrame> {
  const path = sandboxPath(value)
  let wake: (() => void) | undefined
  let dirty = false
  let disconnected = false
  let watch: WatchHandle | undefined
  let timer: NodeJS.Timeout | undefined
  const changed = () => { dirty = true; wake?.() }
  const aborted = () => wake?.()
  signal.addEventListener('abort', aborted, { once: true })
  try {
    const initial = await directory(target, path, signal)
    if (signal.aborted) return
    if (initial.status !== 'ready') { yield initial; return }
    try {
      watch = await target.sandbox.files.watchDir(path, changed, {
        signal, timeoutMs: 0, recursive: false, onExit: () => { disconnected = true; wake?.() },
      })
    } catch { disconnected = true }
    if (signal.aborted) return
    // Close the list/watch registration gap before publishing the initial frame.
    yield await directory(target, path, signal)
    while (!signal.aborted) {
      target.check()
      if (disconnected) { yield { ...initial, status: 'disconnected', entries: [] }; return }
      if (!dirty) {
        await new Promise<void>(resolve => { wake = resolve; timer = setTimeout(resolve, 1000) })
        wake = undefined
        clearTimeout(timer)
        continue
      }
      await new Promise<void>(resolve => { wake = resolve; timer = setTimeout(resolve, 80) })
      wake = undefined
      clearTimeout(timer)
      if (signal.aborted) return
      dirty = false
      const frame = await directory(target, path, signal)
      if (!signal.aborted) yield frame
      if (frame.status !== 'ready') return
    }
  } catch {
    if (!signal.aborted) yield { sessionId: target.sessionId, sandboxId: target.sandboxId, selectionId: target.selectionId, path, entries: [], status: 'stale' }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', aborted)
    await watch?.stop().catch(() => undefined)
  }
}

export async function mutateSandboxFile(target: FileAccess, request: FileMutation, signal: AbortSignal): Promise<FileOperation> {
  const path = sandboxPath(request.path)
  if (path === '/') return { status: 'failed', path }
  try {
    target.check()
    await safeSandboxPath(target.sandbox, path, signal, request.kind !== 'mkdir')
    target.check()
    if (request.kind === 'mkdir') {
      if (await target.sandbox.files.exists(path, { signal })) return { status: 'conflict', path }
      target.check()
      await target.sandbox.files.makeDir(path, { signal })
    } else if (request.kind === 'rename') {
      if (!request.name || request.name === '.' || request.name === '..' || /[\/\0]/u.test(request.name)) return { status: 'failed', path }
      const destination = posix.join(posix.dirname(path), request.name)
      if (await target.sandbox.files.exists(destination, { signal })) return { status: 'conflict', path }
      target.check()
      await target.sandbox.files.rename(path, destination, { signal })
    } else {
      if (request.confirmedPath !== path) return { status: 'failed', path }
      target.check()
      await target.sandbox.files.remove(path, { signal })
    }
    target.check()
    return { status: 'ok', path }
  } catch { return { status: signal.aborted ? 'canceled' : 'failed', path } }
}

interface PendingUpload { target: FileTarget; sandbox: Sandbox; path: string; hash: string; expected?: RemoteFingerprint; expiresAt: number }
export class BrowserUploads {
  private readonly scans = new Map<string, PendingUpload>()
  private readonly locks = new Set<string>()
  dispose() { this.scans.clear() }

  async upload(target: FileAccess, request: FileUpload, signal: AbortSignal): Promise<FileUploadResult> {
    const path = sandboxPath(request.path)
    const lock = target.sandboxId + ':' + path
    if (this.locks.has(lock)) return { status: 'failed', path, message: 'A transfer is in progress. Refresh and retry.' }
    this.locks.add(lock)
    // Consume decisions before any asynchronous validation, including failed attempts.
    const pending = request.scanId ? this.scans.get(request.scanId) : undefined
    if (request.scanId) this.scans.delete(request.scanId)
    try {
      target.check()
      if (request.data.length > Math.ceil(MAX_WORKSPACE_FILE_BYTES / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(request.data)) {
        return { status: 'failed', path, message: 'Use a file up to 64 MiB.' }
      }
      const bytes = Buffer.from(request.data, 'base64')
      if (bytes.byteLength > MAX_WORKSPACE_FILE_BYTES) return { status: 'failed', path }
      const hash = hashBytes(bytes)
      if (request.scanId && (!pending || pending.expiresAt < Date.now() || pending.sandbox !== target.sandbox
        || pending.target.sessionId !== target.sessionId || pending.target.selectionId !== target.selectionId
        || pending.path !== path || pending.hash !== hash)) return { status: 'stale', path }
      await safeSandboxPath(target.sandbox, path, signal, false)
      const expected = await remoteFingerprint(target.sandbox, path, signal)
      target.check()
      if (expected?.kind === 'other') return { status: 'failed', path, message: 'Target is a link, directory or unsupported file.' }
      if (request.scanId && !sameFingerprint(expected, pending?.expected)) return { status: 'stale', path }
      if (!request.scanId && expected) {
        for (const [id, scan] of this.scans) if (scan.expiresAt < Date.now() || scan.target.sessionId === target.sessionId) this.scans.delete(id)
        while (this.scans.size >= 32) this.scans.delete(this.scans.keys().next().value!)
        const scanId = randomUUID()
        this.scans.set(scanId, { target, sandbox: target.sandbox, path, hash, expected, expiresAt: Date.now() + 10 * 60_000 })
        return { status: 'confirm', path, scanId }
      }
      const result = await transferFile(target.sandbox, path, bytes, {
        signal, provider: target.sandbox.sandboxDomain.endsWith('.sandbox.aliyuncs.com') ? 'aliyun' : 'custom', hash, expected,
        checkSource: target.check, checkParents: () => safeSandboxPath(target.sandbox, path, signal, false), progress: () => {},
      })
      if (result.ok) return { status: 'ok', path, confirmedBytes: bytes.byteLength, totalBytes: bytes.byteLength, cleaned: result.cleaned }
      return { status: signal.aborted ? 'canceled' : 'failed', path, message: result.reason, confirmedBytes: result.confirmed, totalBytes: result.total, phase: result.phase, cleaned: result.cleaned }
    } catch { return { status: signal.aborted ? 'canceled' : 'failed', path, message: 'Refresh and retry the transfer.' } }
    finally { this.locks.delete(lock) }
  }
}
