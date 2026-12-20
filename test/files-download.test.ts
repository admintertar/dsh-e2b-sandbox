import { describe, expect, it, vi } from 'vitest'
import { FileType, type EntryInfo, type Sandbox } from 'e2b'
import { gunzipSync } from 'node:zlib'
import { downloadSandboxEntry } from '../src/files/download.js'

const sourceInfo = {
  name: 'chart.bin', path: '/home/user/workspace/chart.bin', type: FileType.FILE, size: 4, mode: 0o640,
  permissions: 'rw-r-----', owner: 'user', group: 'user', modifiedTime: new Date('2026-12-20T00:00:00Z'),
}

function createHarness(options: { localInfo?: unknown; linkedParent?: string; directories?: string[] } = {}) {
  const content = new Uint8Array([0, 255, 1, 128])
  const files = {
    getInfo: vi.fn(async (path: string) => path === sourceInfo.path ? sourceInfo : {
      ...sourceInfo, path, name: path.split('/').at(-1)!, type: FileType.DIR, size: 0,
    }),
    read: vi.fn(async () => new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(content); controller.close() } })),
    list: vi.fn(async (): Promise<EntryInfo[]> => []),
  }
  const sandbox = { sandboxId: 'sb-test', files } as unknown as Sandbox
  const targetInfo = options.localInfo as { type: 'file' | 'directory' | 'other'; version: string } | undefined
  const targetKey = (path: string) => path === '/workspace' ? 'workspace-root' : 'workspace-root:' + path.slice('/workspace/'.length)
  const fs = {
    processPath: vi.fn((target: { displayPath: string }) => target.displayPath),
    resolve: vi.fn(async (path: string) => ({ displayPath: path, targetKey: targetKey(path) })),
    stat: vi.fn(async (target: { displayPath: string }) => target.displayPath === '/workspace'
      ? { type: 'directory', version: 'root' }
      : targetInfo),
    lstat: vi.fn(async (path: string) => {
      if (path === options.linkedParent) return { type: 'symlink', version: 'link' }
      if (options.directories?.includes(path)) return { type: 'directory', version: 'directory' }
      return undefined
    }),
    contains: vi.fn((parent: { targetKey: string }, child: { targetKey: string }) => child.targetKey === parent.targetKey || child.targetKey.startsWith(parent.targetKey + ':')),
    writeBytes: vi.fn(async (_target: unknown, _bytes: Uint8Array, _expected: unknown, _signal: AbortSignal) => ({ operation: 'create', version: 'written' })),
  }
  const ctx = {
    fs,
    workingDirectory: {
      ensure: vi.fn(async () => '/workspace'),
      get: vi.fn(() => '/workspace'),
      host: vi.fn(() => undefined),
    },
  }
  const agent = { session: { id: 'session-test' } }
  return { agent, content, ctx, files, sandbox }
}

describe('safe sandbox downloads', () => {
  it('writes binary bytes atomically to the current DSH workspace', async () => {
    const harness = createHarness()
    const result = await downloadSandboxEntry(
      harness.ctx as never, harness.agent as never, harness.sandbox, 'chart.bin', 'chart.bin', undefined,
      new AbortController().signal, async () => true,
    )

    expect(result).toMatchObject({ status: 'downloaded', sourcePath: 'chart.bin', targetPath: 'chart.bin', bytes: 4, files: 1 })
    expect(harness.ctx.fs.writeBytes).toHaveBeenCalledWith(
      expect.objectContaining({ displayPath: '/workspace/chart.bin' }), harness.content, { kind: 'createIfAbsent' }, expect.any(AbortSignal),
    )
  })

  it('reports an existing destination and only replaces its confirmed version', async () => {
    const harness = createHarness({ localInfo: { type: 'file', version: 'local-v1' } })
    const signal = new AbortController().signal
    const conflict = await downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'chart.bin', undefined, signal, async () => true)

    expect(conflict).toMatchObject({ status: 'conflict', overwriteVersion: 'local-v1' })
    expect(harness.files.read).not.toHaveBeenCalled()
  })

  it('rejects path traversal and symlinked local parents', async () => {
    const harness = createHarness({ linkedParent: '/workspace/link' })
    const signal = new AbortController().signal

    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', '../outside.bin', undefined, signal, async () => true)).rejects.toThrow(/traversal/u)
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'link/chart.bin', undefined, signal, async () => true)).rejects.toThrow(/symbolic link/u)
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })

  it('does not publish after the sandbox selection goes stale', async () => {
    const harness = createHarness()
    const result = await downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'chart.bin', undefined, new AbortController().signal, async () => false)

    expect(result.status).toBe('stale')
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })

  it('only replaces the version explicitly confirmed by the user', async () => {
    const harness = createHarness({ localInfo: { type: 'file', version: 'local-v1' } })
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'chart.bin', 'local-v1', new AbortController().signal, async () => true)).resolves.toMatchObject({ status: 'downloaded' })
    expect(harness.ctx.fs.writeBytes).toHaveBeenCalledWith(expect.anything(), harness.content,
      { kind: 'replaceIfVersion', version: 'local-v1' }, expect.any(AbortSignal))

    harness.ctx.fs.writeBytes.mockClear()
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'chart.bin', 'older-version', new AbortController().signal, async () => true)).rejects.toThrow(/destination changed/u)
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })

  it('keeps the selected relative target when its parent directory exists', async () => {
    const harness = createHarness({ directories: ['/workspace/reports'] })
    const result = await downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'reports/chart.bin', undefined, new AbortController().signal, async () => true)
    expect(result).toMatchObject({ status: 'downloaded', targetPath: 'reports/chart.bin' })
  })

  it('stops when the workspace changes during the read', async () => {
    const harness = createHarness()
    const read = harness.files.read.getMockImplementation()!
    harness.files.read.mockImplementation(async () => {
      harness.ctx.workingDirectory.get.mockReturnValue('/different-workspace')
      return read()
    })
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'chart.bin', undefined, new AbortController().signal, async () => true)).rejects.toThrow(/workspace/u)
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })

  it('blocks a symlink ancestor before reading file content', async () => {
    const harness = createHarness()
    const inspect = harness.files.getInfo.getMockImplementation()!
    harness.files.getInfo.mockImplementation(async path => path === '/home/user/workspace/link'
      ? { ...sourceInfo, type: FileType.SYMLINK, symlinkTarget: '/etc' }
      : inspect(path))
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'link/chart.bin', 'chart.bin', undefined, new AbortController().signal, async () => true)).rejects.toThrow(/symbolic/u)
    expect(harness.files.read).not.toHaveBeenCalled()
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })

  it('cancels the stream and publishes nothing after an aborted read', async () => {
    const harness = createHarness()
    const controller = new AbortController()
    const cancel = vi.fn()
    harness.files.read.mockImplementation(async () => new ReadableStream<Uint8Array>({
      pull(stream) { stream.enqueue(harness.content); controller.abort() }, cancel,
    }))
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'chart.bin', undefined, controller.signal, async () => true)).rejects.toThrow()
    expect(cancel).toHaveBeenCalled()
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })

  it('rejects source changes before publishing any local bytes', async () => {
    const harness = createHarness()
    const read = harness.files.read.getMockImplementation()!
    harness.files.read.mockImplementation(async () => {
      const inspect = harness.files.getInfo.getMockImplementation()!
      harness.files.getInfo.mockImplementation(async path => ({ ...await inspect(path), modifiedTime: new Date('2026-12-20T01:00:00Z') }))
      return read()
    })
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'chart.bin', 'chart.bin', undefined, new AbortController().signal, async () => true)).rejects.toThrow(/changed during download/u)
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })

  it('downloads a directory as one atomic archive including its empty directories and binary bytes', async () => {
    const harness = createHarness()
    const directory = { ...sourceInfo, name: 'reports', path: '/home/user/workspace/reports', type: FileType.DIR, size: 0 }
    const empty = { ...directory, name: 'empty', path: directory.path + '/empty' }
    const binary = { ...sourceInfo, path: directory.path + '/chart.bin' }
    const inspect = harness.files.getInfo.getMockImplementation()!
    harness.files.getInfo.mockImplementation(async path => {
      if (path === directory.path) return directory
      if (path === empty.path) return empty
      if (path === binary.path) return binary
      return inspect(path)
    })
    harness.files.list.mockImplementation(async (path?: string) => path === directory.path ? [empty, binary] : [])
    const result = await downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'reports', 'reports.tar.gz', undefined, new AbortController().signal, async () => true)
    expect(result).toMatchObject({ status: 'downloaded', targetPath: 'reports.tar.gz', files: 1 })
    const tar = gunzipSync(harness.ctx.fs.writeBytes.mock.calls[0][1])
    expect(tar.subarray(0, 100).toString()).toContain('reports/')
    expect(tar.subarray(512, 612).toString()).toContain('reports/empty/')
    expect(tar.subarray(1536, 1540)).toEqual(Buffer.from(harness.content))
  })

  it('publishes no archive when one directory child is unreadable', async () => {
    const harness = createHarness()
    harness.files.list.mockRejectedValue(Object.assign(new Error('permission denied'), { code: 'EACCES' }))
    await expect(downloadSandboxEntry(harness.ctx as never, harness.agent as never, harness.sandbox,
      'reports', 'reports.tar.gz', undefined, new AbortController().signal, async () => true)).rejects.toThrow(/permission denied/u)
    expect(harness.ctx.fs.writeBytes).not.toHaveBeenCalled()
  })
})
