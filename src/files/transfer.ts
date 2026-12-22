import { randomUUID } from 'node:crypto'
import { FileType, type Sandbox } from 'e2b'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import { hashBytes } from '../tools/workspace-upload/manifest.js'
import { EXCLUDED_NAMES } from '../tools/workspace-upload/file-scan.js'
import { MAX_WORKSPACE_FILES } from '../tools/workspace-upload/types.js'
import { getSandboxEntry, listSandboxDirectory } from './browse.js'
import { downloadSandboxEntry, localDestination, MAX_DOWNLOAD_BYTES, readArtifact } from './download.js'
import { fileError } from './errors.js'
import { plainText } from './preview.js'
import type { Comparison, ComparisonItem, FileDownloadResult } from './types.js'

export interface FileAccess {
  ctx: Context
  agent: Agent
  sandbox: Sandbox
  selectionId: string
  signal: AbortSignal
  current: () => Promise<boolean>
}

type Destination = Awaited<ReturnType<typeof localDestination>>
interface Decision {
  destination: Destination
  sourceHash: string
  modified?: number
  localHash?: string
  archive: boolean
}
interface Scan {
  owner: WeakRef<Agent>
  sandbox: WeakRef<Sandbox>
  selectionId: string
  expires: number
  decisions: Map<string, Decision>
}

const changed = 'Source or destination changed. Compare again.'

function difference(local: Uint8Array, remote: Uint8Array): string {
  if (local.length <= 8192 && remote.length <= 8192) {
    const before = plainText(local)
    const after = plainText(remote)
    if (before !== undefined && after !== undefined) return '− ' + before.split('\n').join('\n− ') + '\n+ ' + after.split('\n').join('\n+ ')
  }
  return local.length + ' B → ' + remote.length + ' B · SHA-256 ' + hashBytes(local) + ' → ' + hashBytes(remote)
}

async function localBytes(access: FileAccess, dest: Destination) {
  if (!dest.info) return undefined
  const { ctx, signal } = access
  const bytes = await ctx.fs.readBytes(dest.target, signal, MAX_DOWNLOAD_BYTES)
  if ((await ctx.fs.stat(dest.target, signal))?.version !== dest.info.version) throw new Error(changed)
  return bytes
}

/** One decision per exact source path. The client never supplies a filesystem version. */
export class FileTransfers {
  private readonly scans = new Map<string, Scan>()

  private remember(access: FileAccess, decisions: Map<string, Decision>) {
    for (const [id, scan] of this.scans) {
      if (scan.expires <= Date.now() || !scan.owner.deref()) this.scans.delete(id)
    }
    if (this.scans.size >= 32) this.scans.delete(this.scans.keys().next().value!)
    const id = randomUUID()
    this.scans.set(id, {
      owner: new WeakRef(access.agent), sandbox: new WeakRef(access.sandbox), selectionId: access.selectionId,
      decisions, expires: Date.now() + 300_000,
    })
    return id
  }

  async compare(access: FileAccess, paths: string[]): Promise<Comparison> {
    const { ctx, agent, sandbox, signal } = access
    const workspace = await ctx.workingDirectory.ensure(agent, signal)
    const checkWorkspace = () => {
      signal.throwIfAborted()
      if (ctx.workingDirectory.host(agent.session) || ctx.workingDirectory.get(agent.session) !== workspace) throw new Error(changed)
    }
    checkWorkspace()
    const root = await ctx.fs.resolve(workspace, { signal })
    const items: ComparisonItem[] = []
    const decisions = new Map<string, Decision>()
    const queue = new Set(paths)
    let remaining = MAX_DOWNLOAD_BYTES
    let diffBudget = 131072
    for (const path of queue) {
      checkWorkspace()
      if (queue.size > MAX_WORKSPACE_FILES) throw new Error('workspace selection exceeds file limit')
      try {
        if (path.split('/').some(part => EXCLUDED_NAMES.test(part))) throw new Error('Protected workspace path')
        const entry = await getSandboxEntry(sandbox, path, signal)
        if (entry.type === FileType.DIR) {
          const children = await listSandboxDirectory(sandbox, path, signal)
          if (!children.length) items.push({ path, status: 'blocked', message: 'Empty directory. Download as TAR.' })
          for (const child of children) queue.add(child.path)
          continue
        }
        const destination = await localDestination(ctx, agent, path, signal)
        if (destination.cwd !== workspace || destination.rootKey !== root.targetKey) throw new Error(changed)
        const { bytes, info } = await readArtifact(sandbox, path, signal, remaining, false)
        remaining -= bytes.byteLength
        const local = await localBytes(access, destination)
        const localHash = local && hashBytes(local)
        const sourceHash = hashBytes(bytes)
        const status = !local ? 'new' : sourceHash === localHash ? 'same' : 'conflict'
        const item: ComparisonItem = { path, status }
        if (status === 'conflict' && local && diffBudget > 0) {
          item.difference = difference(local, bytes)
          diffBudget -= item.difference.length
        }
        items.push(item)
        if (status !== 'same') decisions.set(path, { destination, localHash, sourceHash, modified: info.modifiedTime?.getTime(), archive: false })
      } catch (error) {
        checkWorkspace()
        items.push({ path, status: 'blocked', message: fileError(error) })
      }
    }
    if (!await access.current() || (await ctx.fs.resolve(workspace, { signal })).targetKey !== root.targetKey) throw new Error(changed)
    checkWorkspace()
    return { workspace, scanId: this.remember(access, decisions), items }
  }

  async download(access: FileAccess, path: string, target: string, scanId?: string): Promise<FileDownloadResult> {
    const { ctx, agent, sandbox, signal, current } = access
    if (!scanId) {
      if (target.split('/').some(part => EXCLUDED_NAMES.test(part))) throw new Error('Protected workspace path')
      const workspace = await ctx.workingDirectory.ensure(agent, signal)
      const result = await downloadSandboxEntry(ctx, agent, sandbox, path, target, undefined, signal, current)
      if (result.status !== 'conflict') return result
      const destination = await localDestination(ctx, agent, result.targetPath!, signal)
      if (destination.cwd !== workspace || !destination.info || destination.info.version !== result.overwriteVersion) throw new Error(changed)
      const { bytes, info } = await readArtifact(sandbox, path, signal)
      const local = await localBytes(access, destination)
      if (!await current()) throw new Error(changed)
      const token = this.remember(access, new Map([[path, {
        destination, localHash: local && hashBytes(local), sourceHash: hashBytes(bytes),
        modified: info.modifiedTime?.getTime(), archive: info.type === FileType.DIR,
      }]]))
      return { ...result, overwriteVersion: token }
    }
    const scan = this.scans.get(scanId)
    const decision = scan?.decisions.get(path)
    if (!scan || !decision || scan.owner.deref() !== agent || scan.sandbox.deref() !== sandbox
      || scan.selectionId !== access.selectionId || scan.expires <= Date.now() || decision.destination.targetPath !== target) {
      throw new Error('Invalid or expired confirmation. Compare again.')
    }
    scan.decisions.delete(path)
    if (!scan.decisions.size) this.scans.delete(scanId)
    try {
      const before = decision.destination
      const dest = await localDestination(ctx, agent, target, signal)
      if (dest.rootKey !== before.rootKey || dest.cwd !== before.cwd || dest.target.targetKey !== before.target.targetKey
        || dest.info?.version !== before.info?.version) throw new Error(changed)
      const local = await localBytes(access, dest)
      if ((local && hashBytes(local)) !== decision.localHash) throw new Error(changed)
      const { bytes, files, info } = await readArtifact(sandbox, path, signal, MAX_DOWNLOAD_BYTES, decision.archive)
      if (info.modifiedTime?.getTime() !== decision.modified || hashBytes(bytes) !== decision.sourceHash) throw new Error(changed)
      const fresh = await localDestination(ctx, agent, target, signal)
      if (fresh.rootKey !== dest.rootKey || fresh.cwd !== dest.cwd || fresh.target.targetKey !== dest.target.targetKey
        || fresh.info?.version !== dest.info?.version || !await current()) throw new Error(changed)
      signal.throwIfAborted()
      if (ctx.workingDirectory.host(agent.session) || ctx.workingDirectory.get(agent.session) !== dest.cwd) throw new Error(changed)
      await ctx.fs.writeBytes(fresh.target, bytes, fresh.info
        ? { kind: 'replaceIfVersion', version: fresh.info.version }
        : { kind: 'createIfAbsent' }, signal)
      return { status: 'downloaded', sourcePath: path, targetPath: target, bytes: bytes.byteLength, files }
    } catch (error) {
      this.scans.delete(scanId)
      throw error
    }
  }
}
