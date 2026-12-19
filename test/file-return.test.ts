import { describe, expect, it, vi } from 'vitest'
import { FileType } from 'e2b'
import { FileReturnStore } from '../src/file-return.js'

const enc = new TextEncoder()

function harness() {
  const local = new Map<string, Uint8Array>()
  const localLinks = new Map<string, string>()
  const remote = new Map<string, Uint8Array>([
    ['/home/user/workspace/same.txt', enc.encode('same')],
    ['/home/user/workspace/conflict.txt', enc.encode('old')],
  ])
  const remoteLinks = new Set<string>()
  const root = { displayPath: '/workspace', targetKey: 'root' }
  const session = { id: 'session' }
  let workspace = '/workspace'
  let targetAllowed = true
  let writes = 0
  let afterWrite: (() => void) | undefined
  const fs = {
    async resolve(path: string) { return path === '/workspace' ? root : { displayPath: path, targetKey: path } },
    contains(parent: { displayPath: string }, child: { displayPath: string }) { return child.displayPath === parent.displayPath || child.displayPath.startsWith(parent.displayPath + '/') },
    async stat(target: { displayPath: string }) {
      if (target.displayPath === '/workspace') return { type: 'directory' as const, version: 'root-v1' }
      const bytes = local.get(target.displayPath)
      if (!bytes) return undefined
      return { type: 'file' as const, size: bytes.byteLength, version: 'v' + Buffer.from(bytes).toString('hex') }
    },
    async lstat(path: string) {
      if (localLinks.has(path)) return { type: 'symlink' as const, version: 'link' }
      if (path === '/workspace') return { type: 'directory' as const, version: 'root-v1' }
      if ([...localLinks.keys()].some(link => path.startsWith(link + '/'))) return undefined
      if (local.has(path)) return { type: 'file' as const, version: 'file' }
      return undefined
    },
    async readBytes(target: { displayPath: string }) { return local.get(target.displayPath)! },
    async listDir() { return [] },
    async writeBytes(target: { displayPath: string }, bytes: Uint8Array, expected: { kind: string }) {
      writes++
      const current = local.get(target.displayPath)
      if (expected.kind === 'createIfAbsent' && current) throw new Error('exists')
      if (expected.kind === 'replaceIfVersion' && !current) throw new Error('stale')
      local.set(target.displayPath, new Uint8Array(bytes))
      afterWrite?.()
      return { operation: current ? 'update' : 'create', version: 'written' }
    },
  }
  const workingDirectory = {
    get() { return workspace },
    host() { return undefined },
  }
  const ctx = { fs, workingDirectory } as never
  const sandbox = {
    sandboxId: 'box', sandboxDomain: 'custom.example',
    async filesGetInfo(path: string) { return path },
    files: {
      async exists(path: string) {
        if (remote.has(path) || remoteLinks.has(path)) return true
        const prefix = path.replace(/\/$/u, '') + '/'
        return [...remote.keys()].some(key => key.startsWith(prefix))
      },
      async getInfo(path: string) {
        if (remoteLinks.has(path)) return { type: FileType.SYMLINK, name: path.split('/').pop()!, path, size: 0, mode: 0, permissions: '', owner: '', group: '', symlinkTarget: '/elsewhere' }
        const bytes = remote.get(path)
        if (bytes) return { type: FileType.FILE, name: path.split('/').pop()!, path, size: bytes.byteLength, mode: 0, permissions: '', owner: '', group: '' }
        const prefix = path.replace(/\/$/u, '') + '/'
        if ([...remote.keys()].some(key => key.startsWith(prefix))) return { type: FileType.DIR, name: path.split('/').pop()!, path, size: 0, mode: 0, permissions: '', owner: '', group: '' }
        throw new Error('missing')
      },
      async list(path: string) {
        const prefix = path.replace(/\/$/u, '') + '/'
        return [...remote.entries()].filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
          .map(([key, bytes]) => ({ name: key.slice(prefix.length), path: key, type: FileType.FILE, size: bytes.byteLength, mode: 0, permissions: '', owner: '', group: '' }))
      },
      async read(path: string, options: { format: string }) {
        const bytes = remote.get(path)!
        if (options.format === 'bytes') return new Uint8Array(bytes)
        return new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close() } })
      },
    },
  }
  const selected = {
    session, sandbox, sandboxId: 'box', selectionId: 'selection',
    check() { if (!targetAllowed) throw new Error('revoked') },
  }
  const store = new FileReturnStore(ctx)
  return {
    local, localLinks, remote, remoteLinks, store, selected,
    setWorkspace(path: string) { workspace = path },
    afterWrite(callback: () => void) { afterWrite = callback },
    revoke() { targetAllowed = false },
    writes: () => writes,
  }
}

describe('selected sandbox file return', () => {
  it('classifies new, same, conflict and blocked files and exposes bounded text', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/new.txt', enc.encode('new'))
    h.remote.set('/home/user/workspace/same.txt', enc.encode('same'))
    h.remote.set('/home/user/workspace/conflict.txt', enc.encode('remote'))
    h.local.set('/workspace/same.txt', enc.encode('same'))
    h.local.set('/workspace/conflict.txt', enc.encode('local'))
    h.remoteLinks.add('/home/user/workspace/link')
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['new.txt', 'same.txt', 'conflict.txt', 'link'], new AbortController().signal)
    expect(new Map(comparison.entries.map(({ path, status }) => [path, status]))).toEqual(new Map([
      ['new.txt', 'new'], ['same.txt', 'same'], ['conflict.txt', 'conflict'], ['link', 'blocked'],
    ]))
    expect(comparison.entries.find(entry => entry.path === 'new.txt')?.sourceText).toBe('new')
  })

  it.each(['source', 'workspace'] as const)('invalidates confirmation after %s changes', async change => {
    const h = harness()
    h.remote.set('/home/user/workspace/new.txt', enc.encode('new'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['new.txt'], new AbortController().signal)
    if (change === 'source') h.remote.set('/home/user/workspace/new.txt', enc.encode('changed'))
    else h.setWorkspace('/elsewhere')
    const result = await h.store.apply(h.selected as never, comparison.scanId, ['new.txt'], [], new AbortController().signal)
    expect(result.status).toBe('stale')
    expect(h.writes()).toBe(0)
  })

  it('stops remaining files when a later source changes during a partial write', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/a.txt', enc.encode('A'))
    h.remote.set('/home/user/workspace/b.txt', enc.encode('B'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['a.txt', 'b.txt'], new AbortController().signal)
    h.afterWrite(() => h.remote.set('/home/user/workspace/b.txt', enc.encode('changed')))
    const result = await h.store.apply(h.selected as never, comparison.scanId, ['a.txt', 'b.txt'], [], new AbortController().signal)
    expect(result).toMatchObject({ status: 'stale', completedPaths: ['a.txt'], pendingPaths: ['b.txt'] })
    expect(new TextDecoder().decode(h.local.get('/workspace/a.txt'))).toBe('A')
    expect(h.local.has('/workspace/b.txt')).toBe(false)
  })

  it('stops remaining files when the session workspace changes during a partial write', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/a.txt', enc.encode('A'))
    h.remote.set('/home/user/workspace/b.txt', enc.encode('B'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['a.txt', 'b.txt'], new AbortController().signal)
    h.afterWrite(() => h.setWorkspace('/elsewhere'))
    const result = await h.store.apply(h.selected as never, comparison.scanId, ['a.txt', 'b.txt'], [], new AbortController().signal)
    expect(result).toMatchObject({ status: 'stale', completedPaths: ['a.txt'], pendingPaths: ['b.txt'] })
    expect(h.local.has('/workspace/b.txt')).toBe(false)
    expect(h.local.has('/elsewhere/b.txt')).toBe(false)
  })

  it('classifies target and ancestor symlinks as blocked entries during comparison', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/target-link.txt', enc.encode('target'))
    h.remote.set('/home/user/workspace/parent-link/file.txt', enc.encode('child'))
    h.localLinks.set('/workspace/target-link.txt', '/outside/target.txt')
    h.localLinks.set('/workspace/parent-link', '/outside')
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['target-link.txt', 'parent-link/file.txt'], new AbortController().signal)
    expect(comparison.entries.map(entry => [entry.path, entry.status])).toEqual([
      ['target-link.txt', 'blocked'], ['parent-link/file.txt', 'blocked'],
    ])
    expect(comparison.entries.every(entry => entry.reason?.includes('符号链接'))).toBe(true)
  })

  it('classifies a missing workspace parent as a blocked path', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/not-created/file.txt', enc.encode('child'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['not-created/file.txt'], new AbortController().signal)
    expect(comparison.entries).toMatchObject([{ path: 'not-created/file.txt', status: 'blocked', reason: '目标父目录不存在，请先创建目录并重新比较' }])
  })

  it('writes only selected new files and skips same/conflict until confirmed', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/new.txt', enc.encode('new'))
    h.remote.set('/home/user/workspace/same.txt', enc.encode('same'))
    h.remote.set('/home/user/workspace/conflict.txt', enc.encode('remote'))
    h.local.set('/workspace/same.txt', enc.encode('same'))
    h.local.set('/workspace/conflict.txt', enc.encode('local'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['new.txt', 'same.txt', 'conflict.txt'], new AbortController().signal)
    const result = await h.store.apply(h.selected as never, comparison.scanId, ['new.txt', 'same.txt', 'conflict.txt'], [], new AbortController().signal)
    expect(result).toMatchObject({ status: 'completed', completedPaths: ['new.txt'], pendingPaths: ['same.txt', 'conflict.txt'] })
    expect(h.local.has('/workspace/new.txt')).toBe(true)
    expect(h.writes()).toBe(1)
  })

  it('requires an explicit conflict overwrite selection', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/conflict.txt', enc.encode('remote'))
    h.local.set('/workspace/conflict.txt', enc.encode('original'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['conflict.txt'], new AbortController().signal)
    const rejected = await h.store.apply(h.selected as never, comparison.scanId, ['conflict.txt'], [], new AbortController().signal)
    expect(rejected.pendingPaths).toEqual(['conflict.txt'])
    expect(new TextDecoder().decode(h.local.get('/workspace/conflict.txt'))).toBe('original')
    const fresh = await h.store.compare(h.selected as never, '/home/user/workspace', ['conflict.txt'], new AbortController().signal)
    const replaced = await h.store.apply(h.selected as never, fresh.scanId, ['conflict.txt'], ['conflict.txt'], new AbortController().signal)
    expect(replaced).toMatchObject({ status: 'completed', completedPaths: ['conflict.txt'] })
    expect(new TextDecoder().decode(h.local.get('/workspace/conflict.txt'))).toBe('remote')
  })

  it('returns completed and pending paths after cancellation and partial writes', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/a.txt', enc.encode('A'))
    h.remote.set('/home/user/workspace/b.txt', enc.encode('B'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['a.txt', 'b.txt'], new AbortController().signal)
    // Target revocation between writes produces a stable partial result.
    const target = { ...h.selected, check() { if (h.writes() > 0) h.revoke(); if (h.writes() > 0) throw new Error('revoked') } }
    const result = await h.store.apply(target as never, comparison.scanId, ['a.txt', 'b.txt'], [], new AbortController().signal)
    expect(result.status).toBe('failed')
    expect(result.completedPaths).toEqual(['a.txt'])
    expect(result.pendingPaths).toEqual(['b.txt'])
  })

  it('cancels an active return and reports files not yet written', async () => {
    const h = harness()
    h.remote.set('/home/user/workspace/a.txt', enc.encode('A'))
    h.remote.set('/home/user/workspace/b.txt', enc.encode('B'))
    const comparison = await h.store.compare(h.selected as never, '/home/user/workspace', ['a.txt', 'b.txt'], new AbortController().signal)
    const pending = h.store.apply(h.selected as never, comparison.scanId, ['a.txt', 'b.txt'], [], new AbortController().signal)
    h.store.cancel('session', comparison.scanId)
    expect(await pending).toMatchObject({ status: 'canceled', pendingPaths: ['a.txt', 'b.txt'] })
  })
})
