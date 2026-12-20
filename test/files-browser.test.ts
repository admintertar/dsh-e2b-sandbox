import { describe, expect, it, vi } from 'vitest'
import { FileType, type EntryInfo, type Sandbox } from 'e2b'
import { listSandboxDirectory } from '../src/files/browse.js'

function mockSandbox(entries: unknown[] = []) {
  const files = {
    getInfo: vi.fn(async (path: string): Promise<EntryInfo> => ({
      name: path.split('/').at(-1) ?? 'workspace', path, type: FileType.DIR, size: 0, mode: 0o755,
      permissions: 'rwxr-xr-x', owner: 'user', group: 'user',
    })),
    list: vi.fn(async () => entries),
  }
  return { sandbox: { sandboxId: 'sb-test', files } as unknown as Sandbox, files }
}

describe('sandbox file browsing', () => {
  it('returns sorted direct entries with type, byte size and modification time', async () => {
    const modifiedTime = new Date('2026-12-20T00:00:00Z')
    const { sandbox } = mockSandbox([
      { name: 'z.bin', path: '/home/user/workspace/z.bin', type: FileType.FILE, size: 4, mode: 0o640, permissions: 'rw-r-----', owner: 'user', group: 'user', modifiedTime },
      { name: 'a', path: '/home/user/workspace/a', type: FileType.DIR, size: 0, mode: 0o755, permissions: 'rwxr-xr-x', owner: 'user', group: 'user' },
      { name: 'link', path: '/home/user/workspace/link', type: FileType.SYMLINK, size: 0, mode: 0o777, permissions: 'rwxrwxrwx', owner: 'user', group: 'user', symlinkTarget: '/etc/passwd' },
    ])

    await expect(listSandboxDirectory(sandbox, '', new AbortController().signal)).resolves.toEqual([
      expect.objectContaining({ name: 'a', path: 'a', kind: 'directory' }),
      expect.objectContaining({ name: 'link', path: 'link', kind: 'symlink' }),
      expect.objectContaining({ name: 'z.bin', path: 'z.bin', kind: 'file', size: 4, modifiedAt: modifiedTime.toISOString() }),
    ])
  })

  it('keeps a successful empty directory distinct from a failed listing', async () => {
    const empty = mockSandbox()
    await expect(listSandboxDirectory(empty.sandbox, 'empty', new AbortController().signal)).resolves.toEqual([])

    const denied = mockSandbox()
    denied.files.list.mockRejectedValue(new Error('permission denied'))
    await expect(listSandboxDirectory(denied.sandbox, '', new AbortController().signal)).rejects.toThrow('permission denied')
  })

  it('rejects a symlink directory without following it', async () => {
    const { sandbox, files } = mockSandbox()
    files.getInfo.mockResolvedValue({
      name: 'outside', path: '/home/user/workspace/outside', type: FileType.SYMLINK, size: 0, mode: 0o777,
      permissions: 'rwxrwxrwx', owner: 'user', group: 'user', symlinkTarget: '/etc',
    })

    await expect(listSandboxDirectory(sandbox, 'outside', new AbortController().signal)).rejects.toThrow(/symbolic/u)
    expect(files.list).not.toHaveBeenCalled()
  })

  it('propagates missing paths instead of returning an empty list', async () => {
    const { sandbox, files } = mockSandbox()
    files.getInfo.mockRejectedValue(new Error('ENOENT'))
    await expect(listSandboxDirectory(sandbox, 'missing', new AbortController().signal)).rejects.toThrow('ENOENT')
    expect(files.list).not.toHaveBeenCalled()
  })

  it('rejects a regular directory below a symlink ancestor', async () => {
    const { sandbox, files } = mockSandbox()
    const inspect = files.getInfo.getMockImplementation()!
    files.getInfo.mockImplementation(async path => path === '/home/user/workspace/link'
      ? { ...await inspect(path), type: FileType.SYMLINK, symlinkTarget: '/etc' }
      : inspect(path))

    await expect(listSandboxDirectory(sandbox, 'link/subdir', new AbortController().signal)).rejects.toThrow(/symbolic/u)
    expect(files.getInfo).not.toHaveBeenCalledWith('/home/user/workspace/link/subdir', expect.anything())
    expect(files.list).not.toHaveBeenCalled()
  })

  it('rejects malformed entries returned by the sandbox', async () => {
    const { sandbox } = mockSandbox([{ name: '../secret', type: FileType.FILE }])
    await expect(listSandboxDirectory(sandbox, '', new AbortController().signal)).rejects.toThrow(/unsafe/u)
  })

  it('stops an aborted listing before touching the sandbox', async () => {
    const { sandbox, files } = mockSandbox()
    const controller = new AbortController()
    controller.abort()
    await expect(listSandboxDirectory(sandbox, '', controller.signal)).rejects.toThrow()
    expect(files.getInfo).not.toHaveBeenCalled()
    expect(files.list).not.toHaveBeenCalled()
  })
})
