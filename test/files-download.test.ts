import { describe, expect, it, vi } from 'vitest'
import { FileType, type Sandbox } from 'e2b'
import { downloadSandboxEntry } from '../src/files/download.js'

const sourceInfo = {
  name: 'chart.bin', path: '/home/user/workspace/chart.bin', type: FileType.FILE, size: 4, mode: 0o640,
  permissions: 'rw-r-----', owner: 'user', group: 'user', modifiedTime: new Date('2026-12-20T00:00:00Z'),
}

function createHarness(options: { localInfo?: unknown; linkedParent?: string } = {}) {
  const content = new Uint8Array([0, 255, 1, 128])
  const files = {
    getInfo: vi.fn(async () => sourceInfo),
    read: vi.fn(async () => new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(content); controller.close() } })),
    list: vi.fn(async () => []),
  }
  const sandbox = { sandboxId: 'sb-test', files } as unknown as Sandbox
  const targetInfo = options.localInfo as { type: 'file' | 'directory' | 'other'; version: string } | undefined
  const targetKey = (path: string) => path === '/workspace' ? 'workspace-root' : 'workspace-root:' + path.slice('/workspace/'.length)
  const fs = {
    resolve: vi.fn(async (path: string) => ({ displayPath: path, targetKey: targetKey(path) })),
    stat: vi.fn(async (target: { displayPath: string }) => target.displayPath === '/workspace'
      ? { type: 'directory', version: 'root' }
      : targetInfo),
    lstat: vi.fn(async (path: string) => path === options.linkedParent ? { type: 'symlink', version: 'link' } : undefined),
    contains: vi.fn((parent: { targetKey: string }, child: { targetKey: string }) => child.targetKey === parent.targetKey || child.targetKey.startsWith(parent.targetKey + ':')),
    writeBytes: vi.fn(async () => ({ operation: 'create', version: 'written' })),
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
      'chart.bin', '../outside.bin', undefined, signal, async () => true)).rejects.toThrow(/relative workspace path/u)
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
})
