import { randomUUID } from 'node:crypto'
import type { SelectedSandbox, RemoteFingerprint } from './types.js'
import { remoteFingerprint } from './remote-files.js'
import { WORKSPACE_DIR } from './types.js'

export const MAX_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024

export interface FileTransferResult {
  status: 'uploaded' | 'failed' | 'cancelled'
  confirmedBytes: number
  stage: 'chunks' | 'assemble' | 'verify' | 'recheck' | 'replace'
  cleanupFailedPaths: string[]
  failure: string
}

export type ReportTransfer = (stage: FileTransferResult['stage'] | 'cleanup', confirmedBytes: number) => void

export async function uploadFileAtomically(
  sandbox: SelectedSandbox, path: string, bytes: Uint8Array, expectedHash: string,
  expectedRemote: RemoteFingerprint | undefined, signal: AbortSignal, checkWorkspace: () => void,
  report: ReportTransfer,
): Promise<FileTransferResult> {
  const directory = path.slice(0, path.lastIndexOf('/')) || WORKSPACE_DIR
  const temporaryBase = directory + '/.dsh-upload-' + randomUUID()
  const assemblyPath = temporaryBase + '.assembled'
  const temporaryPaths: string[] = []
  const cleanupFailedPaths: string[] = []
  const chunkPaths: string[] = []
  let confirmedBytes = 0
  let stage: FileTransferResult['stage'] = 'chunks'
  let status: FileTransferResult['status'] = 'failed'
  let failure = 'The file was not replaced. Rescan the workspace before retrying.'

  try {
    report(stage, confirmedBytes)
    for (let offset = 0, index = 0; offset < bytes.byteLength; index += 1) {
      signal.throwIfAborted()
      checkWorkspace()
      const chunk = bytes.slice(offset, Math.min(offset + MAX_UPLOAD_CHUNK_BYTES, bytes.byteLength))
      const chunkPath = temporaryBase + '.part-' + index
      chunkPaths.push(chunkPath)
      temporaryPaths.push(chunkPath)
      await sandbox.files.write(chunkPath, new Uint8Array(chunk).buffer, { signal })
      offset += chunk.byteLength
      confirmedBytes = offset
      report(stage, confirmedBytes)
    }

    signal.throwIfAborted()
    checkWorkspace()
    stage = 'assemble'
    report(stage, confirmedBytes)
    temporaryPaths.push(assemblyPath)
    const assemble = chunkPaths.length === 0
      ? ': > ' + shellQuote(assemblyPath)
      : 'cat -- ' + chunkPaths.map(shellQuote).join(' ') + ' > ' + shellQuote(assemblyPath)
    await sandbox.commands.run(assemble, { signal, timeoutMs: 115_000 })

    stage = 'verify'
    report(stage, confirmedBytes)
    const assembled = await remoteFingerprint(sandbox, assemblyPath, signal)
    if (!assembled || assembled.kind !== 'file' || assembled.size !== bytes.byteLength || assembled.hash !== expectedHash) {
      throw new Error('assembled file did not match the scanned source')
    }

    stage = 'recheck'
    report(stage, confirmedBytes)
    signal.throwIfAborted()
    checkWorkspace()
    const currentRemote = await remoteFingerprint(sandbox, path, signal)
    signal.throwIfAborted()
    checkWorkspace()
    if (!sameFingerprint(expectedRemote, currentRemote)) {
      throw new Error('remote target changed during upload')
    }

    stage = 'replace'
    report(stage, confirmedBytes)
    signal.throwIfAborted()
    await sandbox.commands.run('mv -fT -- ' + shellQuote(assemblyPath) + ' ' + shellQuote(path), { signal, timeoutMs: 115_000 })
    status = 'uploaded'
    failure = ''
  } catch (error) {
    const originalTarget = await remoteFingerprint(sandbox, path, new AbortController().signal).catch(() => undefined)
    const targetWasPreserved = sameFingerprint(expectedRemote, originalTarget)
    const assemblyExists = await sandbox.files.exists(assemblyPath, { signal: new AbortController().signal }).catch(() => true)
    if (stage === 'replace' && !assemblyExists && originalTarget?.kind === 'file' && originalTarget.hash === expectedHash) {
      status = 'uploaded'
      failure = ''
      temporaryPaths.splice(temporaryPaths.indexOf(assemblyPath), 1)
    } else {
      status = signal.aborted ? 'cancelled' : 'failed'
      failure = targetWasPreserved
        ? 'The original target was preserved. Rescan the workspace before retrying.'
        : 'The remote target changed during transfer. Rescan before retrying.'
      if (!targetWasPreserved && stage === 'replace') failure = 'The replacement result could not be confirmed. Inspect the target and rescan before retrying.'
    }
    if (error instanceof Error && !signal.aborted && status === 'failed' && targetWasPreserved) failure += ' Transfer failed during ' + stage + '.'
  } finally {
    report('cleanup', confirmedBytes)
    for (const temporaryPath of temporaryPaths) {
      const cleanupSignal = new AbortController().signal
      try {
        if (await sandbox.files.exists(temporaryPath, { signal: cleanupSignal, requestTimeoutMs: 5_000 })) {
          await sandbox.files.remove(temporaryPath, { signal: cleanupSignal, requestTimeoutMs: 5_000 })
        }
      } catch {
        cleanupFailedPaths.push(temporaryPath)
      }
    }
  }

  return { status, confirmedBytes, stage, cleanupFailedPaths, failure }
}

function sameFingerprint(expected: RemoteFingerprint | undefined, current: RemoteFingerprint | undefined): boolean {
  if (expected === undefined || current === undefined) return expected === current
  return expected.kind === current.kind && expected.size === current.size && expected.hash === current.hash
}

function shellQuote(path: string): string {
  return "'" + path.replaceAll("'", "'\\''") + "'"
}
