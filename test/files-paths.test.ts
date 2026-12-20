import { describe, expect, it } from 'vitest'
import { sandboxWorkspacePath, workspaceDestination } from '../src/files/paths.js'

describe('sandbox workspace paths', () => {
  it('maps only relative paths beneath the workspace root', () => {
    expect(sandboxWorkspacePath('')).toBe('/home/user/workspace')
    expect(sandboxWorkspacePath('reports/chart.png')).toBe('/home/user/workspace/reports/chart.png')
  })

  it.each(['../outside', 'reports/../secret', '/etc/passwd', 'reports\secret', 'a//b', './file'])('rejects unsafe sandbox path %s', path => {
    expect(() => sandboxWorkspacePath(path)).toThrow()
  })

  it.each(['', '../outside', '/tmp/file', 'a//b', 'folder\file'])('rejects unsafe local destination %s', path => {
    expect(() => workspaceDestination(path)).toThrow()
  })
})
