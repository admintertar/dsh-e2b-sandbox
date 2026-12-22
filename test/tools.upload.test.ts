import { PanelState, type PanelActivity } from '../src/panel.js'
import { describe, expect, it, vi } from 'vitest'
import { FileType } from 'e2b'
import { registerTools } from '../src/tools.js'

function createHarness(options: { local?: Map<string, Uint8Array>, remote?: Map<string, Uint8Array>, failWriteAt?: number, failCleanup?: boolean, failAssembly?: boolean, corruptAssembly?: boolean, corruptAssemblyAt?: number, afterWrite?: (controller: AbortController) => void, switchWorkspaceAfterTargetRead?: number, targetDirectoryBeforeReplace?: boolean } = {}) {
  const local = options.local ?? new Map([
    ['/workspace/same.txt', new TextEncoder().encode('local version')],
    ['/workspace/new.txt', new TextEncoder().encode('new file')],
  ])
  const remote = options.remote ?? new Map([['/home/user/workspace/same.txt', new TextEncoder().encode('remote version')]])
  const remoteDirs = new Set(['/home', '/home/user', '/home/user/workspace'])
  const root = { displayPath: '/workspace', targetKey: 'workspace-root' }
  const toolDefinitions = new Map<string, { execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }>()
  const controller = new AbortController()
  let writeCount = 0
  let assemblyCount = 0
  let targetReadCount = 0
  let currentWorkspace = '/workspace'
  const writeSizes: number[] = []
  let sandbox = {
    sandboxId: 'sandbox-test',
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
        if (path === '/home/user/workspace/same.txt') {
          targetReadCount += 1
          if (targetReadCount === options.switchWorkspaceAfterTargetRead) currentWorkspace = '/another-workspace'
        }
        return new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(content); controller.close() } })
      },
      async write(path: string, data: ArrayBuffer | string) {
        writeCount += 1
        writeSizes.push(typeof data === 'string' ? new TextEncoder().encode(data).byteLength : data.byteLength)
        if (writeCount === options.failWriteAt) throw new Error('injected chunk failure')
        remote.set(path, typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data))
        options.afterWrite?.(controller)
      },
      async remove(path: string) {
        if (options.failCleanup) throw new Error('injected cleanup failure')
        remote.delete(path)
        remoteDirs.delete(path)
      },
      async makeDir(path: string) { remoteDirs.add(path); return true },
    },
    commands: {
      async run(command: string) {
        const paths = [...command.matchAll(/'([^']+)'/gu)].map(match => match[1])
        if (command.startsWith('cat --')) {
          assemblyCount += 1
          if (options.failAssembly) throw new Error('injected assembly failure')
          const destination = paths.at(-1) as string
          const contents = paths.slice(0, -1).map(path => remote.get(path) ?? new Uint8Array())
          const length = contents.reduce((total, bytes) => total + bytes.byteLength, 0)
          const assembled = new Uint8Array(length)
          let offset = 0
          for (const content of contents) { assembled.set(content, offset); offset += content.byteLength }
          if ((options.corruptAssembly || options.corruptAssemblyAt === assemblyCount) && assembled.byteLength) assembled[0] ^= 1
          remote.set(destination, assembled)
          return { exitCode: 0 }
        }
        if (command.startsWith(': >')) { remote.set(paths[0], new Uint8Array()); return { exitCode: 0 } }
        if (command.startsWith('mv -fT --')) {
          const [source, destination] = paths
          const content = remote.get(source)
          if (!content) throw new Error('missing temporary source')
          if (options.targetDirectoryBeforeReplace) {
            remote.delete(destination)
            remoteDirs.add(destination)
          }
          if (remoteDirs.has(destination)) throw new Error('destination is a directory')
          remote.set(destination, content)
          remote.delete(source)
          return { exitCode: 0 }
        }
        if (command.startsWith('mv -f --')) {
          const [source, destination] = paths
          const content = remote.get(source)
          if (!content) throw new Error('missing temporary source')
          if (options.targetDirectoryBeforeReplace) {
            remote.delete(destination)
            remoteDirs.add(destination)
            remote.set(destination + '/' + source.slice(source.lastIndexOf('/') + 1), content)
            remote.delete(source)
            return { exitCode: 0 }
          }
          remote.set(destination, content)
          remote.delete(source)
          return { exitCode: 0 }
        }
        throw new Error('unsupported test command')
      },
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
      get() { return currentWorkspace },
      host(): { id: string; cwd: string } | undefined { return undefined },
    },
    fs: {
      async resolve(path: string) { return path === '/workspace' ? root : { displayPath: path, targetKey: path } },
      async stat(target: { displayPath: string }) {
        if (target.displayPath === '/workspace') return { type: 'directory', version: 'root-v1' }
        const bytes = local.get(target.displayPath)
        return bytes === undefined ? undefined : { type: 'file', version: 'local-v1', size: bytes.byteLength }
      },
      async listDir() { return [...local.keys()].map(path => ({ name: path.slice(path.lastIndexOf('/') + 1), type: 'file' })) },
      async lstat(path: string) { return { type: 'file', version: 'local-v1' } },
      contains() { return true },
      async readBytes(target: { displayPath: string }) {
        const bytes = local.get(target.displayPath)
        if (bytes === undefined) throw new Error(`missing local file ${target.displayPath}`)
        return bytes
      },
    },
  }
  const runtime = {
    panel: new PanelState(),
    async selected() { return sandbox },
    async withSelected(_agent: unknown, _signal: AbortSignal, request: (selected: typeof sandbox) => Promise<unknown>) {
      return request(sandbox)
    },
  }
  registerTools(ctx as never, runtime as never)
  const agent = { session: { id: 'session-test' } }
  runtime.panel.select(agent.session.id, {
    sandboxId: sandbox.sandboxId, selectionId: 'initial', templateId: 'base',
    provider: 'aliyun', state: 'running', endAt: '2029-01-01T00:00:00Z',
  })
  let call = 0
  return {
    remote, remoteDirs, local, ctx, agent, sandbox, writeSizes, panel: runtime.panel,
    activity: () => runtime.panel.snapshot(agent.session.id).activities[0],
    reconnect() { sandbox = { ...sandbox } },
    async upload(args: Record<string, unknown>) {
      const tool = toolDefinitions.get('e2b_upload_workspace')
      if (tool === undefined) throw new Error('workspace upload tool was not registered')
      return await tool.execute(args, { agent, callId: 'upload-' + ++call, signal: controller.signal } as never) as Record<string, unknown>
    },
    cancel() { controller.abort() },
  }
}

describe('E2B workspace upload duplicate confirmation', () => {
  it.each([1, 32 * 1024 * 1024 - 1, 32 * 1024 * 1024, 40 * 1024 * 1024, 64 * 1024 * 1024])('transfers files of %i bytes in bounded chunks with exact bytes', async size => {
    const bytes = new Uint8Array(size)
    for (let index = 0; index < bytes.byteLength; index += 997) bytes[index] = index % 251
    const harness = createHarness({ local: new Map([['/workspace/data.bin', bytes]]), remote: new Map() })

    const result = await harness.upload({})

    expect(result).toMatchObject({ status: 'uploaded', uploaded_paths: ['data.bin'], confirmed_bytes: bytes.byteLength })
    expect(equalBytes(harness.remote.get('/home/user/workspace/data.bin'), bytes)).toBe(true)
    expect(harness.writeSizes.every(size => size <= 8 * 1024 * 1024)).toBe(true)
    expect([...harness.remote.keys()].filter(path => path.includes('.dsh-upload-'))).toEqual([])
  })

  it('rejects files above 64 MiB before writing remote bytes', async () => {
    const bytes = new Uint8Array(64 * 1024 * 1024 + 1)
    const harness = createHarness({ local: new Map([['/workspace/too-large.bin', bytes]]), remote: new Map() })

    await expect(harness.upload({})).rejects.toThrow(/file exceeds the workspace upload file limit/)

    expect(harness.writeSizes).toEqual([])
    expect(harness.remote.size).toBe(0)
    expect(harness.activity()).toMatchObject({ status: 'failed', upload: { stage: 'scan', confirmedBytes: 0 } })
  })

  it('publishes acknowledged chunks, assembly and verification for new files and confirmed overwrites', async () => {
    const chunk = 8 * 1024 * 1024
    const bytes = new Uint8Array(chunk + 7)
    const harness = createHarness({ local: new Map([['/workspace/data.bin', bytes]]), remote: new Map() })
    const frames: PanelActivity[] = []
    const off = harness.panel.subscribe(harness.agent.session.id, () => frames.push(harness.activity()))
    await harness.upload({})
    const scan = await harness.upload({})
    await harness.upload({ overwrite_scan_id: scan.scan_id, overwrite_paths: ['data.bin'] })
    off()

    for (const id of ['upload-1', 'upload-3']) {
      const updates = frames.filter(item => item.id === id && item.status === 'running').map(item => item.upload!)
      expect(updates.filter(item => item.stage === 'chunks').map(item => item.confirmedBytes)).toEqual([0, chunk, chunk + 7])
      expect(updates.map(item => item.stage)).toEqual(expect.arrayContaining(['assemble', 'verify', 'recheck', 'replace', 'cleanup']))
      expect(updates.find(item => item.stage === 'verify')).toMatchObject({
        fileIndex: 1, fileCount: 1, fileConfirmedBytes: bytes.length, fileBytes: bytes.length, uploaded: 0,
      })
    }
    expect(harness.activity()).toMatchObject({ status: 'done', upload: { confirmedBytes: bytes.length, uploaded: 1 } })
    expect(JSON.stringify(frames)).not.toContain('data.bin')
    expect(JSON.stringify(frames)).not.toContain(scan.scan_id)
  })

  it('keeps an overwrite running until cleanup and retains confirmed bytes after a stop request', async () => {
    const chunk = 8 * 1024 * 1024
    const original = new TextEncoder().encode('old remote')
    const harness = createHarness({
      local: new Map([['/workspace/same.txt', new Uint8Array(chunk + 7)]]),
      remote: new Map([['/home/user/workspace/same.txt', original]]),
    })
    const scan = await harness.upload({})
    const remove = harness.sandbox.files.remove
    let duringCleanup: PanelActivity | undefined
    vi.spyOn(harness.sandbox.files, 'remove').mockImplementation(async path => {
      duringCleanup = harness.activity()
      await remove(path)
    })
    const off = harness.panel.subscribe(harness.agent.session.id, () => {
      const { upload } = harness.activity()
      if (upload?.confirmedBytes === chunk && !upload.cancelRequested) harness.cancel()
    })
    const result = await harness.upload({ overwrite_scan_id: scan.scan_id, overwrite_paths: ['same.txt'] })
    off()

    expect(duringCleanup).toMatchObject({ status: 'running', upload: { stage: 'cleanup', cancelRequested: true, confirmedBytes: chunk } })
    expect(harness.activity()).toMatchObject({
      status: 'canceled', upload: { confirmedBytes: chunk, uploaded: 0, failed: 0, canceled: 1, cleanupFailed: 0, failureStage: 'chunks' },
    })
    expect(result).toMatchObject({ status: 'partial', confirmed_bytes: chunk, failed_files: [{ status: 'cancelled' }] })
    expect(harness.remote).toEqual(new Map([['/home/user/workspace/same.txt', original]]))
  })

  it('keeps the completed replacement visible when stop arrives during cleanup', async () => {
    const bytes = new TextEncoder().encode('complete')
    const harness = createHarness({ local: new Map([['/workspace/file.txt', bytes]]), remote: new Map() })
    const off = harness.panel.subscribe(harness.agent.session.id, () => {
      if (harness.activity().upload?.stage === 'cleanup') harness.cancel()
    })
    const result = await harness.upload({})
    off()
    expect(result).toMatchObject({ status: 'uploaded', uploaded: 1 })
    expect(harness.activity()).toMatchObject({
      status: 'done', upload: { cancelRequested: true, uploaded: 1, canceled: 0, confirmedBytes: bytes.length },
    })
    expect(harness.remote).toEqual(new Map([['/home/user/workspace/file.txt', bytes]]))
  })

  it('reports acknowledged chunk bytes and preserves an existing target after a chunk failure', async () => {
    const original = new TextEncoder().encode('old remote')
    const content = new Uint8Array(17 * 1024 * 1024)
    const harness = createHarness({
      local: new Map([['/workspace/same.txt', content]]),
      remote: new Map([['/home/user/workspace/same.txt', original]]),
      failWriteAt: 2,
    })
    const scan = await harness.upload({})

    const result = await harness.upload({ overwrite_scan_id: scan.scan_id, overwrite_paths: ['same.txt'] })

    expect(result).toMatchObject({ status: 'partial', uploaded: 0, confirmed_bytes: 8 * 1024 * 1024 })
    expect(result.failed_files).toMatchObject([{ path: 'same.txt', status: 'failed', stage: 'chunks' }])
    expect(harness.activity()).toMatchObject({ status: 'failed', upload: { failureStage: 'chunks', failed: 1, confirmedBytes: 8 * 1024 * 1024 } })
    expect(harness.remote.get('/home/user/workspace/same.txt')).toEqual(original)
    expect([...harness.remote.keys()].filter(path => path.includes('.dsh-upload-'))).toEqual([])
  })

  it('requires a new scan after failure and rechecks the conflict before retrying', async () => {
    const original = new TextEncoder().encode('old remote')
    const content = new Uint8Array(17 * 1024 * 1024)
    const harness = createHarness({
      local: new Map([['/workspace/same.txt', content]]),
      remote: new Map([['/home/user/workspace/same.txt', original]]), failWriteAt: 2,
    })
    const firstScan = await harness.upload({})
    const failed = await harness.upload({ overwrite_scan_id: firstScan.scan_id, overwrite_paths: ['same.txt'] })

    expect(failed.status).toBe('partial')
    await expect(harness.upload({ overwrite_scan_id: firstScan.scan_id, overwrite_paths: ['same.txt'] })).rejects.toThrow(/invalid/)
    const retryScan = await harness.upload({})
    expect(retryScan.conflicts).toEqual(['same.txt'])
    const retried = await harness.upload({ overwrite_scan_id: retryScan.scan_id, overwrite_paths: ['same.txt'] })

    expect(retried).toMatchObject({ status: 'uploaded', uploaded_paths: ['same.txt'] })
    expect(equalBytes(harness.remote.get('/home/user/workspace/same.txt'), content)).toBe(true)
  })

  it('returns cancelled partial progress and removes staged chunks when aborted between chunks', async () => {
    let cancelled = false
    const content = new Uint8Array(17 * 1024 * 1024)
    const harness = createHarness({
      local: new Map([['/workspace/new.bin', content]]), remote: new Map(),
      afterWrite: controller => { if (!cancelled) { cancelled = true; controller.abort() } },
    })

    const result = await harness.upload({})

    expect(result).toMatchObject({ status: 'partial', confirmed_bytes: 8 * 1024 * 1024 })
    expect(result.failed_files).toMatchObject([{ path: 'new.bin', status: 'cancelled', stage: 'chunks' }])
    expect(harness.remote.has('/home/user/workspace/new.bin')).toBe(false)
    expect([...harness.remote.keys()].filter(path => path.includes('.dsh-upload-'))).toEqual([])
  })

  it('reports earlier completed files when a later file is cancelled', async () => {
    let writes = 0
    const first = new TextEncoder().encode('complete')
    const second = new Uint8Array(17 * 1024 * 1024)
    const harness = createHarness({
      local: new Map([['/workspace/first.txt', first], ['/workspace/second.bin', second]]), remote: new Map(),
      afterWrite: controller => { writes += 1; if (writes === 2) controller.abort() },
    })

    const result = await harness.upload({})

    expect(result).toMatchObject({ status: 'partial', uploaded: 1, uploaded_paths: ['first.txt'], confirmed_bytes: first.byteLength + 8 * 1024 * 1024 })
    expect(result.failed_files).toMatchObject([{ path: 'second.bin', status: 'cancelled', stage: 'chunks' }])
    expect(harness.activity()).toMatchObject({ status: 'canceled', upload: {
      fileIndex: 2, fileCount: 2, uploaded: 1, canceled: 1, fileConfirmedBytes: 8 * 1024 * 1024, confirmedBytes: result.confirmed_bytes,
    } })
    expect(equalBytes(harness.remote.get('/home/user/workspace/first.txt'), first)).toBe(true)
    expect(harness.remote.has('/home/user/workspace/second.bin')).toBe(false)
  })

  it('reports cleanup failures without changing the original target', async () => {
    const original = new TextEncoder().encode('old remote')
    const harness = createHarness({
      local: new Map([['/workspace/same.txt', new Uint8Array(17 * 1024 * 1024)]]),
      remote: new Map([['/home/user/workspace/same.txt', original]]), failWriteAt: 2, failCleanup: true,
    })
    const scan = await harness.upload({})
    const result = await harness.upload({ overwrite_scan_id: scan.scan_id, overwrite_paths: ['same.txt'] })

    expect(result).toMatchObject({ status: 'partial', uploaded: 0, confirmed_bytes: 8 * 1024 * 1024 })
    expect(result.failed_files).toEqual(expect.arrayContaining([expect.objectContaining({ status: 'cleanup_failed' })]))
    expect(harness.activity()).toMatchObject({ status: 'failed', upload: { failed: 1, cleanupFailed: 1, failureStage: 'chunks' } })
    expect(harness.remote.get('/home/user/workspace/same.txt')).toEqual(original)
  })

  it('rechecks the selected workspace after the final remote fingerprint read', async () => {
    const original = new TextEncoder().encode('old remote')
    const harness = createHarness({
      local: new Map([['/workspace/same.txt', new TextEncoder().encode('new local')]]),
      remote: new Map([['/home/user/workspace/same.txt', original]]),
      switchWorkspaceAfterTargetRead: 4,
    })
    const scan = await harness.upload({})

    const result = await harness.upload({ overwrite_scan_id: scan.scan_id, overwrite_paths: ['same.txt'] })

    expect(result).toMatchObject({ status: 'partial', failed_files: [{ path: 'same.txt', status: 'failed', stage: 'recheck' }] })
    expect(harness.remote.get('/home/user/workspace/same.txt')).toEqual(original)
    expect([...harness.remote.keys()].filter(path => path.includes('.dsh-upload-'))).toEqual([])
  })

  it('does not move an assembled file into a directory created before replacement', async () => {
    const original = new TextEncoder().encode('old remote')
    const targetPath = '/home/user/workspace/same.txt'
    const harness = createHarness({
      local: new Map([['/workspace/same.txt', new TextEncoder().encode('new local')]]),
      remote: new Map([[targetPath, original]]),
      targetDirectoryBeforeReplace: true,
    })
    const scan = await harness.upload({})

    const result = await harness.upload({ overwrite_scan_id: scan.scan_id, overwrite_paths: ['same.txt'] })

    expect(result).toMatchObject({ status: 'partial', failed_files: [{ path: 'same.txt', status: 'failed', stage: 'replace' }] })
    expect(harness.remoteDirs.has(targetPath)).toBe(true)
    expect([...harness.remote.keys()].some(path => path.startsWith(targetPath + '/'))).toBe(false)
    expect([...harness.remote.keys()].filter(path => path.includes('.dsh-upload-'))).toEqual([])
  })

  it.each(['assembly', 'verification'])('keeps the old target after %s failure', async failure => {
    const original = new TextEncoder().encode('old remote')
    const content = new Uint8Array(2 * 1024 * 1024)
    const harness = createHarness({
      local: new Map([['/workspace/same.txt', content]]),
      remote: new Map([['/home/user/workspace/same.txt', original]]),
      failAssembly: failure === 'assembly', corruptAssembly: failure === 'verification',
    })
    const scan = await harness.upload({})
    const result = await harness.upload({ overwrite_scan_id: scan.scan_id, overwrite_paths: ['same.txt'] })

    expect(result).toMatchObject({ status: 'partial', failed_files: [{ path: 'same.txt', stage: failure === 'assembly' ? 'assemble' : 'verify' }] })
    expect(harness.remote.get('/home/user/workspace/same.txt')).toEqual(original)
    expect([...harness.remote.keys()].filter(path => path.includes('.dsh-upload-'))).toEqual([])
  })

  it('reports an earlier replacement when a later file fails verification and requires a new scan to retry', async () => {
    const completed = new TextEncoder().encode('new completed file')
    const replacement = new Uint8Array(9 * 1024 * 1024)
    const originalCompleted = new TextEncoder().encode('old completed file')
    const originalTarget = new TextEncoder().encode('original target')
    const harness = createHarness({
      local: new Map([['/workspace/00-completed.txt', completed], ['/workspace/cancel-target.bin', replacement]]),
      remote: new Map([
        ['/home/user/workspace/00-completed.txt', originalCompleted],
        ['/home/user/workspace/cancel-target.bin', originalTarget],
      ]),
      corruptAssemblyAt: 2,
    })
    const firstScan = await harness.upload({})

    const failed = await harness.upload({
      overwrite_scan_id: firstScan.scan_id,
      overwrite_paths: ['00-completed.txt', 'cancel-target.bin'],
    })

    expect(failed).toMatchObject({
      status: 'partial', uploaded_paths: ['00-completed.txt'], confirmed_bytes: completed.byteLength + replacement.byteLength,
      failed_files: [{ path: 'cancel-target.bin', status: 'failed', stage: 'verify' }],
    })
    expect(harness.remote.get('/home/user/workspace/00-completed.txt')).toEqual(completed)
    expect(harness.remote.get('/home/user/workspace/cancel-target.bin')).toEqual(originalTarget)
    expect([...harness.remote.keys()].filter(path => path.includes('.dsh-upload-'))).toEqual([])

    await expect(harness.upload({ overwrite_scan_id: firstScan.scan_id, overwrite_paths: ['cancel-target.bin'] })).rejects.toThrow(/invalid/)
    const retryScan = await harness.upload({})
    expect(retryScan.unchanged_paths).toEqual(['00-completed.txt'])
    expect(retryScan.conflicts).toEqual(['cancel-target.bin'])
    const retried = await harness.upload({ overwrite_scan_id: retryScan.scan_id, overwrite_paths: ['cancel-target.bin'] })

    expect(retried).toMatchObject({ status: 'uploaded', uploaded_paths: ['cancel-target.bin'] })
    expect(equalBytes(harness.remote.get('/home/user/workspace/cancel-target.bin'), replacement)).toBe(true)
  })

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

function equalBytes(left: Uint8Array | undefined, right: Uint8Array): boolean {
  if (left === undefined || left.byteLength !== right.byteLength) return false
  const blockBytes = 1024 * 1024
  for (let offset = 0; offset < right.byteLength; offset += blockBytes) {
    const end = Math.min(offset + blockBytes, right.byteLength)
    if (Buffer.compare(left.subarray(offset, end), right.subarray(offset, end)) !== 0) return false
  }
  return true
}
