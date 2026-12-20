import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import * as clientGateway from '@deepseek-ai/dsh-api-gateway/client'
import { RemoteAccessService } from '@deepseek-ai/dsh-api-remote-access'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { PanelState } from '../src/panel.ts'
import { TaskController } from '../src/tasks/panel-remote.ts'
import { taskDescriptors, taskService } from '../src/tasks/wire.ts'
import type { TaskListResult, TaskOutputFrame, TaskResult, TaskSnapshot } from '../src/tasks/types.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap {
    taskTest: { kind: 'taskTest' }
  }
}

const taskRef = '175a4f86-61cc-4ff0-830d-4c244d9d560d'
const target = { sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', taskRef }
const selection = { sessionId: target.sessionId, sandboxId: target.sandboxId, selectionId: target.selectionId }
const command: TaskSnapshot = {
  taskRef, sandboxId: target.sandboxId, pid: 56, command: 'python3 import.py', kind: 'command',
  status: 'running', stdinEnabled: true, cwd: '/app', startedAt: 1000, elapsedMs: 2000,
  taskTimeoutMs: 300_000, sandboxEndAt: '2030-01-01T00:00:00Z', historyGap: true,
}
const output: TaskOutputFrame = {
  taskRef, nextSequence: 4, historyGap: true, stdout: 'continued output\n', stderr: '', ended: false,
}
const manageArgs = { ...target, action: 'connect', input: '', waitTimeoutMs: 0 }

async function fixture() {
  const ctx = new Context()
  const panel = new PanelState()
  panel.select('session', { sandboxId: 'sandbox', selectionId: 'selection', provider: 'custom', templateId: 'base', state: 'running', endAt: command.sandboxEndAt })
  const registry = ctx.plugin(TypertRegistry)
  await registry
  const access = ctx.plugin(RemoteAccessService)
  await access
  const gateway = ctx.plugin(TypertGatewayService)
  await gateway
  const list = vi.fn(async (_session: string, _signal: AbortSignal, allowed: () => boolean): Promise<TaskListResult> => {
    if (!allowed()) throw new Error('Task access revoked')
    return { tasks: [command], issues: [] }
  })
  const manage = vi.fn(async (
    _session: string, _ref: string, _action: string, _input: string, _wait: number, _signal: AbortSignal, allowed: () => boolean,
  ): Promise<TaskResult> => {
    if (!allowed()) throw new Error('Task access revoked')
    return { task: command, output }
  })
  let subscribers = 0
  let abortListeners = 0
  const released = vi.fn()
  const watch = vi.fn(async function* (_session: string, _ref: string, signal: AbortSignal, _allowed: () => boolean) {
    subscribers++
    let abort: (() => void) | undefined
    try {
      yield output
      if (!signal.aborted) await new Promise<void>(resolve => {
        abort = resolve
        abortListeners++
        signal.addEventListener('abort', abort, { once: true })
      })
    } finally {
      if (abort) { signal.removeEventListener('abort', abort); abortListeners-- }
      subscribers--
      released()
    }
  })
  const owner = ctx.plugin(scope => {
    scope.inject(['typert', 'remoteAccess'], controller => {
      new TaskController(controller, { panel, tasks: { list, manage, watch } as never })
      controller.typert.register({
        package: 'dsh-e2b-sandbox', face: 'host', schemas: [], invocations: taskDescriptors,
        model: { services: [], events: [], objects: [] },
      })
    })
  })
  await owner
  await vi.waitFor(() => expect(ctx.typert.local.get(taskService + '/list')).toBeDefined())
  const signal = new AbortController().signal
  const guest = { kind: 'taskTest' as const }
  const request = (method: string, args: Record<string, unknown>, principal = { kind: 'owner' } as { kind: 'owner' } | typeof guest, requestSignal = signal) => ({
    namespace: taskService, method, args, signal: requestSignal, peer: { principal, signal: requestSignal },
  })
  const invoke = (method: string, args: Record<string, unknown>) => ctx.typertGateway.invoke(request(method, args))
  async function frames(principal?: typeof guest, requestSignal = signal) {
    const stream = await ctx.typertGateway.stream(request('watch', target, principal, requestSignal))
    return stream[Symbol.asyncIterator]()
  }
  let granted = false
  let registered = false
  function grant(enabled: boolean) {
    granted = enabled
    if (!registered) {
      registered = true
      ctx.remoteAccess.registerPolicy('taskTest', {
        bindings: () => granted ? [{
          role: { name: 'task-test', resource: 'session', actions: ['e2bSandboxTasks/list', 'e2bSandboxTasks/manage', 'e2bSandboxTasks/watch'] },
          resource: { kind: 'session', id: 'session' as never },
        }] : [],
      })
    }
    ctx.remoteAccess.invalidate(guest)
  }
  return {
    ctx, panel, list, manage, watch, owner, signal, guest, request, invoke, frames, grant, released,
    subscribers: () => subscribers, abortListeners: () => abortListeners,
    async dispose() {
      await owner.dispose()
      panel.dispose()
      await gateway.dispose()
      await access.dispose()
      await registry.dispose()
    },
  }
}

describe('session-authorized background task Remote', () => {
  it('gates list, manage and watch at the Gateway and carries successful calls through the Client bridge', async () => {
    const host = await fixture()
    const client = new Context()
    const registry = client.plugin(TypertRegistry)
    await registry
    const connectionSignal = new AbortController()
    let service: ReturnType<Context['plugin']> | undefined
    let unmount: (() => Promise<void>) | undefined
    try {
      for (const [method, args] of [['list', selection], ['manage', manageArgs]] as const) {
        await expect(host.ctx.typertGateway.invoke(host.request(method, args, host.guest)))
          .rejects.toMatchObject({ code: 'remote-access/denied' })
      }
      await expect(host.ctx.typertGateway.stream(host.request('watch', target, host.guest)))
        .rejects.toMatchObject({ code: 'remote-access/denied' })
      expect(host.list).not.toHaveBeenCalled()
      expect(host.manage).not.toHaveBeenCalled()
      expect(host.watch).not.toHaveBeenCalled()
      const metadata = remoteMethods(host.ctx.get(taskService))
      expect(metadata).toHaveLength(3)
      for (const method of metadata) expect(method.resources?.session('session')).toBe('session')
      client.provide('connection', {
        interactions: 'none', rpc: {
          async call(path: string, endpoint: string, payload: { args: Record<string, unknown> }, signal: AbortSignal) {
            expect(path).toBe('/api')
            const method = endpoint.split('/')[1]
            return { ok: true, value: await host.ctx.typertGateway.invoke(host.request(method, payload.args, undefined, signal)) }
          },
          async *open(path: string, endpoint: string, payload: { args: Record<string, unknown> }, signal: AbortSignal) {
            expect(path).toBe('/api')
            const method = endpoint.split('/')[1]
            yield* await host.ctx.typertGateway.stream(host.request(method, payload.args, undefined, signal))
          },
        },
      } as never)
      service = client.plugin(clientGateway)
      await service
      unmount = await client.remote.$mount({ package: 'dsh-e2b-sandbox', descriptors: taskDescriptors })
      const remote = client.remote.e2bSandboxTasks
      await expect(remote.list('session', 'sandbox', 'selection', connectionSignal.signal)).resolves.toEqual({
        ok: true, value: { tasks: [command], issues: [] },
      })
      expect(host.list).toHaveBeenLastCalledWith('session', expect.any(AbortSignal), expect.any(Function))
      for (const action of ['connect', 'wait', 'sendStdin', 'kill'] as const) {
        await expect(remote.manage('session', 'sandbox', 'selection', taskRef, action, action === 'sendStdin' ? 'sales\n' : '', 20_000, connectionSignal.signal))
          .resolves.toEqual({ ok: true, value: { task: command, output } })
        expect(host.manage).toHaveBeenLastCalledWith('session', taskRef, action, action === 'sendStdin' ? 'sales\n' : '', 20_000, expect.any(AbortSignal), expect.any(Function))
        expect(host.manage.mock.calls.at(-1)?.[6]()).toBe(true)
      }
      const frames = remote.watch('session', 'sandbox', 'selection', taskRef, connectionSignal.signal)[Symbol.asyncIterator]()
      await expect(frames.next()).resolves.toEqual({ value: output, done: false })
      const pending = frames.next()
      await host.owner.dispose()
      await expect(pending).resolves.toMatchObject({ done: true })
      expect(host.released).toHaveBeenCalledOnce()
      expect(host.subscribers()).toBe(0)
      expect(host.abortListeners()).toBe(0)
      for (const method of ['list', 'manage', 'watch']) expect(host.ctx.typert.local.get(taskService + '/' + method)).toBeUndefined()
    } finally {
      connectionSignal.abort()
      await unmount?.()
      await service?.dispose()
      await registry.dispose()
      await host.dispose()
    }
  })

  it('rejects malformed control parameters before invoking the manager', async () => {
    const host = await fixture()
    try {
      const invalid = [
        { taskRef: '56' }, { taskRef: 56 }, { taskRef: '../task' }, { taskRef: taskRef.toUpperCase() },
        { action: 'list' }, { action: 'pause' }, { action: null },
        { input: null }, { input: '中'.repeat(5462) },
        { waitTimeoutMs: -1 }, { waitTimeoutMs: 25_001 }, { waitTimeoutMs: 0.1 }, { waitTimeoutMs: Infinity }, { waitTimeoutMs: '20000' },
        { sessionId: '' }, { sandboxId: 'a'.repeat(513) }, { selectionId: 'bad\0selection' }, { extra: 'unexpected' },
      ]
      for (const args of invalid) await expect(host.invoke('manage', { ...manageArgs, ...args })).rejects.toThrow()
      expect(host.manage).not.toHaveBeenCalled()
      for (const args of [{ taskRef: '56' }, { taskRef: null }, { taskRef: '' }]) {
        await expect(host.ctx.typertGateway.stream(host.request('watch', { ...target, ...args }))).rejects.toThrow()
      }
      expect(host.watch).not.toHaveBeenCalled()
      await expect(host.invoke('manage', { ...manageArgs, input: 'a'.repeat(16_384), waitTimeoutMs: 25_000 })).resolves.toMatchObject({ task: command })
      await expect(host.invoke('manage', { ...manageArgs, input: '', waitTimeoutMs: 0 })).resolves.toMatchObject({ task: command })
    } finally { await host.dispose() }
  })

  it('refuses another session, sandbox or selection generation and a paused selection', async () => {
    const host = await fixture()
    try {
      for (const changed of [{ sessionId: 'other' }, { sandboxId: 'other' }, { selectionId: 'previous-selection' }]) {
        await expect(host.invoke('list', { ...selection, ...changed })).rejects.toThrow('selection changed')
        await expect(host.invoke('manage', { ...manageArgs, ...changed })).rejects.toThrow('selection changed')
        const frames = (await host.ctx.typertGateway.stream(host.request('watch', { ...target, ...changed })))[Symbol.asyncIterator]()
        await expect(frames.next()).rejects.toThrow('selection changed')
      }
      host.panel.select('session', { ...host.panel.snapshot('session').sandbox!, state: 'paused' })
      await expect(host.invoke('manage', manageArgs)).rejects.toThrow('selection changed')
      expect(host.list).not.toHaveBeenCalled()
      expect(host.manage).not.toHaveBeenCalled()
      expect(host.watch).not.toHaveBeenCalled()
      host.grant(true)
      await expect(host.ctx.typertGateway.invoke(host.request('list', { ...selection, sessionId: 'foreign' }, host.guest)))
        .rejects.toMatchObject({ code: 'remote-access/denied' })
    } finally { await host.dispose() }
  })

  it.each(['revocation', 'selection', 'caller', 'host'] as const)('closes an idle output subscription after %s and releases its authorization poll', async reason => {
    const host = await fixture()
    host.grant(true)
    const caller = new AbortController()
    vi.useFakeTimers()
    try {
      const frames = await host.frames(host.guest, caller.signal)
      await expect(frames.next()).resolves.toEqual({ value: output, done: false })
      const pending = frames.next().then(value => ({ value }), error => ({ error }))
      await Promise.resolve()
      expect(host.subscribers()).toBe(1)
      expect(host.abortListeners()).toBe(1)
      expect(vi.getTimerCount()).toBe(1)
      if (reason === 'revocation') host.grant(false)
      if (reason === 'selection') host.panel.select('session', { ...host.panel.snapshot('session').sandbox!, selectionId: 'fresh' })
      if (reason === 'caller') caller.abort()
      if (reason === 'host') await host.owner.dispose()
      await vi.advanceTimersByTimeAsync(250)
      if (reason === 'caller') await expect(pending).resolves.toMatchObject({ error: { code: 'gateway/cancelled' } })
      else await expect(pending).resolves.toMatchObject({ value: { done: true } })
      expect(host.subscribers()).toBe(0)
      expect(host.abortListeners()).toBe(0)
      expect(host.released).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
      const allowed = host.watch.mock.calls[0][3]
      if (reason === 'revocation' || reason === 'selection') expect(allowed()).toBe(false)
      if (reason === 'revocation') {
        await expect(host.ctx.typertGateway.invoke(host.request('manage', manageArgs, host.guest)))
          .rejects.toMatchObject({ code: 'remote-access/denied' })
      }
    } finally {
      caller.abort()
      vi.useRealTimers()
      await host.dispose()
    }
  })

  it.each(['revocation', 'selection'] as const)('cancels a pending wait after %s and preserves the task manager guard', async reason => {
    const host = await fixture()
    host.grant(true)
    host.manage.mockImplementationOnce(async (_session, _ref, _action, _input, _wait, signal, allowed) => {
      await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
      expect(allowed()).toBe(false)
      signal.throwIfAborted()
      return { task: command }
    })
    vi.useFakeTimers()
    try {
      const request = host.ctx.typertGateway.invoke(host.request('manage', { ...manageArgs, action: 'wait', waitTimeoutMs: 20_000 }, host.guest))
      const settled = expect(request).rejects.toMatchObject({ name: 'AbortError' })
      await vi.waitFor(() => expect(host.manage).toHaveBeenCalledOnce())
      if (reason === 'revocation') host.grant(false)
      else host.panel.select('session', { ...host.panel.snapshot('session').sandbox!, selectionId: 'new-selection' })
      await vi.advanceTimersByTimeAsync(250)
      await settled
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
      await host.dispose()
    }
  })

  it('checks access again before yielding output that arrives between authorization polls', async () => {
    const host = await fixture()
    host.grant(true)
    const ready = Promise.withResolvers<void>()
    host.watch.mockImplementationOnce(async function* () {
      yield output
      await ready.promise
      yield { ...output, nextSequence: 5, stdout: 'late unauthorized output' }
    })
    vi.useFakeTimers()
    try {
      const frames = await host.frames(host.guest)
      await expect(frames.next()).resolves.toEqual({ value: output, done: false })
      const pending = frames.next()
      host.grant(false)
      ready.resolve()
      await expect(pending).resolves.toMatchObject({ done: true })
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      ready.resolve()
      vi.useRealTimers()
      await host.dispose()
    }
  })

  it('removes authorization polls after completed and failed unary requests', async () => {
    const host = await fixture()
    vi.useFakeTimers()
    try {
      await host.invoke('list', selection)
      await host.invoke('manage', manageArgs)
      expect(vi.getTimerCount()).toBe(0)
      host.manage.mockRejectedValueOnce(new Error('Task identity could not be verified'))
      await expect(host.invoke('manage', manageArgs)).rejects.toThrow('identity')
      expect(vi.getTimerCount()).toBe(0)
      host.list.mockRejectedValueOnce(new Error('Registry unavailable'))
      await expect(host.invoke('list', selection)).rejects.toThrow('Registry')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
      await host.dispose()
    }
  })
})
