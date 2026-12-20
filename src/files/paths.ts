import { posix } from 'node:path'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'

export const WORKSPACE_DIR = '/home/user/workspace'

/** Accept only workspace-relative POSIX paths from the panel. */
export function sandboxWorkspacePath(relativePath: string): string {
  if (relativePath.includes('\0') || relativePath.includes('\\') || posix.isAbsolute(relativePath)) {
    throw new ToolArgsError(['path must be relative to the sandbox workspace'])
  }
  const parts = relativePath.split('/')
  if (parts.some(part => part === '.' || part === '..' || part === '')) {
    if (relativePath !== '') throw new ToolArgsError(['path must not contain empty or traversal segments'])
  }
  return relativePath ? `${WORKSPACE_DIR}/${parts.join('/')}` : WORKSPACE_DIR
}

/** Reject absolute, empty, traversal and separator-confused destination names. */
export function workspaceDestination(relativePath: string): string {
  if (!relativePath || relativePath.includes('\0') || relativePath.includes('\\') || posix.isAbsolute(relativePath) || /^[a-z]:/iu.test(relativePath)) {
    throw new ToolArgsError(['download target must be a relative workspace path'])
  }
  const parts = relativePath.split('/')
  if (parts.some(part => !part || part === '.' || part === '..')) {
    throw new ToolArgsError(['download target must not contain empty or traversal segments'])
  }
  return relativePath
}

export function sandboxChildPath(parent: string, name: string): string {
  if (!name || name.includes('/')) throw new Error('unsafe sandbox directory entry name')
  const child = parent ? parent + '/' + name : name
  sandboxWorkspacePath(child)
  return child
}
