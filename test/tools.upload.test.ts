import { PanelState } from '../src/panel.js'
import { describe, expect, it, vi } from 'vitest'
import { FileType } from 'e2b'
import { registerTools } from '../src/tools.js'

function createHarness() {
  const local = new Map([
    ['/workspace/same.txt', new TextEncoder().encode('local version')],
    ['/workspace/new.txt', new TextEncoder().encode('new file')],
  ])
  const remote = new Map([['/home/user/workspace/same.txt', new TextEncoder().encode('remote version')]])
  const remoteDirs = new Set(['/home', '/home/user', '/home/user/workspace'])
  const root = { displayPath: '/workspace', targetKey: 'workspace-root' }
  const toolDefinitions = new Map<string, { execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }>()
  const controller = new AbortController()
  let sandbox = {
    sandboxId: 'sandbox-test',
    sandboxDomain: 'cn-hangzhou.sandbox.aliyuncs.com',
    commands: {
      async run(command: string, { cwd }: { cwd: string }) {
        const [input, output] = command.split(' > ')
        const paths = input.split(' ').slice(1)
        remote.set(cwd + '/' + output, Buffer.concat(paths.map(name => remote.get(cwd + '/' + name)!)))
        return { exitCode: 0 }
      },
    },
    files: {
      async exists(path: string) { return remote.has(path) || remoteDirs.has(path) },
      async getInfo(path: string) {
        if (remoteDirs.has(path)) return { type: FileType.DIR, size: 0 }
        const content = remote.get(path)
        if (content === undefined) throw new Error(`missing remote file ${path}`)
        return { type: FileType.FILE, size: content.byteLength }
      },
      async read(path: string) {
        const content = remote.get(path)
        if (content === undefined) throw new Error(`missing remote file ${path}`)
        return new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(content); controller.close() } })
      },
      async write(path: string, data: ArrayBuffer | string) {
        remote.set(path, typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data))
      },
      async makeDir(path: string) { remoteDirs.add(path); return true },
      async rename(from: string, to: string) {
        remote.set(to, remote.get(from)!)
        remote.delete(from)
      },
      async remove(path: string) { remote.delete(path) },
    },
  }
  const ctx = {
    tools: {
      register(tool: { name: string; execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }) {
        toolDefinitions.set(tool.name, tool)
        return () => undefined
      },
    },
    effect() { return () => undefined },
    workingDirectory: {
      async ensure() { return '/workspace' },
      get() { return '/workspace' },
      host(): { id: string; cwd: string } | undefined { return undefined },
    },
    fs: {
      async resolve(path: string) { return path === '/workspace' ? root : { displayPath: path, targetKey: path } },
      async stat(target: { displayPath: string }) {
        if (target.displayPath === '/workspace') return { type: 'directory', version: 'root-v1' }
        const bytes = local.get(target.displayPath)
        return bytes === undefined ? undefined : { type: 'file', version: 'local-v1', size: bytes.byteLength }
      },
      async listDir() { return [{ name: 'same.txt', type: 'file' }, { name: 'new.txt', type: 'file' }] },
      async lstat(path: string) { return { type: 'file', version: 'local-v1' } },
      contains() { return true },
      async readBytes(target: { displayPath: string }) {
        const bytes = local.get(target.displayPath)
        if (bytes === undefined) throw new Error(`missing local file ${target.displayPath}`)
        return bytes
      },
    },
  }
  const runtime = { panel: new PanelState(), async selected() { return sandbox } }
  registerTools(ctx as never, runtime as never)
  const agent = { session: { id: 'session-test' } }
  return {
    remote, remoteDirs, local, ctx, agent, sandbox, controller, panel: runtime.panel,
    reconnect() { sandbox = { ...sandbox } },
    async upload(args: Record<string, unknown>) {
      const tool = toolDefinitions.get('e2b_upload_workspace')
      if (tool === undefined) throw new Error('workspace upload tool was not registered')
      return await tool.execute(args, { agent, signal: controller.signal, callId: 'upload' } as never) as Record<string, unknown>
    },
  }
}

describe('E2B workspace upload duplicate confirmation', () => {
  it('rejects remote workspaces before collecting local files', async () => {
    const { ctx, upload } = createHarness()
    ctx.workingDirectory.host = () => ({ id: 'remote', cwd: '/project' })
    const scan = vi.spyOn(ctx.fs, 'listDir')
    await expect(upload({})).rejects.toThrow(/local DSH workspace/)
    expect(scan).not.toHaveBeenCalled()
  })

  it('stops before the first write when a user switches the workspace during scanning', async () => {
    const { ctx, upload, sandbox } = createHarness()
    const write = vi.spyOn(sandbox.files, 'write')
    vi.spyOn(ctx.workingDirectory, 'get').mockReturnValueOnce('/workspace').mockReturnValue('/another')
    await expect(upload({})).rejects.toThrow(/workspace changed/)
    expect(write).not.toHaveBeenCalled()
  })

  it('never authorizes a duplicate replacement in another session', async () => {
    const { upload, agent } = createHarness()
    const report = await upload({})
    agent.session.id = 'other'
    await expect(upload({ overwrite_scan_id: report.scan_id, overwrite_paths: ['same.txt'] })).rejects.toThrow(/another session/)
  })

  it('reports a directory collision and excludes it from overwrite confirmations', async () => {
    const { upload, remoteDirs } = createHarness()
    remoteDirs.add('/home/user/workspace/new.txt')
    const report = await upload({})
    expect(report.blocked_paths).toEqual(['new.txt'])
    await expect(upload({ overwrite_scan_id: report.scan_id, overwrite_paths: ['new.txt'] })).rejects.toThrow(/exact/)
  })

  it('uploads new files and reports an existing conflicting path before replacement', async () => {
    const harness = createHarness()

    const result = await harness.upload({})

    expect(result.status).toBe('duplicates')
    const snapshot = harness.panel.snapshot(harness.agent.session.id)
    expect(snapshot.activities).toMatchObject([{ status: 'done', outcome: 'duplicates' }])
    expect(JSON.stringify(snapshot)).not.toContain('same.txt')
    expect(result.workspace_dir).toBe('/home/user/workspace')
    expect(result.uploaded_paths).toEqual(['new.txt'])
    expect(result.uploaded).toBe(1)
    expect(result.conflicts).toEqual(['same.txt'])
    expect(new TextDecoder().decode(harness.remote.get('/home/user/workspace/same.txt'))).toBe('remote version')
    expect(new TextDecoder().decode(harness.remote.get('/home/user/workspace/new.txt'))).toBe('new file')
    expect(result.scan_id).toEqual(expect.any(String))
  })

  it('replaces only the explicitly confirmed duplicate path', async () => {
    const harness = createHarness()
    const first = await harness.upload({})

    const result = await harness.upload({ overwrite_scan_id: first.scan_id, overwrite_paths: ['same.txt'] })

    expect(result.status).toBe('uploaded')
    expect(result.uploaded).toBe(1)
    expect(result.skipped_paths).toEqual([])
    expect(new TextDecoder().decode(harness.remote.get('/home/user/workspace/same.txt'))).toBe('local version')
    expect(new TextDecoder().decode(harness.remote.get('/home/user/workspace/new.txt'))).toBe('new file')
  })

  it('reports unchanged files, skipping unselected paths when confirming', async () => {
    const { upload } = createHarness()
    await upload({})
    const report = await upload({})
    expect(report).toMatchObject({ uploaded: 0, unchanged_paths: ['new.txt'], conflicts: ['same.txt'] })
    const confirmed = await upload({ overwrite_scan_id: report.scan_id, overwrite_paths: ['same.txt'] })
    expect(confirmed).toMatchObject({ uploaded_paths: ['same.txt'], skipped_paths: ['new.txt'] })
  })

  it('expires the previous decision when the Agent rescans identical files', async () => {
    const { upload } = createHarness()
    const first = await upload({})
    const second = await upload({})
    await expect(upload({ overwrite_scan_id: first.scan_id, overwrite_paths: ['same.txt'] })).rejects.toThrow(/invalid/)
    await expect(upload({ overwrite_scan_id: second.scan_id, overwrite_paths: ['same.txt'] })).resolves.toMatchObject({ uploaded: 1 })
  })

  it('consumes a scan exactly once even during concurrent confirmations', async () => {
    const { upload } = createHarness()
    const args = { overwrite_scan_id: (await upload({})).scan_id, overwrite_paths: ['same.txt'] }
    const attempts = await Promise.allSettled([upload(args), upload(args)])
    expect(attempts.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
  })

  it.each(['local', 'remote', 'reconnect', 'expired'])('rejects stale decisions after %s changes', async change => {
    const { upload, remote, local, reconnect } = createHarness()
    const args = { overwrite_scan_id: (await upload({})).scan_id, overwrite_paths: ['same.txt'] }
    if (change === 'local') local.set('/workspace/new.txt', new TextEncoder().encode('changed'))
    if (change === 'remote') remote.delete('/home/user/workspace/new.txt')
    if (change === 'reconnect') reconnect()
    if (change === 'expired') vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 600_001)
    try {
      await expect(upload(args)).rejects.toThrow(/changed|expired/)
      expect(new TextDecoder().decode(remote.get('/home/user/workspace/same.txt'))).toEqual('remote version')
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('rejects paths outside the conflict list and spends the scan on failure', async () => {
    const { upload } = createHarness()
    const id = (await upload({})).scan_id
    await expect(upload({ overwrite_scan_id: id, overwrite_paths: ['new.txt'] })).rejects.toThrow(/exact/)
    await expect(upload({ overwrite_scan_id: id, overwrite_paths: ['same.txt'] })).rejects.toThrow(/invalid/)
  })

  it('filters traversal, symlinks and private files before reading', async () => {
    const { upload, ctx } = createHarness()
    ctx.fs.listDir = async () => ['../escape', '/outside', 'link', '.env', '.env.dev', 'id_rsa', 'server.key']
      .map(name => ({ name, type: 'file' }))
    ctx.fs.lstat = async () => ({ type: 'symlink', version: 'v1' })
    const probe = vi.spyOn(ctx.fs, 'lstat')
    const read = vi.spyOn(ctx.fs, 'readBytes')
    expect(await upload({})).toMatchObject({ status: 'uploaded', uploaded: 0 })
    expect(probe).toHaveBeenCalledTimes(1)
    expect(read).not.toHaveBeenCalled()
  })
})

const MiB = 1024 ** 2
const target = '/home/user/workspace/new.txt'

describe('verified workspace transfers', () => {
  it.each([0, 23, 32 * MiB - 1, 32 * MiB, 32 * MiB + 1, 40 * MiB, 64 * MiB])('reassembles %i exact bytes within the request limit', async size => {
    const { local, remote, upload, sandbox, panel } = createHarness()
    const bytes = Buffer.alloc(size + 2, 255).subarray(1, size + 1)
    for (let offset = 0; offset < size; offset += MiB) bytes[offset] = offset / MiB
    local.set('/workspace/new.txt', bytes)
    const write = vi.spyOn(sandbox.files, 'write')
    const progress = vi.spyOn(panel, 'uploadProgress')
    const report = await upload({})
    expect(report).toMatchObject({ uploaded_bytes: size, uploaded_paths: ['new.txt'], cleanup_failed_paths: [] })
    expect(bytes.equals(remote.get(target)!)).toBe(true)
    expect(remote.size).toBe(2)
    expect(write.mock.calls).toHaveLength(Math.max(1, Math.ceil(size / (8 * MiB))))
    for (const [path, data] of write.mock.calls) {
      expect(path).not.toBe(target)
      expect((data as ArrayBuffer).byteLength).toBeLessThanOrEqual(8 * MiB)
    }
    if (size === 40 * MiB) {
      const updates = progress.mock.calls.map(([, , state]) => state)
      expect(updates.map(item => item.confirmed / MiB)).toEqual([0, 8, 16, 24, 32, 40, 40, 40, 40])
      expect(updates.slice(-3).map(item => item.phase)).toEqual(['merge', 'verify', 'commit'])
    }
  })

  it('rejects an oversized file before remote writes', async () => {
    const { local, upload, sandbox } = createHarness()
    local.set('/workspace/new.txt', new Uint8Array(64 * MiB + 1))
    const write = vi.spyOn(sandbox.files, 'write')
    await expect(upload({})).rejects.toThrow(/new.txt.*64 MiB/)
    expect(write).not.toHaveBeenCalled()
  })

  it('preserves previous work on chunk failure, consumes confirmation and rechecks the retry', async () => {
    const { local, remote, upload, sandbox, panel } = createHarness()
    const bytes = Buffer.alloc(40 * MiB, 17)
    local.set('/workspace/new.txt', bytes)
    remote.set(target, Buffer.from('original'))
    const args = { overwrite_scan_id: (await upload({})).scan_id, overwrite_paths: ['same.txt', 'new.txt'] }
    const write = sandbox.files.write
    vi.spyOn(sandbox.files, 'write').mockImplementation(async (path, data) => {
      await write(path, data)
      if (path.endsWith('.4')) throw new Error('private connection details')
    })
    const result = await upload(args)
    expect(result).toMatchObject({
      status: 'failed', uploaded_paths: ['same.txt'], failed_path: 'new.txt', failed_phase: 'transfer',
      failed_chunk: 4, confirmed_bytes: 24 * MiB, total_bytes: 40 * MiB, cleanup_failed_paths: [],
    })
    expect(JSON.stringify(result)).not.toContain('private')
    expect(panel.snapshot('session-test').activities[0].status).toBe('failed')
    expect(remote.size).toBe(2)
    expect(Buffer.from(remote.get(target)!).toString()).toBe('original')
    await expect(upload(args)).rejects.toThrow(/invalid/)
    sandbox.files.write = write
    const retry = { overwrite_scan_id: (await upload({})).scan_id, overwrite_paths: ['new.txt'] }
    remote.set(target, Buffer.from('external change'))
    await expect(upload(retry)).rejects.toThrow(/changed/)
    retry.overwrite_scan_id = (await upload({})).scan_id
    expect(await upload(retry)).toMatchObject({ status: 'uploaded', uploaded_bytes: 40 * MiB })
    expect(bytes.equals(remote.get(target)!)).toBe(true)
    expect(remote.size).toBe(2)
  })

  it.each(['corruption', 'late conflict', 'cancel', 'merge', 'cleanup'])('leaves the destination intact after %s', async failure => {
    const { local, remote, upload, sandbox, controller } = createHarness()
    local.set('/workspace/new.txt', Buffer.alloc(9 * MiB))
    const merge = sandbox.commands.run
    sandbox.commands.run = async (command, options) => {
      if (failure === 'merge') return { exitCode: 1 }
      const result = await merge(command, options)
      if (failure === 'late conflict') remote.set(target, Buffer.from('concurrent'))
      else if (failure === 'cancel') controller.abort()
      else remote.get(options.cwd + '/' + command.split(' > ')[1])![0] = 42
      return result
    }
    if (failure === 'cleanup') vi.spyOn(sandbox.files, 'remove').mockRejectedValueOnce(new Error('offline'))
    const result = await upload({})
    expect(result).toMatchObject({ status: 'failed', uploaded: 0, cleanup_failed_paths: failure === 'cleanup' ? ['new.txt'] : [] })
    if (failure === 'late conflict') expect(remote.get(target)).toEqual(Buffer.from('concurrent'))
    else expect(remote.has(target)).toBe(false)
    expect([...remote.keys()].filter(path => path.includes('.dsh-upload-'))).toHaveLength(failure === 'cleanup' ? 1 : 0)
  })

  it.each([true, false])('adapts custom uploads when the server rejects a large request: %s', async limited => {
    const { local, remote, upload, sandbox } = createHarness()
    sandbox.sandboxDomain = 'custom.example'
    const bytes = Buffer.alloc(9 * MiB, 42)
    local.set('/workspace/new.txt', bytes)
    const write = vi.spyOn(sandbox.files, 'write')
    if (limited) write.mockRejectedValueOnce(new Error('413: EntityTooLarge'))
    expect(await upload({})).toMatchObject({ uploaded: 1 })
    expect(write).toHaveBeenCalledTimes(limited ? 3 : 1)
    expect(bytes.equals(remote.get(target)!)).toBe(true)
  })
})
