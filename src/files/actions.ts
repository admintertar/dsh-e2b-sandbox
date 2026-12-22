import { randomUUID } from 'node:crypto'
import { FileType, type Sandbox } from 'e2b'
import { EXCLUDED_NAMES } from '../tools/workspace-upload/file-scan.js'
import { MAX_WORKSPACE_FILE_BYTES } from '../tools/workspace-upload/types.js'
import { hashBytes } from '../tools/workspace-upload/manifest.js'
import { ensureWorkspaceDirectory } from '../tools/workspace-upload/remote-files.js'
import { getSandboxEntry, inspectSandboxPath } from './browse.js'
import { localDestination, readArtifact } from './download.js'
import { sandboxChildPath, sandboxWorkspacePath } from './paths.js'
import type { FileAccess } from './transfer.js'
import type { FileChange } from './types.js'

async function requireCurrent(access: FileAccess) {
  if (!await access.current()) throw new Error('sandbox selection changed; refresh the workspace')
  access.signal.throwIfAborted()
}

async function vacant(access: FileAccess, directory: string, name: string) {
  const path = sandboxChildPath(directory, name)
  const { sandbox, signal } = access
  if ((await inspectSandboxPath(sandbox, directory, signal)).type !== FileType.DIR) throw new Error('unsafe directory')
  // Directory listings also include dangling links that an existence check may miss.
  const siblings = await sandbox.files.list(sandboxWorkspacePath(directory), { signal })
  if (siblings.some(item => item.name === name)) throw new Error('destination already exists')
  return path
}

/** Single-file transport boundary for the workspace upload implementation (#9). */
async function writeSelectedFile(sandbox: Sandbox, path: string, bytes: Uint8Array, signal: AbortSignal) {
  await sandbox.files.write(path, new Uint8Array(bytes).buffer, { signal })
}

async function uploadOne(access: FileAccess, directory: string, relative: string) {
  const { ctx, agent, sandbox, signal } = access
  const parts = relative.split('/')
  if (parts.some(part => EXCLUDED_NAMES.test(part))) throw new Error('protected workspace file')
  const name = parts.at(-1)!
  const source = await localDestination(ctx, agent, relative, signal)
  if (!source.info) throw new Error('workspace file does not exist')
  const bytes = await ctx.fs.readBytes(source.target, signal, MAX_WORKSPACE_FILE_BYTES)
  if (bytes.length > MAX_WORKSPACE_FILE_BYTES) throw new Error('workspace upload limit exceeded')
  async function checkSource() {
    const fresh = await localDestination(ctx, agent, relative, signal)
    if (fresh.cwd !== source.cwd || fresh.rootKey !== source.rootKey || fresh.target.targetKey !== source.target.targetKey
      || fresh.info?.version !== source.info?.version) throw new Error('workspace file changed; select it again')
    await requireCurrent(access)
  }
  await checkSource()
  if (!directory) await ensureWorkspaceDirectory(sandbox, signal)
  const target = await vacant(access, directory, name)
  const temporary = await vacant(access, directory, '.dsh-upload-' + randomUUID())
  const stage = sandboxWorkspacePath(temporary)
  await checkSource()
  try {
    await writeSelectedFile(sandbox, stage, bytes, signal)
    const uploaded = await readArtifact(sandbox, temporary, signal, MAX_WORKSPACE_FILE_BYTES, false)
    if (hashBytes(uploaded.bytes) !== hashBytes(bytes)) throw new Error('upload content changed')
    await vacant(access, directory, name)
    await checkSource()
    await sandbox.files.rename(stage, sandboxWorkspacePath(target), { signal })
  } catch (error) {
    const cleanup = AbortSignal.timeout(5000)
    try {
      await inspectSandboxPath(sandbox, directory, cleanup)
      if (await sandbox.files.exists(stage, { signal: cleanup })) await sandbox.files.remove(stage, { signal: cleanup })
    } catch {
      throw new Error('Upload interrupted. Check temporary file ' + temporary + ' and destination ' + target)
    }
    throw error
  }
  return target
}

/** Called under the same sandbox lock as e2b_write_file and e2b_upload_workspace. */
export async function changeFile(access: FileAccess, change: FileChange): Promise<string> {
  const { sandbox, signal } = access
  const { path, action, value } = change
  await requireCurrent(access)
  if (action === 'upload') return uploadOne(access, path, value)
  if (action === 'mkdir') {
    const target = sandboxChildPath(path, value)
    if (!path) await ensureWorkspaceDirectory(sandbox, signal)
    await vacant(access, path, value)
    await requireCurrent(access)
    if (!await sandbox.files.makeDir(sandboxWorkspacePath(target), { signal })) throw new Error('destination already exists')
    return target
  }
  const source = await getSandboxEntry(sandbox, path, signal)
  if (source.type !== FileType.FILE && source.type !== FileType.DIR) throw new Error('unsafe file type')
  const fullPath = sandboxWorkspacePath(path)
  if (action === 'delete') {
    if (value !== fullPath) throw new Error('deletion confirmation must match the full path')
    await requireCurrent(access)
    await sandbox.files.remove(fullPath, { signal })
    return path
  }
  if (action !== 'rename') throw new Error('invalid file action')
  const directory = path.split('/').slice(0, -1).join('/')
  const target = await vacant(access, directory, value)
  await requireCurrent(access)
  await sandbox.files.rename(fullPath, sandboxWorkspacePath(target), { signal })
  return target
}
