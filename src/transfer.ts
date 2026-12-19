/** Verified, per-file workspace transfers shared by sandbox upload entry points. */
import { createHash, randomUUID } from 'node:crypto'
import { posix } from 'node:path'
import { FileType, type Sandbox } from 'e2b'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'

export const MAX_WORKSPACE_FILE_BYTES = 64 * 1024 * 1024
// Alibaba Cloud's 32 MiB cap applies to the entire multipart request.
const CHUNK_BYTES = 8 * 1024 * 1024

export interface RemoteFingerprint {
  kind: 'file' | 'other'
  size: number
  hash?: string
}

export function hashBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function remoteFingerprint(sandbox: Sandbox, path: string, signal: AbortSignal): Promise<RemoteFingerprint | undefined> {
  if (!(await sandbox.files.exists(path, { signal }))) return undefined
  const entry = await sandbox.files.getInfo(path, { signal })
  if (entry.type !== FileType.FILE || entry.symlinkTarget !== undefined) return { kind: 'other', size: entry.size }
  if (entry.size > MAX_WORKSPACE_FILE_BYTES) return { kind: 'other', size: entry.size }
  const stream = await sandbox.files.read(path, { format: 'stream', signal, streamIdleTimeoutMs: 15_000 })
  const reader = stream.getReader()
  const hash = createHash('sha256')
  let size = 0
  let complete = false
  try {
    while (true) {
      signal.throwIfAborted()
      const part = await reader.read()
      if (part.done) { complete = true; break }
      size += part.value.byteLength
      if (size > MAX_WORKSPACE_FILE_BYTES) {
        const after = await sandbox.files.getInfo(path, { signal })
        return { kind: 'other', size: after.size }
      }
      hash.update(part.value)
    }
  } finally {
    if (!complete) {
      try { await reader.cancel() } catch { /* Cancellation already closed the remote stream. */ }
    }
    reader.releaseLock()
  }
  const after = await sandbox.files.getInfo(path, { signal })
  if (after.type !== FileType.FILE || after.symlinkTarget !== undefined || after.size !== size || entry.size !== size) {
    throw new ToolArgsError([`remote file changed while scanning: ${path}; scan again`])
  }
  return { kind: 'file', size, hash: hash.digest('hex') }
}

export interface UploadProgress {
  phase: 'transfer' | 'merge' | 'verify' | 'commit'
  confirmed: number
  total: number
  chunk: number
}

interface TransferOptions {
  signal: AbortSignal
  provider: string
  hash: string
  expected?: RemoteFingerprint
  checkSource: () => void
  checkParents: () => Promise<void>
  progress: (state: UploadProgress) => void
}

function tooLarge(error: unknown): boolean {
  // envd 2.51 can encode HTTP status only in the error message.
  return error instanceof Error && (('statusCode' in error && error.statusCode === 413)
    || /^(?:413\b)|EntityTooLarge|Payload Too Large/iu.test(error.message))
}

/** Only clean generated paths. A canceled upload needs a fresh, bounded signal. */
async function cleanup(sandbox: Sandbox, paths: Set<string>): Promise<boolean> {
  const signal = AbortSignal.timeout(10_000)
  const results = await Promise.allSettled([...paths].map(async path => {
    if (await sandbox.files.exists(path, { signal })) await sandbox.files.remove(path, { signal })
  }))
  return results.every(result => result.status === 'fulfilled')
}

/** Stage beside the destination so the final move stays on one filesystem. */
export async function transferFile(sandbox: Sandbox, target: string, bytes: Uint8Array, options: TransferOptions) {
  const { signal, expected, checkSource, progress } = options
  const parent = posix.dirname(target)
  const name = '.dsh-upload-' + randomUUID()
  const staged = posix.join(parent, name)
  const temporary = new Set<string>()
  const state: UploadProgress = { phase: 'transfer', confirmed: 0, total: bytes.byteLength, chunk: 1 }
  function phase(value: UploadProgress['phase']) {
    state.phase = value
    progress({ ...state })
  }
  async function write(path: string, data: Uint8Array) {
    checkSource()
    signal.throwIfAborted()
    temporary.add(path)
    // Buffer slices can share backing storage with unrelated data.
    await sandbox.files.write(path, new Uint8Array(data).buffer, { signal })
    state.confirmed += data.byteLength
    progress({ ...state })
  }

  let reason = 'Transfer interrupted or service unavailable'
  try {
    phase('transfer')
    const limited = options.provider === 'aliyun' || /[.]sandbox[.]aliyuncs[.]com$/iu.test(sandbox.sandboxDomain)
    let split = limited && bytes.byteLength > CHUNK_BYTES
    if (!split) {
      try {
        await write(staged, bytes)
      } catch (error) {
        if (!tooLarge(error) || bytes.byteLength <= CHUNK_BYTES) throw error
        split = true
      }
    }
    if (split) {
      const parts: string[] = []
      for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_BYTES) {
        state.chunk = parts.length + 1
        const part = name + '.' + state.chunk
        parts.push(part)
        await write(posix.join(parent, part), bytes.subarray(offset, offset + CHUNK_BYTES))
      }
      checkSource()
      phase('merge')
      temporary.add(staged)
      // Only UUID-based basenames enter the shell. Pass the user path via SDK cwd.
      const merge = await sandbox.commands.run('cat ' + parts.join(' ') + ' > ' + name, { cwd: parent, signal })
      if (merge.exitCode !== 0) throw new Error('Merge failed')
    }
    phase('verify')
    const verified = await remoteFingerprint(sandbox, staged, signal)
    if (verified?.hash !== options.hash || verified.size !== bytes.byteLength) {
      reason = 'Staged file size or SHA-256 mismatch'
      throw new Error(reason)
    }
    await options.checkParents()
    const current = await remoteFingerprint(sandbox, target, signal)
    if (current?.kind !== expected?.kind || current?.size !== expected?.size || current?.hash !== expected?.hash
      || current?.kind === 'other') {
      reason = 'Destination changed during transfer'
      throw new Error(reason)
    }
    checkSource()
    signal.throwIfAborted()
    phase('commit')
    await sandbox.files.rename(staged, target, { signal })
    temporary.delete(staged)
    return { ok: true as const, cleaned: await cleanup(sandbox, temporary) }
  } catch (error) {
    const cleaned = await cleanup(sandbox, temporary)
    if (signal.aborted) reason = 'Upload canceled'
    else if (tooLarge(error)) reason = 'Service rejected the request size'
    else if (error instanceof ToolArgsError) reason = 'Workspace, selection or confirmation changed'
    else if (state.phase === 'commit') reason = 'Final move unconfirmed. Check the destination'
    return { ok: false as const, ...state, reason, cleaned }
  }
}
