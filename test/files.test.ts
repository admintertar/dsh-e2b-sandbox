import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import { RemoteAccessService } from '@deepseek-ai/dsh-api-remote-access'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { sandboxPath, readSandboxFile, watchSandboxDirectory, type FileAccess } from '../src/files.ts'
import { filesDescriptors } from '../src/files-wire.ts'
import { serveFiles } from '../src/files-remote.ts'
import { PanelState } from '../src/panel.ts'

const info = (path: string, size: number, type: 'file' | 'dir' = 'file') => ({
  path, name: path.split('/').pop() || '/', size, type, mode: 0o644, permissions: 'rw-r--r--', owner: 'user', group: 'user',
})
function fileAccess(files: Record<string, unknown>): FileAccess {
  return { sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', sandbox: { files } as never, check: vi.fn() }
}
function stream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close() } })
}

describe('sandbox file access', () => {
  it('accepts only normalized absolute sandbox paths', () => {
    expect(sandboxPath('/home/user/workspace')).toBe('/home/user/workspace')
    for (const value of ['relative', '/home/../etc/passwd', '/home/user\0file', '/a//b']) {
      expect(() => sandboxPath(value)).toThrow()
    }
  })

  it('returns UTF-8 text and preserves empty files', async () => {
    const bytes = new TextEncoder().encode('hello 世界')
    const files = {
      getInfo: vi.fn(async (path: string) => info(path, path.endsWith('empty') || !path.startsWith('/home/user/workspace/') ? 0 : bytes.byteLength,
        path.startsWith('/home/user/workspace/') ? 'file' : 'dir')),
      exists: vi.fn(async () => true),
      read: vi.fn(async (path: string) => stream(path.endsWith('empty') ? new Uint8Array() : bytes)),
    }
    const access = fileAccess(files)
    await expect(readSandboxFile(access, '/home/user/workspace/readme.txt', true, new AbortController().signal))
      .resolves.toMatchObject({ status: 'ok', kind: 'text', text: 'hello 世界', mime: 'text/plain;charset=utf-8', size: bytes.byteLength })
    await expect(readSandboxFile(access, '/home/user/workspace/empty', true, new AbortController().signal))
      .resolves.toMatchObject({ status: 'ok', kind: 'text', text: '', size: 0 })
  })

  it('classifies images, limits previews, and downloads exact binary bytes', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
    const binary = new Uint8Array([0, 255, 1, 2, 254])
    let content = png
    const files = {
      getInfo: vi.fn(async (path: string) => info(path, content.byteLength, path.startsWith('/home/user/workspace/') ? 'file' : 'dir')),
      exists: vi.fn(async () => true),
      read: vi.fn(async () => stream(content)),
    }
    const access = fileAccess(files)
    const image = await readSandboxFile(access, '/home/user/workspace/chart.png', true, new AbortController().signal)
    expect(image).toMatchObject({ status: 'ok', kind: 'image', mime: 'image/png', data: Buffer.from(png).toString('base64') })
    content = binary
    const preview = await readSandboxFile(access, '/home/user/workspace/build.bin', true, new AbortController().signal)
    expect(preview).toMatchObject({ status: 'unsupported', kind: 'binary', mime: 'application/octet-stream' })
    const download = await readSandboxFile(access, '/home/user/workspace/build.bin', false, new AbortController().signal)
    expect(Buffer.from(download.data!, 'base64')).toEqual(Buffer.from(binary))
    expect(files.read).toHaveBeenCalledWith('/home/user/workspace/build.bin', expect.objectContaining({ format: 'stream' }))
  })

  it('deduplicates SDK events, refreshes the open directory, and stops the real watch handle', async () => {
    vi.useFakeTimers()
    const event = vi.fn()
    const stop = vi.fn(async () => {})
    let entryCount = 1
    const files = {
      exists: vi.fn(async () => true),
      getInfo: vi.fn(async (path: string) => info(path, 0, 'dir')),
      list: vi.fn(async () => Array.from({ length: entryCount }, (_, index) => info('/home/user/workspace/' + index, 1))),
      watchDir: vi.fn(async (_path: string, listener: (value: unknown) => void) => { event.mockImplementation(listener); return { stop } }),
    }
    const access = fileAccess(files)
    const controller = new AbortController()
    const iterator = watchSandboxDirectory(access, '/home/user/workspace', controller.signal)[Symbol.asyncIterator]()
    try {
      const first = await iterator.next()
      expect(first.value?.entries).toHaveLength(1)
      entryCount = 2
      event({ name: 'a', type: 'write' })
      event({ name: 'a', type: 'write' })
      const pending = iterator.next()
      await vi.advanceTimersByTimeAsync(80)
      expect((await pending).value?.entries).toHaveLength(2)
      expect(files.list).toHaveBeenCalledTimes(3)
      controller.abort()
      await iterator.next()
      expect(stop).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })

  it('registers explicit session-scoped Gateway operations', () => {
    expect(filesDescriptors.map(descriptor => descriptor.method)).toEqual(['watch', 'read', 'mutate', 'upload', 'compare', 'apply', 'cancel'])
    expect(filesDescriptors.every(descriptor => descriptor.cancellation?.parameter === 'signal')).toBe(true)
    expect(filesDescriptors.find(descriptor => descriptor.method === 'watch')?.mode).toBe('stream')
  })

  it('registers the real file Remote on Gateway and refreshes from SDK events until close', async () => {
    const ctx = new Context()
    const registry = ctx.plugin(TypertRegistry)
    const access = ctx.plugin(RemoteAccessService)
    const gateway = ctx.plugin(TypertGatewayService)
    ctx.provide('sessions', {} as never)
    ctx.provide('fs', {} as never)
    await Promise.all([registry, access, gateway])
    const stop = vi.fn(async () => {})
    let onEvent: (() => void) | undefined
    let count = 1
    const sandbox = { sandboxId: 'sandbox', sandboxDomain: 'example.test', files: {
      exists: vi.fn(async () => true),
      getInfo: vi.fn(async (path: string) => info(path, 0, 'dir')),
      list: vi.fn(async () => Array.from({ length: count }, (_, index) => info('/home/user/workspace/' + index, index, 'file'))),
      watchDir: vi.fn(async (_path: string, listener: () => void) => { onEvent = listener; return { stop } }),
    } }
    const panel = new PanelState()
    const runtime = { panel, fileSelection: vi.fn(async () => ({ sandbox, check: vi.fn() })) }
    const owner = ctx.plugin(scope => serveFiles(scope, runtime as never))
    await owner
    await vi.waitFor(() => expect(ctx.typert.local.get('e2bSandboxFiles/watch')).toBeDefined())
    expect(ctx.typert.local.get('e2bSandboxFiles/compare')).toBeDefined()
    const controller = new AbortController()
    const target = { sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection' }
    const stream = await ctx.typertGateway.stream({ namespace: 'e2bSandboxFiles', method: 'watch', args: { target, path: '/home/user/workspace' }, signal: controller.signal, peer: { principal: { kind: 'owner' }, signal: controller.signal } })
    const iterator = stream[Symbol.asyncIterator]()
    expect((await iterator.next()).value).toMatchObject({ ...target, path: '/home/user/workspace', status: 'ready', entries: [{ name: '0' }] })
    count = 2
    onEvent?.(); onEvent?.()
    const refreshed = await iterator.next()
    expect(refreshed.value).toMatchObject({ status: 'ready', entries: [{ name: '0' }, { name: '1' }] })
    expect(sandbox.files.list).toHaveBeenCalledTimes(3)
    controller.abort()
    await expect(iterator.next()).rejects.toMatchObject({ code: 'gateway/cancelled' })
    expect(stop).toHaveBeenCalledOnce()
    await owner.dispose()
    expect(ctx.typert.local.get('e2bSandboxFiles/watch')).toBeUndefined()
    panel.dispose()
    await gateway.dispose(); await access.dispose(); await registry.dispose()
  })
})
