import { once } from 'node:events'
import { createServer } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import * as clientGateway from '@deepseek-ai/dsh-api-gateway/client'
import { RemoteAccessService } from '@deepseek-ai/dsh-api-remote-access'
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { expect, it, vi } from 'vitest'
import type { CommandTarget } from '../src/commands/types.js'
import { servePanel } from '../src/panel-remote.js'
import { panelDescriptors, type PanelAction } from '../src/panel-wire.js'
import { SandboxRuntime } from '../src/runtime.js'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap {
    'command-access-test': { readonly kind: 'command-access-test' }
  }
}

interface CommandResult {
  exitCode: number
  stdout: string
  stderr: string
}

interface CommandCallbacks {
  onStdout(text: string): void
  onStderr(text: string): void
}

interface TestCommandHandle {
  _stdout: string
  _stderr: string
  kill(): Promise<boolean>
  wait(): Promise<CommandResult>
}

const actions: readonly PanelAction[] = ['pause', 'resume', 'renew', 'destroy']
const denied = { ok: false, error: { code: 'remote-access/denied' } }

/** Use real access policies and Remote dispatch, with a synthetic SDK control plane. */
async function fixture() {
  const mutations: string[] = []
  const api = createServer((request, response) => {
    const path = request.url!.split('?')[0]
    if (request.method !== 'GET') mutations.push(request.method + ' ' + path)
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({
      sandboxID: 'A', templateID: 'base', state: 'running', envdVersion: '0.5.7',
      startedAt: new Date().toISOString(), endAt: new Date(Date.now() + 300_000).toISOString(),
    }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const address = api.address()
  if (!address || typeof address === 'string') throw new Error('Missing test address')

  const host = new Context()
  host.provide('credentials', { resolve: async () => ({ value: 'command-access-test-key' }) } as never)
  const registry = host.plugin(TypertRegistry)
  await registry
  const access = host.plugin(RemoteAccessService)
  await access
  const gateway = host.plugin(TypertGatewayService)
  await gateway
  const runtime = new SandboxRuntime(host, () => ({
    apiUrl: 'http://127.0.0.1:' + address.port, domain: 'mock.test',
    apiKeyRef: 'E2B_TEST_KEY', template: 'base', timeoutMs: 300_000,
  }))
  const controller = host.plugin(scope => { servePanel(scope, runtime) })
  await controller
  await vi.waitFor(() => expect(host.typert.local.get('e2bSandboxPanel/watchCommand')).toBeDefined())

  const sessionId = 'command-access-session'
  const agent = { session: { id: sessionId } } as Agent
  const agentAbort = new AbortController()
  const remoteAbort = new AbortController()
  const signal = AbortSignal.any([remoteAbort.signal, AbortSignal.timeout(3_000)])
  const principal = { kind: 'command-access-test' } as const
  const peer: PeerScope = {
    id: 'command-access-peer' as PeerScope['id'], ctx: host, principal,
    signal: remoteAbort.signal, interactions: 'none',
    dispose: async () => { remoteAbort.abort() },
  }
  let granted = true
  const unregisterPolicy = host.remoteAccess.registerPolicy(principal.kind, {
    bindings: () => granted ? [{
      resource: { kind: 'session', id: sessionId },
      role: { name: 'command-access', resource: 'session', actions: [
        'e2bSandboxPanel/watch', 'e2bSandboxPanel/watchCommand',
        'e2bSandboxPanel/stopCommand', 'e2bSandboxPanel/manage', 'e2bSandboxPanel/connect',
      ] },
    }] : [],
  })

  const client = new Context()
  const clientRegistry = client.plugin(TypertRegistry)
  await clientRegistry
  client.provide('connection', {
    interactions: 'none',
    rpc: {
      async call(_path: string, endpoint: string, payload: { args: Record<string, unknown> }, callSignal: AbortSignal) {
        const [namespace, method] = endpoint.split('/')
        try {
          const value = await host.typertGateway.invoke({ namespace, method, args: payload.args, signal: callSignal, peer })
          return { ok: true, value }
        } catch (error) {
          const failure = error as { code?: string; message?: string; details?: object }
          return { ok: false, error: {
            code: failure.code ?? 'gateway/internal', message: failure.message ?? 'Remote call failed',
            details: failure.details ?? {},
          } }
        }
      },
      async *open(_path: string, endpoint: string, payload: { args: Record<string, unknown> }, callSignal: AbortSignal) {
        const [namespace, method] = endpoint.split('/')
        yield* await host.typertGateway.stream({ namespace, method, args: payload.args, signal: callSignal, peer })
      },
    },
  } as never)
  const clientService = client.plugin(clientGateway)
  await clientService
  const unmount = await client.remote.$mount({ package: 'dsh-e2b-sandbox', descriptors: panelDescriptors })
  const remote = client.remote.e2bSandboxPanel
  const cleanupCommands: (() => void)[] = []
  const pendingCommands: Promise<unknown>[] = []

  async function startCommand(commandId: string, delayHandle = false) {
    const sandbox = await runtime.selected(agent, agentAbort.signal)
    const selection = runtime.panel.snapshot(sessionId).sandbox!
    const target: CommandTarget = { sessionId, sandboxId: sandbox.sandboxId, selectionId: selection.selectionId!, commandId }
    const completed = Promise.withResolvers<CommandResult>()
    const ready = Promise.withResolvers<TestCommandHandle>()
    const callbacks = Promise.withResolvers<CommandCallbacks>()
    const kill = vi.fn(async () => true)
    const wait = vi.fn(() => completed.promise)
    const handle: TestCommandHandle = { _stdout: '', _stderr: '', kill, wait }
    const starter = sandbox.commands as unknown as {
      start(command: string, options: CommandCallbacks): Promise<TestCommandHandle>
    }
    vi.spyOn(starter, 'start').mockImplementationOnce(async (_command, options) => {
      callbacks.resolve(options)
      return ready.promise
    })
    const result = runtime.run(agent, commandId, undefined, agentAbort.signal, commandId)
    // A selection switch may reject the original Agent call before the test joins it.
    void result.catch(() => {})
    pendingCommands.push(result)
    cleanupCommands.push(() => {
      ready.resolve(handle)
      completed.resolve({ exitCode: 0, stdout: '', stderr: '' })
    })
    const output = await callbacks.promise
    if (!delayHandle) {
      ready.resolve(handle)
      await vi.waitFor(() => expect(wait).toHaveBeenCalledOnce())
    }
    return {
      target, result, kill,
      ready() { ready.resolve(handle) },
      complete(exitCode = 0) { completed.resolve({ exitCode, stdout: handle._stdout, stderr: handle._stderr }) },
      stdout(text: string) { handle._stdout += text; output.onStdout(text) },
    }
  }

  await runtime.create(agent, undefined, agentAbort.signal)
  return {
    runtime, remote, signal, agent, agentSignal: agentAbort.signal, mutations, startCommand,
    watch(target: CommandTarget) {
      return remote.watchCommand(target.sessionId, target.sandboxId, target.selectionId, target.commandId, signal)[Symbol.asyncIterator]()
    },
    stop(target: CommandTarget) {
      return remote.stopCommand(target.sessionId, target.sandboxId, target.selectionId, target.commandId, signal)
    },
    manage(target: CommandTarget, action: PanelAction) {
      return remote.manage(target.sessionId, target.sandboxId, target.selectionId, action, 60_000, signal)
    },
    grant(value: boolean) {
      granted = value
      host.remoteAccess.invalidate(principal)
    },
    async dispose() {
      remoteAbort.abort()
      for (const cleanup of cleanupCommands) cleanup()
      await Promise.allSettled(pendingCommands)
      runtime.dispose()
      await controller.dispose()
      await unmount()
      await clientService.dispose()
      await clientRegistry.dispose()
      unregisterPolicy()
      await gateway.dispose()
      await access.dispose()
      await registry.dispose()
      api.closeAllConnections()
      await new Promise<void>(resolve => { api.close(() => resolve()) })
    },
  }
}

it('ends an idle non-owner command watch on policy revocation and denies every new read or write', async () => {
  const f = await fixture()
  try {
    const command = await f.startCommand('revoke-idle')
    command.stdout('before revocation')
    const watcher = f.watch(command.target)
    expect((await watcher.next()).value).toMatchObject({ chunks: [{ text: 'before revocation' }] })
    const idle = watcher.next()
    f.grant(false)
    await expect(idle).resolves.toMatchObject({ done: true })

    const mutations = [...f.mutations]
    await expect(f.watch(command.target).next()).rejects.toMatchObject({ code: 'remote-access/denied' })
    await expect(f.stop(command.target)).resolves.toMatchObject(denied)
    await expect(f.remote.connect(command.target.sessionId, command.target.sandboxId, f.signal)).resolves.toMatchObject(denied)
    for (const action of actions) await expect(f.manage(command.target, action)).resolves.toMatchObject(denied)
    expect(f.mutations).toEqual(mutations)
    expect(command.kill).not.toHaveBeenCalled()

    // The Agent call has its own lifetime and still collects bounded output.
    command.stdout(' after revocation')
    expect(f.runtime.commandOutput.snapshot(command.target)?.chunks).toMatchObject([{ text: 'before revocation after revocation' }])
    command.complete()
    await expect(command.result).resolves.toMatchObject({ exitCode: 0, stdout: 'before revocation after revocation' })
  } finally { await f.dispose() }
})

it('withdraws an in-flight non-owner Stop before a delayed handle is ready', async () => {
  const f = await fixture()
  try {
    const command = await f.startCommand('revoke-stop', true)
    const stopping = f.stop(command.target)
    await vi.waitFor(() => expect(f.runtime.commandOutput.snapshot(command.target)?.status).toBe('stopping'))
    f.grant(false)
    await expect(stopping).resolves.toEqual({ ok: true, value: 'stale' })
    command.ready()
    command.stdout('Agent command remains active')
    command.complete()
    await expect(command.result).resolves.toMatchObject({ exitCode: 0, stdout: 'Agent command remains active' })
    expect(command.kill).not.toHaveBeenCalled()
  } finally { await f.dispose() }
})

it.each(['agent', 'panel'])('rejects old Remote targets after reconnecting to the same sandbox via %s', async entry => {
  const f = await fixture()
  try {
    const old = await f.startCommand('old-selection')
    old.stdout('old output')
    const watcher = f.watch(old.target)
    expect((await watcher.next()).value).toMatchObject({ selectionId: old.target.selectionId, chunks: [{ text: 'old output' }] })
    const waiting = watcher.next()

    const release = vi.spyOn(f.runtime.tasks, 'releaseSession')
    const manageTask = vi.spyOn(f.runtime.tasks, 'manage')
    if (entry === 'agent') await f.runtime.connect(f.agent, old.target.sandboxId, f.agentSignal)
    else {
      await expect(f.remote.connect(old.target.sessionId, old.target.sandboxId, f.signal))
        .resolves.toMatchObject({ ok: true, value: { sandboxId: old.target.sandboxId } })
    }
    expect(release).toHaveBeenCalledExactlyOnceWith(old.target.sessionId)
    const selection = f.runtime.panel.snapshot(old.target.sessionId).sandbox!
    expect(selection.sandboxId).toBe(old.target.sandboxId)
    expect(selection.selectionId).not.toBe(old.target.selectionId)
    await expect(waiting).resolves.toMatchObject({ done: true })
    expect(old.kill).toHaveBeenCalledOnce()
    expect(f.runtime.commandOutput.snapshot(old.target)).toBeUndefined()

    const current = await f.startCommand('current-selection')
    const mutations = [...f.mutations]
    await expect(f.watch(old.target).next()).resolves.toMatchObject({ done: true })
    await expect(f.stop(old.target)).resolves.toEqual({ ok: true, value: 'stale' })
    for (const action of actions) await expect(f.manage(old.target, action)).resolves.toEqual({ ok: true, value: 'stale' })
    old.stdout(' stale callback must not reappear')
    expect(f.runtime.commandOutput.snapshot(old.target)).toBeUndefined()
    expect(f.runtime.commandOutput.snapshot(current.target)?.chunks).toEqual([])
    old.complete(137)
    await expect(old.result).resolves.toMatchObject({ exitCode: 130, stdout: 'old output' })
    expect(current.kill).not.toHaveBeenCalled()
    expect(f.mutations).toEqual(mutations)

    const currentWatcher = f.watch(current.target)
    expect((await currentWatcher.next()).value).toMatchObject({ status: 'running', selectionId: selection.selectionId })
    current.stdout('current output')
    expect((await currentWatcher.next()).value).toMatchObject({ chunks: [{ text: 'current output' }] })
    await expect(f.stop(current.target)).resolves.toEqual({ ok: true, value: 'ok' })
    expect(current.kill).toHaveBeenCalledOnce()
    expect(old.kill).toHaveBeenCalledOnce()
    expect(manageTask).not.toHaveBeenCalled()
    current.complete(137)
    await expect(current.result).resolves.toMatchObject({ exitCode: 137, stdout: 'current output' })
  } finally { await f.dispose() }
})
