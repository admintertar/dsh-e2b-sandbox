import type { FsTarget } from '@deepseek-ai/dsh-fs'
import type { SandboxRuntime } from '../../runtime.js'
import type { UploadLocks } from '../locks.js'

export const WORKSPACE_DIR = '/home/user/workspace'
export const MAX_WORKSPACE_FILE_BYTES = 64 * 1024 * 1024
export const MAX_WORKSPACE_FILES = 10_000
export const MAX_WORKSPACE_BYTES = 256 * 1024 * 1024

export interface LocalFile {
  path: string
  target: FsTarget
  hash: string
  version: string
  size: number
}

export interface WorkspaceSize {
  totalBytes: number
}

export interface RemoteFingerprint {
  kind: 'file' | 'other'
  size: number
  hash?: string
}
export interface PendingScan {
  sessionId: string
  sandbox: WeakRef<Awaited<ReturnType<SandboxRuntime['selected']>>>
  rootKey: string
  files: Map<string, LocalFile>
  existing: Map<string, RemoteFingerprint>
  unchangedPaths: string[]
  conflictingPaths: string[]
  blockedPaths: string[]
  expiresAt: number
}

export interface WorkspaceUploadState {
  pendingScans: Map<string, PendingScan>
  uploadLocks: UploadLocks
}

export function createWorkspaceUploadState(): WorkspaceUploadState {
  return { pendingScans: new Map(), uploadLocks: new Map() }
}

export type SelectedSandbox = Awaited<ReturnType<SandboxRuntime['selected']>>
