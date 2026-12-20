import { describe, expect, it } from 'vitest'
import { artifactPaths } from '../src/code-interpreter/artifacts.js'
import { codeIssue } from '../src/code-interpreter/errors.js'
import { CodeInterpreterService } from '../src/code-interpreter/service.js'
import type { CodeAccess, CodeTarget } from '../src/code-interpreter/types.js'
import type { Sandbox } from '@e2b/code-interpreter'

function harness() {
  const contexts = new Map<string, { id: string; language: string; cwd: string; variables: Set<string> }>()
  const files = new Map<string, Uint8Array>()
  let sandboxId = 'sandbox-a'
  let connection = 'endpoint'
  const fake = { files: {
    async makeDir() {},
    async exists() { return true },
    async getInfo(path: string) {
      if (['/home', '/home/user', '/home/user/workspace'].includes(path)) return { type: 'dir', size: 0 }
      const data = files.get(path)
      if (data) return { type: 'file', size: data.length }
      throw new Error('404 file not found')
    },
    async write(path: string, data: ArrayBuffer) { const bytes = new Uint8Array(data); files.set(path, bytes); return { size: bytes.length } },
  } } as unknown as CodeAccess['sandbox']
  const resolver = async (sessionId: string, _signal: AbortSignal, target?: CodeTarget): Promise<CodeAccess> => {
    const selectionId = sessionId + ':' + sandboxId
    if (target && (target.sandboxId !== sandboxId || target.selectionId !== selectionId)) throw new Error('Sandbox selection changed.')
    return {
      sessionId, sandboxId, selectionId, templateId: 'code-interpreter-v1', connection, sandbox: fake,
      async assert() {}, redact: error => error instanceof Error ? error : new Error(String(error)),
      async connect() {
        const client = {
          async createCodeContext(options: { language?: string; cwd?: string }) {
            const context = { id: 'sdk-' + String(contexts.size), language: options.language ?? 'python', cwd: options.cwd ?? '/home/user', variables: new Set<string>() }
            contexts.set(context.id, context)
            return context
          },
          async listCodeContexts() { return [...contexts.values()] },
          async restartCodeContext(context: { id: string }) { contexts.get(context.id)?.variables.clear() },
          async removeCodeContext(context: { id: string }) { contexts.delete(context.id) },
          async runCode(code: string, options: { context: { id: string }; onStdout?: (value: { line: string }) => unknown; onResult?: (value: { text: string; json: string; data: Record<string, unknown>; png?: string; formats: () => string[] }) => unknown; onError?: (value: { name: string; value: string; traceback: string }) => unknown }) {
            const context = contexts.get(options.context.id)!
            if (code === 'assign') context.variables.add('total')
            else if (code === 'read' && !context.variables.has('total')) await options.onError?.({ name: 'NameError', value: 'total is not defined', traceback: 'NameError traceback' })
            else await options.onStdout?.({ line: 'total=7\n' })
            if (code === 'read' && context.variables.has('total')) await options.onResult?.({ text: '7', json: '7', data: { total: 7 }, formats: () => ['text/plain', 'application/json'] })
            const chart = { text: 'chart', json: 'null', data: {}, png: Buffer.from('image-bytes').toString('base64'), formats: () => ['image/png'] }
            if (code === 'chart') await options.onResult?.(chart)
            return { logs: { stdout: [], stderr: [] }, results: code === 'chart' ? [chart] : [], error: undefined }
          },
        }
        return client as unknown as Sandbox
      },
    }
  }
  return { service: new CodeInterpreterService(resolver), contexts, files, setSandbox(id: string) { sandboxId = id }, setConnection(id: string) { connection = id } }
}

describe('code interpreter context ownership and execution', () => {
  it('retains variables for the explicit context and clears them on restart', async () => {
    const { service, contexts } = harness()
    const target = { sandboxId: 'sandbox-a', selectionId: 'session-a:sandbox-a' }
    const created = await service.manage('session-a', { ...target, action: 'create', name: 'analysis', language: 'python' }, new AbortController().signal)
    const id = created.contexts[0].id
    await service.run('session-a', target, id, 'assign', 'exec-1', [], new AbortController().signal)
    const result = await service.run('session-a', target, id, 'read', 'exec-2', [], new AbortController().signal)
    expect(result.results[0].data).toEqual({ total: 7 })
    await service.manage('session-a', { ...target, action: 'restart', contextId: id }, new AbortController().signal)
    const failed = await service.run('session-a', target, id, 'read', 'exec-3', [], new AbortController().signal)
    expect(failed.error?.kind).toBe('execution')
    expect(contexts.size).toBe(1)
    expect(service.state.snapshot('session-a', { ...target, templateId: 'code-interpreter-v1' }, service.state.scope('session-a', 'endpoint', 'sandbox-a')).contexts[0].status).toBe('ready')
    service.dispose()
  })

  it('isolates sessions and sandboxes and rejects stale selections', async () => {
    const { service, setSandbox } = harness()
    const first = { sandboxId: 'sandbox-a', selectionId: 'session-a:sandbox-a' }
    await service.manage('session-a', { ...first, action: 'create', name: 'one', language: 'javascript' }, new AbortController().signal)
    await expect(service.manage('session-b', { ...first, action: 'refresh' }, new AbortController().signal)).rejects.toThrow('Sandbox selection changed')
    setSandbox('sandbox-b')
    const second = { sandboxId: 'sandbox-b', selectionId: 'session-a:sandbox-b' }
    await service.manage('session-a', { ...second, action: 'create', name: 'two', language: 'typescript' }, new AbortController().signal)
    expect(service.state.snapshot('session-a', { ...first, templateId: 'code-interpreter-v1' }, service.state.scope('session-a', 'endpoint', 'sandbox-a')).contexts).toHaveLength(1)
    expect(service.state.snapshot('session-a', { ...second, templateId: 'code-interpreter-v1' }, service.state.scope('session-a', 'endpoint', 'sandbox-b')).contexts).toHaveLength(1)
    service.dispose()
  })

  it('rebuilds the current session context list from SDK contexts after Host state is cleared', async () => {
    const { service, contexts } = harness()
    const target = { sandboxId: 'sandbox-a', selectionId: 'session-a:sandbox-a' }
    const created = await service.manage('session-a', { ...target, action: 'create', name: 'analysis', language: 'python' }, new AbortController().signal)
    const prior = created.contexts[0].id
    const other = { sandboxId: 'sandbox-a', selectionId: 'session-b:sandbox-a' }
    await service.manage('session-b', { ...other, action: 'create', name: 'private', language: 'javascript' }, new AbortController().signal)
    service.forget('session-a')
    const refreshed = await service.manage('session-a', { ...target, action: 'refresh' }, new AbortController().signal)
    expect(refreshed.contexts).toHaveLength(1)
    expect(refreshed.contexts[0].language).toBe('python')
    expect(refreshed.contexts[0].id).not.toBe(prior)
    expect(contexts.size).toBe(2)
    expect(service.state.snapshot('session-b', { ...other, templateId: 'code-interpreter-v1' }, service.state.scope('session-b', 'endpoint', 'sandbox-a')).contexts[0].name).toBe('private')
    service.dispose()
  })

  it('rejects foreign context IDs across sessions, sandboxes and connections', async () => {
    const { service, setSandbox, setConnection } = harness()
    const target = { sandboxId: 'sandbox-a', selectionId: 'session-a:sandbox-a' }
    const created = await service.manage('session-a', { ...target, action: 'create', name: 'private', language: 'python' }, new AbortController().signal)
    const id = created.contexts[0].id
    const run = (session: string, current = target) => service.run(session, current, id, 'read', 'foreign', [], new AbortController().signal)
    await expect(run('session-b', { sandboxId: 'sandbox-a', selectionId: 'session-b:sandbox-a' })).rejects.toThrow('does not belong')
    setSandbox('sandbox-b')
    await expect(run('session-a', { sandboxId: 'sandbox-b', selectionId: 'session-a:sandbox-b' })).rejects.toThrow('does not belong')
    setSandbox('sandbox-a')
    setConnection('other-endpoint')
    await expect(run('session-a')).rejects.toThrow('does not belong')
    setConnection('endpoint')
    expect((await run('session-a')).contextId).toBe(id)
    service.dispose()
  })

  it('releases only the selected context and rejects reuse of its ID', async () => {
    const { service, contexts } = harness()
    const target = { sandboxId: 'sandbox-a', selectionId: 'session-a:sandbox-a' }
    const signal = new AbortController().signal
    const first = await service.manage('session-a', { ...target, action: 'create', name: 'first', language: 'python' }, signal)
    const second = await service.manage('session-a', { ...target, action: 'create', name: 'second', language: 'typescript' }, signal)
    const id = first.contexts[0].id
    const remaining = await service.manage('session-a', { ...target, action: 'release', contextId: id }, signal)
    expect(remaining.contexts.map(item => item.name)).toEqual(['second'])
    expect(contexts.size).toBe(1)
    await expect(service.run('session-a', target, id, 'read', 'released', [], signal)).rejects.toThrow('does not belong')
    expect((await service.run('session-a', target, second.contexts[1].id, 'assign', 'kept', [], signal)).status).toBe('done')
    service.dispose()
  })

  it('validates artifacts and provides actionable language hints', () => {
    expect(artifactPaths(['/home/user/workspace/chart.png'])).toEqual(['/home/user/workspace/chart.png'])
    expect(() => artifactPaths(['/home/user/workspace/../chart.png'])).toThrow()
    expect(() => artifactPaths(['/tmp/chart.png'])).toThrow()
    expect(codeIssue(new Error('kernel not found for language typescript')).kind).toBe('language')
    expect(codeIssue(new Error('404 code interpreter unavailable')).hint).toContain('code-interpreter-v1')
  })

  it('saves chart images to a retrievable workspace file', async () => {
    const { service, files } = harness()
    const target = { sandboxId: 'sandbox-a', selectionId: 'session-a:sandbox-a' }
    const created = await service.manage('session-a', { ...target, action: 'create', name: 'charts', language: 'python' }, new AbortController().signal)
    const result = await service.run('session-a', target, created.contexts[0].id, 'chart', 'exec-chart', [], new AbortController().signal)
    expect(result.artifacts).toHaveLength(1)
    expect(result.artifacts[0].path).toContain('/home/user/workspace/chart-')
    expect(result.artifacts[0].path.endsWith('.png')).toBe(true)
    expect(files.get(result.artifacts[0].path)?.byteLength).toBe(Buffer.byteLength('image-bytes'))
    service.dispose()
  })
})
