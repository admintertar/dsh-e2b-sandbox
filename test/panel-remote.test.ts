import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import * as clientGateway from '@deepseek-ai/dsh-api-gateway/client'
import { RemoteAccessService } from '@deepseek-ai/dsh-api-remote-access'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { PanelState } from '../src/panel.ts'
import { panelStream, servePanel } from '../src/panel-remote.ts'
import { panelSource } from '../src/client/panel-source.ts'
import { panelDescriptor, panelDescriptors, parseSnapshot, type PanelRemote } from '../src/panel-wire.ts'

it('fills the missing commands field in legacy panel snapshots', () => {
  const frame = { sessionId: 'one', version: 1, sandbox: null, activities: [] }

  expect(parseSnapshot(frame)).toEqual({ ...frame, commands: [] })
})

describe('session-authorized E2B panel stream', () => {
  it('registers a stream with a session reader and disposes it with the service', async () => {
    const ctx = new Context()
    const panel = new PanelState()
    const registry = ctx.plugin(TypertRegistry)
    await registry
    const access = ctx.plugin(RemoteAccessService)
    await access
    const gateway = ctx.plugin(TypertGatewayService)
    await gateway
    const manage = vi.fn(async (_session, _sandbox, _selection, _action, _timeoutMs, _signal, allowed) => {
      return allowed() ? 'ok' as const : 'stale' as const
    })
    const commandFrame = {
      sessionId: 'one', sandboxId: 'A', selectionId: 'choice', commandId: 'command', status: 'running' as const,
      startedAt: Date.now(), firstSequence: 0, nextSequence: 1,
      chunks: [{ sequence: 0, lastSequence: 0, stream: 'stdout' as const, text: 'live output' }], historyTruncated: false,
    }
    const appendCommandOutput = Promise.withResolvers<void>()
    const watchCommand = vi.fn(async function* (_target, signal, allowed) {
      if (!signal.aborted && allowed()) {
        yield commandFrame
        await appendCommandOutput.promise
        if (!signal.aborted) yield { ...commandFrame, firstSequence: 1, nextSequence: 2,
          chunks: [{ sequence: 1, lastSequence: 1, stream: 'stdout' as const, text: 'output after revoke' }] }
        await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
      }
    })
    const stopCommand = vi.fn(async (_session, _sandbox, _selection, _command, signal, allowed) => {
      return signal.aborted || !allowed() ? 'stale' as const : 'ok' as const
    })
    const sandbox = { sandboxId: 'A', templateId: 'base', state: 'running', endAt: '' }
    const owner = ctx.plugin(scope => {
      servePanel(scope, {
        panel, manage, watchCommand, stopCommand,
        listPage: vi.fn(async () => ({ items: [sandbox], nextToken: undefined })),
        connectForSession: vi.fn(async () => sandbox),
        createForSession: vi.fn(async () => sandbox),
      })
    })
    await owner
    await vi.waitFor(() => expect(ctx.typert.local.get('e2bSandboxPanel/watch')).toBeDefined())
    const remote = ctx.get('e2bSandboxPanel') as PanelRemote
    expect(remoteMethods(remote)[0]?.resources?.session('one')).toBe('one')
    const signal = new AbortController().signal
    const request = { namespace: 'e2bSandboxPanel', method: 'watch', args: { sessionId: 'one' }, signal }
    const denied = ctx.typertGateway.stream({ ...request, peer: { principal: { kind: 'guest' }, signal } })
    await expect(denied).rejects.toMatchObject({ code: 'remote-access/denied' })
    const args = { sessionId: 'one', sandboxId: 'A', selectionId: 'choice', action: 'destroy', timeoutMs: 0 }
    const mutation = { ...request, method: 'manage', args }
    await expect(ctx.typertGateway.invoke({ ...mutation, peer: { principal: { kind: 'guest' }, signal } }))
      .rejects.toMatchObject({ code: 'remote-access/denied' })
    await expect(ctx.typertGateway.invoke({ ...mutation, args: { ...args, action: 'invalid' }, peer: { principal: { kind: 'owner' }, signal } }))
      .rejects.toThrow()
    const commandArgs = { sessionId: 'one', sandboxId: 'A', selectionId: 'choice', commandId: 'command' }
    await expect(ctx.typertGateway.stream({ ...request, method: 'watchCommand', args: commandArgs,
      peer: { principal: { kind: 'guest' }, signal } })).rejects.toMatchObject({ code: 'remote-access/denied' })
    await expect(ctx.typertGateway.invoke({ ...request, method: 'stopCommand', args: commandArgs,
      peer: { principal: { kind: 'guest' }, signal } })).rejects.toMatchObject({ code: 'remote-access/denied' })
    expect(manage).not.toHaveBeenCalled()
    expect(panelDescriptors[1].parameters[4].acceptsUndefined).toBe(true)
    await expect(ctx.typertGateway.invoke({ ...mutation,
      args: { sessionId: 'one', sandboxId: 'A', selectionId: 'choice', action: 'pause' },
      peer: { principal: { kind: 'owner' }, signal },
    })).resolves.toBe('ok')
    expect(manage).toHaveBeenLastCalledWith('one', 'A', 'choice', 'pause', 0, expect.any(AbortSignal), expect.any(Function))
    // Bridge the real Client Remote and Host Gateway in memory, without a WebSocket.
    const client = new Context()
    const clientRegistry = client.plugin(TypertRegistry)
    await clientRegistry
    client.provide('connection', {
      interactions: 'none',
      rpc: {
        async call(path: string, endpoint: string, payload: { args: Record<string, unknown> }, signal: AbortSignal) {
          expect(path).toBe('/api')
          const [namespace, method] = endpoint.split('/')
          const value = await ctx.typertGateway.invoke({ namespace, method, args: payload.args, signal,
            peer: { principal: { kind: 'owner' }, signal } })
          return { ok: true, value }
        },
        async *open(path: string, endpoint: string, payload: { args: Record<string, unknown> }, signal: AbortSignal) {
          expect(path).toBe('/api')
          const [namespace, method] = endpoint.split('/')
          yield* await ctx.typertGateway.stream({ namespace, method, args: payload.args, signal,
            peer: { principal: { kind: 'owner' }, signal } })
        },
      },
    } as never)
    const clientService = client.plugin(clientGateway)
    await clientService
    const unmount = await client.remote.$mount({ package: 'dsh-e2b-sandbox', descriptors: panelDescriptors })
    await expect(client.remote.e2bSandboxPanel.manage('one', 'A', 'choice', 'pause', 0, signal)).resolves.toEqual({ ok: true, value: 'ok' })
    expect(manage).toHaveBeenCalledWith('one', 'A', 'choice', 'pause', 0, expect.any(AbortSignal), expect.any(Function))
    await expect(client.remote.e2bSandboxPanel.stopCommand('one', 'A', 'choice', 'command', signal))
      .resolves.toEqual({ ok: true, value: 'ok' })
    const commandFrames = client.remote.e2bSandboxPanel.watchCommand('one', 'A', 'choice', 'command', signal)[Symbol.asyncIterator]()
    expect((await commandFrames.next()).value).toEqual(commandFrame)
    const accessSpy = vi.spyOn(ctx.remoteAccess, 'allows')
    const revokedFrame = commandFrames.next()
    accessSpy.mockReturnValue(false)
    appendCommandOutput.resolve()
    await expect(revokedFrame).resolves.toMatchObject({ done: true })
    accessSpy.mockRestore()
    const stream = client.remote.e2bSandboxPanel.watch('one', signal)
    const frames = stream[Symbol.asyncIterator]()
    expect((await frames.next()).value).toEqual(panel.snapshot('one'))
    panel.start('one', { id: 'call', tool: 'e2b_create_sandbox' })
    expect((await frames.next()).value.activities[0].status).toBe('running')
    const wait = frames.next()
    await owner.dispose()
    expect((await wait).done).toBe(true)
    expect(ctx.typert.local.get('e2bSandboxPanel/watch')).toBeUndefined()
    expect(ctx.typert.local.get('e2bSandboxPanel/manage')).toBeUndefined()
    await unmount()
    await clientService.dispose()
    await clientRegistry.dispose()
    panel.dispose()
    await gateway.dispose()
    await access.dispose()
    await registry.dispose()
  })

  it('shares one subscription, follows changes and restores a selection after reattach', async () => {
    const panel = new PanelState()
    const watch = vi.fn((id, signal) => panelStream(panel, id, signal))
    const source = panelSource({ watch }, 'one')
    const off = source.subscribe(() => {})
    const second = source.subscribe(() => {})
    await vi.waitFor(() => expect(source.getSnapshot()?.version).toBe(0))
    const selection = { sandboxId: 'first', templateId: 'tpl', state: 'running', endAt: '2030-01-01', provider: 'custom' }
    panel.select('one', selection)
    await vi.waitFor(() => expect(source.getSnapshot()?.sandbox).toEqual(selection))
    panel.select('two', null)
    expect(watch).toHaveBeenCalledTimes(1)
    off()
    expect(watch.mock.calls[0][1].aborted).toBe(false)
    second()
    expect(watch.mock.calls[0][1].aborted).toBe(true)
    expect(source.getSnapshot()).toBeUndefined()
    const detach = source.subscribe(() => {})
    await vi.waitFor(() => expect(source.getSnapshot()?.sandbox).toEqual(selection))
    detach()
    panel.dispose()
  })

  it('ignores foreign and late frames, clears on disconnect and accepts a restarted Host', async () => {
    vi.useFakeTimers()
    try {
      const panel = new PanelState()
      const seen: (number | undefined)[] = []
      let opens = 0
      const source = panelSource({ async *watch(id, signal) {
        if (++opens === 1) {
          yield { ...panel.snapshot(id), version: 5 }
          yield { ...panel.snapshot('foreign'), version: 8 }
          yield { ...panel.snapshot(id), version: 4 }
          throw new Error('disconnected')
        }
        yield* panelStream(panel, id, signal)
      } }, 'one')
      const off = source.subscribe(() => seen.push(source.getSnapshot()?.version))
      await vi.advanceTimersByTimeAsync(500)
      expect(seen).toEqual([5, undefined, 0])
      off()
      expect(vi.getTimerCount()).toBe(0)
    } finally { vi.useRealTimers() }
  })

  it('clears the panel and stops reconnecting when session access is denied', async () => {
    vi.useFakeTimers()
    try {
      const watch = vi.fn(async function* () {
        yield new PanelState().snapshot('one')
        throw Object.assign(new Error('denied'), { code: 'remote-access/denied' })
      })
      const source = panelSource({ watch }, 'one')
      const off = source.subscribe(() => {})
      await vi.advanceTimersByTimeAsync(30_000)
      expect(source.getSnapshot()).toBeUndefined()
      expect(watch).toHaveBeenCalledTimes(1)
      off()
    } finally { vi.useRealTimers() }
  })

  it('rejects malformed session IDs', () => {
    const codec = panelDescriptor.parameters[0].codec
    expect(() => codec.create().parse({})).toThrow()
  })

  it('validates lifecycle actions and timeout values at the wire boundary', () => {
    const actionCodec = panelDescriptors[1].parameters[3].codec
    const timeoutCodec = panelDescriptors[1].parameters[4].codec
    expect(actionCodec.create().parse('resume')).toBe('resume')
    expect(actionCodec.create().parse('renew')).toBe('renew')
    expect(() => actionCodec.create().parse('connect')).toThrow()
    expect(timeoutCodec.create().parse(0)).toBe(0)
    expect(timeoutCodec.create().parse(undefined)).toBe(0)
    expect(timeoutCodec.create().parse(86_400_000)).toBe(86_400_000)
    expect(timeoutCodec.create().parse(86_400_001)).toBe(86_400_001)
    for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, '60000']) {
      expect(() => timeoutCodec.create().parse(value)).toThrow()
    }
    for (const value of ['denied', 'rejected', 'offline']) {
      expect(panelDescriptors[1].result.create().parse(value)).toBe(value)
    }
  })
})
