import { describe, expect, it, vi } from 'vitest'
import { FileType } from 'e2b'
import { changeFile } from '../src/files/actions.js'
import { previewFile } from '../src/files/preview.js'
import { watchDirectory } from '../src/files/watch.js'
import { FileTransfers, type FileAccess } from '../src/files/transfer.js'

const root = '/home/user/workspace/'
const bytes = (text: string) => new TextEncoder().encode(text)

function setup() {
  const remote = new Map<string, Uint8Array>([['a', bytes('one')], ['b', bytes('two')], ['c', bytes('abc')]])
  const local = new Map([['/project/b', bytes('two')], ['/project/c', bytes('xyz')]])
  const links = new Set(['link'])
  const directories = new Set(['/home', '/home/user', root.slice(0, -1)])
  const info = (path: string) => {
    const key = path.slice(root.length)
    const type = links.has(key) ? FileType.SYMLINK : directories.has(path) ? FileType.DIR : FileType.FILE
    if (type === FileType.FILE && !remote.has(key)) throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    return { path, name: path.split('/').at(-1), size: remote.get(key)?.length ?? 0, type, mode: 420, permissions: 'rw-r--r--' }
  }
  const files = {
    exists: vi.fn(async (path: string) => directories.has(path) || remote.has(path.slice(root.length))),
    getInfo: vi.fn(async (path: string) => info(path)),
    list: vi.fn(async (path: string) => [...remote.keys(), ...links].map(key => root + key)
      .filter(file => file.slice(0, file.lastIndexOf('/')) === path).map(info)),
    read: vi.fn(async (path: string) => new ReadableStream({ start(controller) {
      controller.enqueue(remote.get(path.slice(root.length)))
      controller.close()
    } })),
    write: vi.fn(async (path: string, data: ArrayBuffer) => remote.set(path.slice(root.length), new Uint8Array(data))),
    makeDir: vi.fn(async (path: string) => directories.add(path)),
    remove: vi.fn(async (path: string) => remote.delete(path.slice(root.length))),
    rename: vi.fn(async (from: string, to: string) => {
      remote.set(to.slice(root.length), remote.get(from.slice(root.length))!)
      remote.delete(from.slice(root.length))
    }),
    watchDir: vi.fn(),
  }
  let cwd = '/project'
  const fs = {
    resolve: async (path: string) => ({ targetKey: path }),
    processPath: (target: { targetKey: string }) => target.targetKey,
    contains: (_root: unknown, target: { targetKey: string }) => target.targetKey.startsWith(cwd + '/'),
    stat: async ({ targetKey }: { targetKey: string }) => {
      if (targetKey === cwd) return { type: 'directory' }
      return local.has(targetKey) ? { type: 'file', version: 'v1' } : undefined
    },
    lstat: async (path: string) => path.endsWith('/alias') ? { type: 'symlink' } : undefined,
    readBytes: vi.fn(async ({ targetKey }: { targetKey: string }) => local.get(targetKey)),
    writeBytes: vi.fn(async ({ targetKey }: { targetKey: string }, content: Uint8Array) => local.set(targetKey, content)),
  }
  const controller = new AbortController()
  const access = {
    ctx: { fs, workingDirectory: { ensure: async () => cwd, get: () => cwd, host: () => undefined } },
    agent: { session: { id: 'one' } }, sandbox: { files }, selectionId: 'first', signal: controller.signal, current: async () => true,
  } as unknown as FileAccess
  return { access, files, fs, controller, local, remote, transfers: new FileTransfers(), move: () => { cwd = '/other' } }
}

describe('return selected sandbox artifacts', () => {
  it('compares four states without writing and consumes only the requested decision', async () => {
    const { access, transfers, local, fs } = setup()
    const { workspace, items, scanId } = await transfers.compare(access, ['a', 'b', 'c', 'link'])
    expect(workspace).toBe('/project')
    expect(items.map(item => item.status)).toEqual(['new', 'same', 'conflict', 'blocked'])
    expect(items[2].difference).toContain('+ abc')
    expect(fs.writeBytes).not.toHaveBeenCalled()
    for (const path of ['link', 'b', 'not-listed']) {
      await expect(transfers.download(access, path, path, scanId)).rejects.toThrow(/confirmation/)
    }
    await expect(transfers.download(access, 'a', 'c', scanId)).rejects.toThrow(/confirmation/)
    await expect(transfers.download({ ...access, selectionId: 'next' }, 'c', 'c', scanId)).rejects.toThrow(/confirmation/)
    await transfers.download(access, 'c', 'c', scanId)
    expect(fs.writeBytes).toHaveBeenCalledWith({ targetKey: '/project/c' }, bytes('abc'), { kind: 'replaceIfVersion', version: 'v1' }, access.signal)
    expect(local.has('/project/a')).toBe(false)
    await expect(transfers.download(access, 'c', 'c', scanId)).rejects.toThrow(/confirmation/)
  })

  it.each(['source', 'target', 'workspace', 'new collision', 'cancel'])('rejects a change after comparison: %s', async kind => {
    const { access, transfers, fs, remote, local, move, controller } = setup()
    const { scanId } = await transfers.compare(access, ['a', 'c'])
    const path = kind === 'new collision' ? 'a' : 'c'
    if (kind === 'source') remote.set('c', bytes('123'))
    if (kind === 'target') local.set('/project/c', bytes('123'))
    if (kind === 'workspace') move()
    if (kind === 'new collision') local.set('/project/a', bytes('123'))
    if (kind === 'cancel') controller.abort()
    await expect(transfers.download(access, path, path, scanId)).rejects.toThrow()
    expect(fs.writeBytes).not.toHaveBeenCalled()
  })

  it('returns nested binary files under the selected directory and rejects linked parents', async () => {
    const { access, transfers, files, remote, local } = setup()
    await files.makeDir(root + 'out')
    remote.set('out/chart.bin', Uint8Array.of(0, 255, 128, 2))
    remote.set('alias/chart', bytes('sample'))
    const { items, scanId } = await transfers.compare(access, ['out', 'alias/chart'])
    expect(items).toContainEqual(expect.objectContaining({ path: 'alias/chart', status: 'blocked' }))
    expect(items).toContainEqual({ path: 'out/chart.bin', status: 'new' })
    await transfers.download(access, 'out/chart.bin', 'out/chart.bin', scanId)
    expect(local.get('/project/out/chart.bin')).toEqual(remote.get('out/chart.bin'))
  })

  it('binds direct overwrite tokens to the original source and rejects raw target versions', async () => {
    const { transfers, access, remote, fs } = setup()
    const conflict = await transfers.download(access, 'a', 'b')
    expect(conflict.status).toBe('conflict')
    await expect(transfers.download(access, 'a', 'b', 'v1')).rejects.toThrow(/confirmation/)
    remote.set('a', bytes('new'))
    await expect(transfers.download(access, 'a', 'b', conflict.overwriteVersion)).rejects.toThrow(/changed/)
    expect(fs.writeBytes).not.toHaveBeenCalled()
  })
})

describe('file management and preview', () => {
  it('creates directories, renames without overwriting and requires full deletion confirmation', async () => {
    const { access, files } = setup()
    await changeFile(access, { action: 'mkdir', path: '', value: 'out' })
    expect(files.makeDir).toHaveBeenCalledWith(root + 'out', { signal: access.signal })
    await expect(changeFile(access, { action: 'rename', path: 'a', value: 'b' })).rejects.toThrow(/exists/)
    await expect(changeFile(access, { action: 'rename', path: 'a', value: '../bad' })).rejects.toThrow()
    await changeFile(access, { action: 'rename', path: 'a', value: 'new' })
    await expect(changeFile(access, { action: 'delete', path: 'new', value: 'new' })).rejects.toThrow(/confirmation/)
    await expect(changeFile(access, { action: 'delete', path: 'link', value: root + 'link' })).rejects.toThrow(/symbolic/)
    expect(files.remove).not.toHaveBeenCalled()
    await changeFile(access, { action: 'delete', path: 'new', value: root + 'new' })
    expect(files.remove).toHaveBeenCalledWith(root + 'new', { signal: access.signal })
  })

  it('reads only the named local file and cleans a failed upload stage', async () => {
    const { access, files, fs, local, remote } = setup()
    local.set('/project/chosen', Uint8Array.of(128, 0, 255))
    const upload = (value: string) => changeFile(access, { action: 'upload', path: '', value })
    for (const path of ['.env', '.git/config', 'alias/b', '../file', 'id_rsa']) await expect(upload(path)).rejects.toThrow()
    expect(fs.readBytes).not.toHaveBeenCalled()
    await upload('chosen')
    expect(remote.get('chosen')).toEqual(local.get('/project/chosen'))
    expect(fs.readBytes).toHaveBeenCalledTimes(1)
    await expect(upload('chosen')).rejects.toThrow(/exists/)
    files.rename.mockRejectedValueOnce(new Error('network'))
    local.set('/project/fail', bytes('fail'))
    await expect(upload('fail')).rejects.toThrow('network')
    expect([...remote.keys()]).toEqual(['a', 'b', 'c', 'chosen'])
  })

  it('previews plain UTF-8 and signed images, rejects binary and links', async () => {
    const { access, remote } = setup()
    remote.set('text', bytes('<script>示例</script>'))
    remote.set('image', Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 1))
    remote.set('binary', Uint8Array.of(0, 255))
    const preview = (name: string) => previewFile(access.sandbox, name, access.signal)
    await expect(preview('text')).resolves.toEqual({ kind: 'text', content: '<script>示例</script>' })
    await expect(preview('image')).resolves.toMatchObject({ kind: 'image', content: expect.stringMatching(/^data:image[/]png;base64,/) })
    await expect(preview('binary')).resolves.toMatchObject({ kind: 'error' })
    await expect(preview('link')).rejects.toThrow(/symbolic/)
  })

  it('coalesces events, reports watcher loss and disposes on navigation', async () => {
    vi.useFakeTimers()
    try {
      const { access, files, controller } = setup()
      const stop = vi.fn()
      files.watchDir.mockResolvedValue({ stop })
      const open = () => watchDirectory(access.sandbox, '', access.signal)
      const stream = open()
      expect((await stream.next()).value).toBe('refresh')
      const [, notify, opts] = files.watchDir.mock.calls[0]
      notify()
      notify()
      const frame = stream.next()
      await vi.advanceTimersByTimeAsync(151)
      expect((await frame).value).toBe('refresh')
      expect(vi.getTimerCount()).toBe(0)
      const next = stream.next()
      opts.onExit()
      expect((await next).value).toBe('disconnected')
      const second = open()
      await second.next()
      const pending = second.next()
      controller.abort()
      expect((await pending).done).toBe(true)
      expect(stop).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })
})
