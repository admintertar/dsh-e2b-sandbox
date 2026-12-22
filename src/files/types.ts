export type SandboxFileKind = 'file' | 'directory' | 'symlink' | 'other'

export interface SandboxFileEntry {
  readonly name: string
  readonly path: string
  readonly kind: SandboxFileKind
  readonly size: number
  readonly modifiedAt?: string
  readonly mode: number
  readonly permissions: string
}

export interface FileBrowseResult {
  readonly status: 'ok' | 'error' | 'stale'
  readonly path: string
  readonly entries: readonly SandboxFileEntry[]
  readonly error?: string
}

export interface FileDownloadResult {
  readonly status: 'downloaded' | 'conflict' | 'failed' | 'cancelled' | 'stale'
  readonly sourcePath: string
  readonly targetPath?: string
  readonly bytes?: number
  readonly files?: number
  readonly overwriteVersion?: string
  readonly message?: string
}

export interface ArchiveEntry {
  readonly path: string
  readonly kind: 'file' | 'directory'
  readonly bytes?: Uint8Array
  readonly mode: number
  readonly modifiedAt?: Date
  readonly owner: string
  readonly group: string
}

export type FilePreview =
  | { kind: 'text' | 'image'; content: string }
  | { kind: 'error'; message: string }

export type FileAction = 'mkdir' | 'rename' | 'delete' | 'upload'
export type FileChange = { action: FileAction; path: string; value: string }
export type ChangeResult = { status: 'ok' | 'error'; message: string }
export type FileNotice = 'refresh' | 'disconnected'

export interface ComparisonItem {
  path: string
  status: 'new' | 'same' | 'conflict' | 'blocked'
  message?: string
  difference?: string
}

export interface Comparison {
  workspace: string
  scanId: string
  items: ComparisonItem[]
  error?: string
}
