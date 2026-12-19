/** Session-authorized return of selected sandbox files to the current DSH workspace. */
import { randomUUID } from 'node:crypto'
import { isAbsolute, relative, resolve, sep, posix } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { FileSystem, FsTarget, FsVersion } from '@deepseek-ai/dsh-fs'
import type { Session } from '@deepseek-ai/dsh-session'
import { FileType, type Sandbox } from 'e2b'
import { hashBytes, MAX_WORKSPACE_FILE_BYTES, remoteFingerprint, type RemoteFingerprint } from './transfer.js'

export const RETURN_MAX_FILES = 1_000
export const RETURN_MAX_BYTES = 256 * 1024 * 1024
const RETURN_TEXT_BYTES = 64 * 1024

export type ReturnEntryStatus = 'new' | 'same' | 'conflict' | 'blocked'
export interface ReturnEntry {
  path: string
  sourcePath: string
  size: number
  status: ReturnEntryStatus
  reason?: string
  sourceHash?: string
  targetHash?: string
  targetSize?: number
  sourceText?: string
  targetText?: string
}
export interface ReturnComparison { scanId: string; workspace: string; entries: ReturnEntry[] }
export interface ReturnResult {
  status: 'completed' | 'stale' | 'canceled' | 'failed'
  completedPaths: string[]
  pendingPaths: string[]
  failedPath?: string
  unconfirmedPaths?: string[]
  message: string
}
export interface ReturnTarget {
  session: Session
  sandbox: Sandbox
  sandboxId: string
  selectionId: string
  check: () => void
}
interface RemoteFile { path: string; sourcePath: string; size: number; hash: string; bytes: Uint8Array }
interface Scan {
  sessionId: string; sandboxId: string; selectionId: string; workspace: string; rootKey: string; basePath: string; expiresAt: number
  files: Map<string, RemoteFile>; entries: Map<string, ReturnEntry>
  source: Map<string, RemoteFingerprint | undefined>; remote: Map<string, RemoteFingerprint | undefined>
  localVersions: Map<string, string | undefined>; active?: AbortController
}

function validRelative(value: string): string | undefined {
  if (!value || value.includes('\0') || posix.isAbsolute(value)) return
  const normalized = value.replaceAll('\\', '/')
  const parts = normalized.split('/')
  if (parts.some(part => !part || part === '.' || part === '..')) return
  return parts.join('/')
}
function textPreview(bytes: Uint8Array | undefined): string | undefined {
  if (!bytes || bytes.byteLength > RETURN_TEXT_BYTES) return
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return }
}
function sameFingerprint(a: RemoteFingerprint | undefined, b: RemoteFingerprint | undefined): boolean {
  return a?.kind === b?.kind && a?.size === b?.size && a?.hash === b?.hash
}
function stale(message = '源文件、目标工作区或选择已变化，请重新比较'): Error { return new Error(message) }

export class FileReturnStore {
  private readonly scans = new Map<string, Scan>()
  constructor(private readonly ctx: Context, private readonly fs: FileSystem = ctx.fs) {}

  private async assertRemoteParents(target: ReturnTarget, path: string, signal: AbortSignal, includeLeaf: boolean): Promise<void> {
    const parts = path.split('/').filter(Boolean)
    const checked = includeLeaf ? parts : parts.slice(0, -1)
    let current = ''
    for (let index = 0; index < checked.length; index++) {
      signal.throwIfAborted()
      current += '/' + checked[index]
      const info = await target.sandbox.files.getInfo(current, { signal })
      if (info.type === FileType.SYMLINK || info.symlinkTarget !== undefined || (index < parts.length - 1 && info.type !== FileType.DIR)) {
        throw stale('沙箱路径包含符号链接或非目录组件')
      }
    }
  }

  private async assertLocalParents(root: FsTarget, absolutePath: string, signal: AbortSignal, includeLeaf: boolean): Promise<void> {
    const relativePath = relative(root.displayPath, absolutePath)
    if (relativePath === '..' || relativePath.startsWith('..' + sep) || isAbsolute(relativePath)) throw stale('工作区目标越界')
    const parts = relativePath.split(sep).filter(Boolean)
    const checked = includeLeaf ? parts : parts.slice(0, -1)
    for (let index = 0; index < checked.length; index++) {
      signal.throwIfAborted()
      const current = resolve(root.displayPath, ...parts.slice(0, index + 1))
      const link = await this.fs.lstat(current, undefined, signal)
      if (!link) {
        if (index < parts.length - 1) throw stale('工作区目标父目录不存在，请先创建目录并重新比较')
        continue
      }
      if (link.type === 'symlink' || link.type === 'other' || (index < parts.length - 1 && link.type !== 'directory')) throw stale('工作区目标路径包含符号链接或非目录组件')
      const resolved = await this.fs.resolve(current, { signal })
      if (!this.fs.contains(root, resolved)) throw stale('工作区目标越界')
    }
  }

  private async localBlockReason(root: FsTarget, absolutePath: string, signal: AbortSignal): Promise<string | undefined> {
    const relativePath = relative(root.displayPath, absolutePath)
    if (relativePath === '..' || relativePath.startsWith('..' + sep) || isAbsolute(relativePath)) return '目标路径越过当前工作区边界'
    const parts = relativePath.split(sep).filter(Boolean)
    for (let index = 0; index < parts.length; index++) {
      signal.throwIfAborted()
      const current = resolve(root.displayPath, ...parts.slice(0, index + 1))
      let link: Awaited<ReturnType<FileSystem['lstat']>>
      try { link = await this.fs.lstat(current, undefined, signal) }
      catch {
        if (signal.aborted) throw signal.reason
        return '无法安全检查工作区目标路径'
      }
      if (!link) {
        if (index < parts.length - 1) return '目标父目录不存在，请先创建目录并重新比较'
        continue
      }
      if (link.type === 'symlink') return '工作区目标路径包含符号链接'
      if (link.type === 'other' || (index < parts.length - 1 && link.type !== 'directory') || (index === parts.length - 1 && link.type !== 'file')) {
        return '工作区目标路径包含非普通文件组件'
      }
      try {
        const resolved = await this.fs.resolve(current, { signal })
        if (!this.fs.contains(root, resolved)) return '目标路径越过当前工作区边界'
      } catch {
        if (signal.aborted) throw signal.reason
        return '无法安全解析工作区目标路径'
      }
    }
    return undefined
  }

  async compare(target: ReturnTarget, basePath: string, selectedPaths: readonly string[], signal: AbortSignal): Promise<ReturnComparison> {
    target.check(); signal.throwIfAborted()
    if (this.ctx.workingDirectory.host(target.session)) throw stale('当前会话选择了远程工作区，请切回本机工作区后重试')
    const workspace = this.ctx.workingDirectory.get(target.session)
    const root = await this.fs.resolve(workspace, { signal })
    const rootInfo = await this.fs.stat(root, signal)
    if (rootInfo?.type !== 'directory') throw stale('当前工作区不可用')
    const base = posix.resolve('/', basePath)
    if (!posix.isAbsolute(basePath) || base !== basePath.replace(/\/+$/u, '') || !base.startsWith('/')) throw new Error('沙箱路径必须是规范绝对路径')
    const files = new Map<string, RemoteFile>()
    const entries = new Map<string, ReturnEntry>()
    const source = new Map<string, RemoteFingerprint | undefined>()
    const localVersions = new Map<string, string | undefined>()
    let totalBytes = 0
    const baseRelative = posix.relative('/home/user/workspace', base)
    if (base !== '/home/user/workspace' && (!base.startsWith('/home/user/workspace/') || baseRelative.startsWith('..'))) {
      throw new Error('仅支持回传沙箱工作区内的文件')
    }
    const blocked = (path: string, sourcePath: string, reason: string, size = 0) => entries.set(path, { path, sourcePath, size, status: 'blocked', reason })
    const visit = async (sourcePath: string, outputPath: string): Promise<void> => {
      signal.throwIfAborted(); target.check()
      const normalized = validRelative(outputPath)
      if (!normalized) { blocked(outputPath || sourcePath, sourcePath, '路径必须是当前目录下的相对路径'); return }
      const info = await target.sandbox.files.getInfo(sourcePath, { signal })
      if (info.symlinkTarget !== undefined || info.type === FileType.SYMLINK) { blocked(normalized, sourcePath, '符号链接不回传', info.size); return }
      if (info.type === FileType.DIR) {
        const children = await target.sandbox.files.list(sourcePath, { depth: 1, signal })
        for (const child of children) {
          if (files.size + entries.size >= RETURN_MAX_FILES) throw new Error('选择的文件超过 1000 项限制')
          if (!child.name || /[\/\0]/u.test(child.name)) continue
          await visit(posix.join(sourcePath, child.name), normalized + '/' + child.name)
        }
        return
      }
      if (info.type !== FileType.FILE) { blocked(normalized, sourcePath, '源路径不是普通文件', info.size); return }
      await this.assertRemoteParents(target, sourcePath, signal, true)
      if (info.size > MAX_WORKSPACE_FILE_BYTES) { blocked(normalized, sourcePath, '文件超过 64 MiB 限制', info.size); return }
      if (totalBytes + info.size > RETURN_MAX_BYTES) throw new Error('选择的文件超过 256 MiB 限制')
      const before = await remoteFingerprint(target.sandbox, sourcePath, signal)
      const bytes = await target.sandbox.files.read(sourcePath, { format: 'bytes', signal })
      const after = await remoteFingerprint(target.sandbox, sourcePath, signal)
      if (!sameFingerprint(before, after) || before?.kind !== 'file' || hashBytes(bytes) !== before.hash) throw stale('沙箱文件在比较时发生变化，请重新比较')
      source.set(normalized, before)
      files.set(normalized, { path: normalized, sourcePath, size: bytes.byteLength, hash: before.hash!, bytes })
      totalBytes += bytes.byteLength
    }
    for (const selected of selectedPaths) {
      const name = validRelative(selected)
      if (!name) { blocked(selected, posix.join(base, selected), '路径必须是当前目录下的相对路径'); continue }
      await visit(posix.join(base, name), name)
    }
    if (!files.size && !entries.size) throw new Error('未选择文件')
    const remote = new Map<string, RemoteFingerprint | undefined>()
    for (const file of files.values()) {
      const targetPath = resolve(workspace, ...[baseRelative, file.path].filter(Boolean).join('/').split('/'))
      const blockReason = await this.localBlockReason(root, targetPath, signal)
      if (blockReason) {
        entries.set(file.path, { path: file.path, sourcePath: file.sourcePath, size: file.size, status: 'blocked', reason: blockReason, sourceHash: file.hash, sourceText: textPreview(file.bytes) })
        continue
      }
      const destination = await this.fs.resolve(targetPath, { signal })
      if (!this.fs.contains(root, destination)) { blocked(file.path, file.sourcePath, '目标路径越过当前工作区边界', file.size); continue }
      const link = await this.fs.lstat(targetPath, undefined, signal)
      const info = await this.fs.stat(destination, signal)
      localVersions.set(file.path, info === undefined ? undefined : String(info.version))
      const targetBytes = info?.type === 'file' ? await this.fs.readBytes(destination, signal, MAX_WORKSPACE_FILE_BYTES) : undefined
      const targetHash = targetBytes ? hashBytes(targetBytes) : undefined
      const fingerprint: RemoteFingerprint | undefined = info === undefined ? undefined : info.type === 'file' ? { kind: 'file', size: info.size ?? targetBytes?.byteLength ?? 0, hash: targetHash } : { kind: 'other', size: info.size ?? 0 }
      remote.set(file.path, fingerprint)
      let status: ReturnEntryStatus = fingerprint === undefined ? 'new' : fingerprint.kind === 'other' || link?.type === 'symlink' ? 'blocked' : fingerprint.hash === file.hash && fingerprint.size === file.size ? 'same' : 'conflict'
      entries.set(file.path, { path: file.path, sourcePath: file.sourcePath, size: file.size, status, reason: status === 'blocked' ? '目标路径是符号链接、目录或越界路径' : undefined, sourceHash: file.hash, targetHash, targetSize: fingerprint?.size, sourceText: textPreview(file.bytes), targetText: textPreview(targetBytes) })
    }
    target.check()
    const scan: Scan = { sessionId: String(target.session.id), sandboxId: target.sandboxId, selectionId: target.selectionId, workspace, rootKey: String(root.targetKey), basePath: baseRelative, expiresAt: Date.now() + 10 * 60_000, files, entries, source, remote, localVersions }
    const scanId = randomUUID(); this.prune(); this.scans.set(scanId, scan)
    return { scanId, workspace, entries: [...entries.values()] }
  }

  async apply(target: ReturnTarget, scanId: string, paths: readonly string[], overwritePaths: readonly string[], signal: AbortSignal): Promise<ReturnResult> {
    const scan = this.scans.get(scanId)
    if (!scan || scan.expiresAt <= Date.now() || scan.sessionId !== String(target.session.id) || scan.sandboxId !== target.sandboxId || scan.selectionId !== target.selectionId) throw stale('比较已过期或不属于当前会话')
    if (scan.active) throw stale('回传已在进行')
    if (paths.some(path => !scan.entries.has(path)) || new Set(paths).size !== paths.length
      || overwritePaths.some(path => !paths.includes(path) || scan.entries.get(path)?.status !== 'conflict')
      || new Set(overwritePaths).size !== overwritePaths.length) throw stale('所选路径或覆盖选项与比较结果不一致，请重新比较')
    scan.active = new AbortController(); const combined = AbortSignal.any([signal, scan.active.signal])
    const selected = new Set(paths); const overwrite = new Set(overwritePaths); const completed: string[] = []; const pending: string[] = []
    let failedPath: string | undefined
    try {
      target.check(); combined.throwIfAborted()
      if (this.ctx.workingDirectory.host(target.session)) throw stale('当前会话已切换到远程工作区，请重新比较')
      const workspace = this.ctx.workingDirectory.get(target.session); const root = await this.fs.resolve(workspace, { signal: combined })
      if (workspace !== scan.workspace || String(root.targetKey) !== scan.rootKey) throw stale()
      for (const file of scan.files.values()) {
        if (!selected.has(file.path)) continue
        const entry = scan.entries.get(file.path)
        if (!entry || entry.status === 'blocked' || (entry.status !== 'new' && !overwrite.has(file.path))) { pending.push(file.path); continue }
        combined.throwIfAborted(); target.check()
        if (this.ctx.workingDirectory.host(target.session)) throw stale('当前会话已切换到远程工作区，请重新比较')
        const currentWorkspace = this.ctx.workingDirectory.get(target.session)
        const currentRoot = await this.fs.resolve(currentWorkspace, { signal: combined })
        if (currentWorkspace !== scan.workspace || String(currentRoot.targetKey) !== scan.rootKey) throw stale()
        const targetPath = resolve(currentWorkspace, ...[scan.basePath, file.path].filter(Boolean).join('/').split('/')); const destination = await this.fs.resolve(targetPath, { signal: combined })
        await this.assertLocalParents(currentRoot, targetPath, combined, true)
        if (!this.fs.contains(root, destination)) { pending.push(file.path); continue }
        const link = await this.fs.lstat(targetPath, undefined, combined); if (link?.type === 'symlink') { pending.push(file.path); continue }
        const info = await this.fs.stat(destination, combined)
        if ((info === undefined ? undefined : String(info.version)) !== scan.localVersions.get(file.path)) throw stale()
        const currentBytes = info?.type === 'file' ? await this.fs.readBytes(destination, combined, MAX_WORKSPACE_FILE_BYTES) : undefined
        const currentFingerprint: RemoteFingerprint | undefined = info === undefined ? undefined : info.type === 'file' ? { kind: 'file', size: info.size ?? currentBytes?.byteLength ?? 0, hash: currentBytes ? hashBytes(currentBytes) : undefined } : { kind: 'other', size: info.size ?? 0 }
        if (!sameFingerprint(currentFingerprint, scan.remote.get(file.path))) throw stale()
        let expected: { kind: 'createIfAbsent' } | { kind: 'replaceIfVersion'; version: FsVersion } | undefined
        if (!info) expected = { kind: 'createIfAbsent' }
        else if (info.type === 'file' && String(info.version) === scan.localVersions.get(file.path)) expected = { kind: 'replaceIfVersion', version: info.version }
        if (!expected) { pending.push(file.path); continue }
        await this.assertRemoteParents(target, file.sourcePath, combined, true)
        const currentSource = await remoteFingerprint(target.sandbox, file.sourcePath, combined)
        if (!sameFingerprint(currentSource, scan.source.get(file.path)) || currentSource?.hash !== file.hash) throw stale()
        combined.throwIfAborted(); target.check()
        if (this.ctx.workingDirectory.host(target.session)) throw stale('当前会话已切换到远程工作区，请重新比较')
        const confirmedWorkspace = this.ctx.workingDirectory.get(target.session)
        if (confirmedWorkspace !== currentWorkspace) throw stale()
        try { await this.fs.writeBytes(destination, file.bytes, expected, combined, { mode: 'workspace-write', workspaceRoot: currentWorkspace, sessionId: String(target.session.id) } as never); completed.push(file.path) }
        catch { if (combined.aborted) throw new Error('canceled'); failedPath = file.path; pending.push(file.path); break }
      }
      for (const path of selected) if (!completed.includes(path) && !pending.includes(path)) pending.push(path)
      return { status: failedPath ? 'failed' : 'completed', completedPaths: completed, pendingPaths: pending, ...(failedPath ? { failedPath } : {}), message: pending.length ? '部分文件未写入，请查看结果后重试' : '文件已回传' }
    } catch (error) {
      for (const path of selected) if (!completed.includes(path) && !pending.includes(path)) pending.push(path)
      if (combined.aborted || error instanceof Error && error.message === 'canceled') return { status: 'canceled', completedPaths: completed, pendingPaths: pending, message: '回传已取消' }
      if (error instanceof Error && error.message.includes('重新比较')) return { status: 'stale', completedPaths: completed, pendingPaths: pending, message: error.message }
      return { status: 'failed', completedPaths: completed, pendingPaths: pending, ...(failedPath ? { failedPath } : {}), message: '回传失败，请查看未完成文件后重试' }
    } finally { scan.active = undefined; this.scans.delete(scanId) }
  }
  cancel(sessionId: string, scanId: string): void { const scan = this.scans.get(scanId); if (!scan || scan.sessionId !== sessionId) return; if (scan.active) scan.active.abort(); else this.scans.delete(scanId) }
  private prune(): void {
    const now = Date.now()
    for (const [id, scan] of this.scans) if (scan.expiresAt <= now && !scan.active) this.scans.delete(id)
    while (this.scans.size >= 32) {
      const oldest = [...this.scans].find(([, scan]) => !scan.active)?.[0]
      if (!oldest) return
      this.scans.delete(oldest)
    }
  }
  dispose(): void { for (const scan of this.scans.values()) scan.active?.abort(); this.scans.clear() }
}
