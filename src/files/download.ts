import { isAbsolute, relative, resolve, sep } from 'node:path'
import { FileType, type EntryInfo, type Sandbox } from 'e2b'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createArchive } from './archive.js'
import { getSandboxEntry, inspectSandboxPath } from './browse.js'
import { sandboxChildPath, sandboxWorkspacePath, workspaceDestination } from './paths.js'
import type { ArchiveEntry, FileDownloadResult } from './types.js'

export const MAX_DOWNLOAD_BYTES = 256 * 1024 * 1024

async function readFile(sandbox: Sandbox, path: string, signal: AbortSignal, remaining: number): Promise<Uint8Array> {
  const stream = await sandbox.files.read(path, { format: 'stream', signal, streamIdleTimeoutMs: 15_000 })
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  let complete = false
  try {
    while (true) {
      signal.throwIfAborted()
      const result = await reader.read()
      if (result.done) { complete = true; break }
      size += result.value.byteLength
      if (size > remaining) throw new Error(`download exceeds the ${MAX_DOWNLOAD_BYTES} byte safety limit`)
      chunks.push(result.value)
    }
  } finally {
    if (!complete) {
      try { await reader.cancel() } catch { /* The stream may already be closed. */ }
    }
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return bytes
}

function makeArchiveEntry(path: string, info: EntryInfo, bytes?: Uint8Array): ArchiveEntry {
  return {
    path, kind: info.type === FileType.DIR ? 'directory' : 'file', bytes, mode: info.mode,
    modifiedAt: info.modifiedTime, owner: info.owner, group: info.group,
  }
}

async function collectDirectory(
  sandbox: Sandbox, relativePath: string, prefix: string, signal: AbortSignal, remaining: { bytes: number }, entries: ArchiveEntry[],
): Promise<void> {
  signal.throwIfAborted()
  const sourcePath = sandboxWorkspacePath(relativePath)
  const directory = await inspectSandboxPath(sandbox, relativePath, signal)
  if (directory.type !== FileType.DIR || directory.symlinkTarget !== undefined) throw new Error(`unsafe directory entry: ${relativePath}`)
  const archivePath = sandboxChildPath(prefix, relativePath.split('/').at(-1)!)
  entries.push(makeArchiveEntry(archivePath, directory))
  const children = await sandbox.files.list(sourcePath, { signal })
  for (const child of children) {
    signal.throwIfAborted()
    if (child.type === FileType.SYMLINK || child.symlinkTarget !== undefined) throw new Error('symbolic link blocked: ' + child.name)
    const childRelative = sandboxChildPath(relativePath, child.name)
    const childPath = sandboxWorkspacePath(childRelative)
    const info = await getSandboxEntry(sandbox, childRelative, signal)
    if (info.symlinkTarget !== undefined || info.type === FileType.SYMLINK) throw new Error(`symbolic link blocked: ${childRelative}`)
    if (info.type === FileType.DIR) {
      await collectDirectory(sandbox, childRelative, archivePath, signal, remaining, entries)
      continue
    }
    if (info.type !== FileType.FILE) throw new Error(`special file blocked: ${childRelative}`)
    if (info.size > remaining.bytes) throw new Error(`download exceeds the ${MAX_DOWNLOAD_BYTES} byte safety limit`)
    const bytes = await readFile(sandbox, childPath, signal, remaining.bytes)
    const after = await getSandboxEntry(sandbox, childRelative, signal)
    if (after.type !== FileType.FILE || after.size !== info.size || after.size !== bytes.byteLength || after.modifiedTime?.getTime() !== info.modifiedTime?.getTime()) {
      throw new Error(`sandbox file changed during download: ${childRelative}`)
    }
    remaining.bytes -= bytes.byteLength
    entries.push(makeArchiveEntry(`${archivePath}/${child.name}`, info, bytes))
  }
  const afterDirectory = await inspectSandboxPath(sandbox, relativePath, signal)
  if (afterDirectory.type !== FileType.DIR || afterDirectory.modifiedTime?.getTime() !== directory.modifiedTime?.getTime()) {
    throw new Error(`sandbox directory changed during download: ${relativePath}`)
  }
}

export async function localDestination(ctx: Context, agent: Agent, relativePath: string, signal: AbortSignal) {
  const cwd = await ctx.workingDirectory.ensure(agent, signal)
  if (ctx.workingDirectory.host(agent.session) || ctx.workingDirectory.get(agent.session) !== cwd) {
    throw new Error('select a local DSH workspace before downloading')
  }
  const root = await ctx.fs.resolve(cwd, { signal })
  const rootInfo = await ctx.fs.stat(root, signal)
  if (rootInfo?.type !== 'directory') throw new Error('the current session workspace is unavailable')

  const targetName = workspaceDestination(relativePath)
  const rootPath = ctx.fs.processPath(root)
  const targetPath = resolve(rootPath, targetName)
  const relativeTarget = relative(rootPath, targetPath)
  if (!relativeTarget || relativeTarget === '..' || relativeTarget.startsWith(`..${sep}`) || isAbsolute(relativeTarget)) {
    throw new Error('download target escapes the current DSH workspace')
  }

  let parentPath = rootPath
  for (const part of relativeTarget.split(sep).slice(0, -1)) {
    parentPath = resolve(parentPath, part)
    const link = await ctx.fs.lstat(parentPath, undefined, signal)
    if (link?.type === 'symlink') throw new Error('download target contains a symbolic link')
    if (link && link.type !== 'directory') throw new Error('download target parent directory does not exist')
  }
  const target = await ctx.fs.resolve(targetPath, { signal })
  if (!ctx.fs.contains(root, target) || root.targetKey === target.targetKey) throw new Error('download target escapes the current DSH workspace')
  const link = await ctx.fs.lstat(targetPath, undefined, signal)
  if (link?.type === 'symlink' || link?.type === 'other') throw new Error('download target is not a regular file')
  const info = await ctx.fs.stat(target, signal)
  if (info && info.type !== 'file') throw new Error('download target is not a regular file')
  return { target, targetPath: targetName, info, cwd, rootKey: root.targetKey }
}

export async function downloadSandboxEntry(
  ctx: Context,
  agent: Agent,
  sandbox: Sandbox,
  sourcePath: string,
  destinationPath: string,
  overwriteVersion: string | undefined,
  signal: AbortSignal,
  isCurrent: () => Promise<boolean>,
): Promise<FileDownloadResult> {
  const originalWorkspace = await ctx.workingDirectory.ensure(agent, signal)
  const source = await getSandboxEntry(sandbox, sourcePath, signal)
  if (source.symlinkTarget !== undefined || source.type === FileType.SYMLINK) throw new Error('symbolic links cannot be downloaded')
  if (source.type !== FileType.FILE && source.type !== FileType.DIR) throw new Error('special files cannot be downloaded')

  const base = sourcePath.split('/').filter(Boolean).at(-1) ?? 'workspace'
  if (source.type === FileType.DIR && destinationPath === base) destinationPath = `${base}.tar.gz`
  const destination = await localDestination(ctx, agent, destinationPath, signal)
  if (destination.cwd !== originalWorkspace) throw new Error('workspace changed before download')
  if (destination.info && overwriteVersion === undefined) {
    return { status: 'conflict', sourcePath, targetPath: destination.targetPath, overwriteVersion: String(destination.info.version), message: 'destination exists; confirm replacing this exact version' }
  }
  if (destination.info && String(destination.info.version) !== overwriteVersion) {
    throw new Error('download destination changed; compare again before replacing')
  }
  if (!destination.info && overwriteVersion !== undefined) throw new Error('download destination changed; compare again before replacing')

  const { bytes, files } = await readArtifact(sandbox, sourcePath, signal)

  signal.throwIfAborted()
  if (!await isCurrent()) return { status: 'stale', sourcePath, message: 'sandbox selection changed; compare and retry' }
  const freshDestination = await localDestination(ctx, agent, destinationPath, signal)
  if (freshDestination.cwd !== destination.cwd || freshDestination.rootKey !== destination.rootKey
    || freshDestination.target.targetKey !== destination.target.targetKey) throw new Error('download destination changed; compare again')
  if (freshDestination.info?.type === 'file' && overwriteVersion === undefined) {
    return { status: 'conflict', sourcePath, targetPath: freshDestination.targetPath, overwriteVersion: String(freshDestination.info.version), message: 'destination exists; confirm replacing this exact version' }
  }
  if (freshDestination.info && String(freshDestination.info.version) !== overwriteVersion) {
    throw new Error('download destination changed; compare again before replacing')
  }
  if (!freshDestination.info && overwriteVersion !== undefined) throw new Error('download destination changed; compare again before replacing')
  const expected = freshDestination.info
    ? { kind: 'replaceIfVersion' as const, version: freshDestination.info.version }
    : { kind: 'createIfAbsent' as const }
  if (!await isCurrent()) return { status: 'stale', sourcePath, message: 'sandbox selection changed; compare and retry' }
  signal.throwIfAborted()
  if (ctx.workingDirectory.host(agent.session) || ctx.workingDirectory.get(agent.session) !== destination.cwd) {
    throw new Error('workspace changed before download')
  }
  await ctx.fs.writeBytes(freshDestination.target, bytes, expected, signal)
  return { status: 'downloaded', sourcePath, targetPath: freshDestination.targetPath, bytes: bytes.byteLength, files }
}

export async function readArtifact(sandbox: Sandbox, path: string, signal: AbortSignal, limit = MAX_DOWNLOAD_BYTES, allowArchive = true) {
  const info = await getSandboxEntry(sandbox, path, signal)
  if (info.type === FileType.DIR && allowArchive) {
    const entries: ArchiveEntry[] = []
    await collectDirectory(sandbox, path, '', signal, { bytes: limit }, entries)
    return { bytes: createArchive(entries), files: entries.filter(entry => entry.kind === 'file').length, info }
  }
  if (info.type !== FileType.FILE) throw new Error('unsafe file type')
  if (info.size > limit) throw new Error('file exceeds the ' + limit + ' byte safety limit')
  const bytes = await readFile(sandbox, sandboxWorkspacePath(path), signal, limit)
  const after = await getSandboxEntry(sandbox, path, signal)
  if (after.type !== FileType.FILE || after.size !== bytes.byteLength || info.size !== after.size
    || after.modifiedTime?.getTime() !== info.modifiedTime?.getTime()) {
    throw new Error('sandbox file changed during download: ' + path)
  }
  return { bytes, files: 1, info }
}
