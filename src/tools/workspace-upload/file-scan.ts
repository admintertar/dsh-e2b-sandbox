import { isAbsolute, relative, resolve, sep } from 'node:path'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import type { FsTarget } from '@deepseek-ai/dsh-fs'
import { MAX_WORKSPACE_BYTES, MAX_WORKSPACE_FILE_BYTES, MAX_WORKSPACE_FILES, type LocalFile, type WorkspaceSize } from './types.js'
import { hashBytes } from './manifest.js'

/** Exclude common credential files before resolving or reading any file contents. */
export const EXCLUDED_NAMES = /^(?:[.]git|node_modules|[.]ssh|[.]aws|[.]npmrc|[.]netrc|[.]env(?:[.].*)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?|.*[.](?:key|pem|p12|pfx|ppk))$/iu

export async function collectFiles(ctx: Context, root: FsTarget, directory: FsTarget, files: LocalFile[], sizeBudget: WorkspaceSize, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  const entries = await ctx.fs.listDir(directory, signal)
  for (const entry of entries) {
    signal.throwIfAborted()
    if (entry.type === 'other' || EXCLUDED_NAMES.test(entry.name)) continue
    if (!entry.name || entry.name === '.' || entry.name === '..' || /[\\/\0]/u.test(entry.name)) continue
    const lexicalPath = resolve(directory.displayPath, entry.name)
    const linkInfo = await ctx.fs.lstat(lexicalPath, undefined, signal)
    if (linkInfo === undefined || linkInfo.type === 'symlink' || linkInfo.type === 'other') continue
    const target = await ctx.fs.resolve(lexicalPath, { signal })
    if (!ctx.fs.contains(root, target) || target.targetKey === directory.targetKey) continue
    if (entry.type === 'directory' || linkInfo.type === 'directory') {
      await collectFiles(ctx, root, target, files, sizeBudget, signal)
      continue
    }
    const info = await ctx.fs.stat(target, signal)
    if (info?.type !== 'file') continue
    const filePath = relative(root.displayPath, lexicalPath).split(sep).join('/')
    if (filePath.startsWith('../') || filePath === '..' || isAbsolute(filePath)) continue
    if (files.length >= MAX_WORKSPACE_FILES) throw new ToolArgsError([`workspace contains more than ${MAX_WORKSPACE_FILES} files`])
    const size = info.size ?? 0
    if (size > MAX_WORKSPACE_FILE_BYTES) throw new ToolArgsError([`file exceeds the workspace upload file limit: ${filePath}`])
    if (sizeBudget.totalBytes + size > MAX_WORKSPACE_BYTES) {
      throw new ToolArgsError([`workspace exceeds the ${MAX_WORKSPACE_BYTES} byte upload limit`])
    }
    const limit = Math.min(MAX_WORKSPACE_FILE_BYTES, MAX_WORKSPACE_BYTES - sizeBudget.totalBytes)
    const bytes = await ctx.fs.readBytes(target, signal, limit)
    if (bytes.byteLength > limit) throw new ToolArgsError(['workspace upload limit exceeded'])
    sizeBudget.totalBytes += bytes.byteLength
    const after = await ctx.fs.stat(target, signal)
    if (after?.type !== 'file' || String(after.version) !== String(info.version) || (after.size !== undefined && after.size !== bytes.byteLength)) {
      throw new ToolArgsError([`workspace file changed while scanning: ${filePath}; scan again`])
    }
    files.push({ path: filePath, target, hash: hashBytes(bytes), version: String(after.version), size: bytes.byteLength })
  }
}
