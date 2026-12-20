import { Context } from '@deepseek-ai/cordis'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import { RemoteAccessService } from '@deepseek-ai/dsh-api-remote-access'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { expect, it, vi } from 'vitest'
import { SandboxRuntime } from '../src/runtime.js'
import { servePanel } from '../src/panel-remote.js'
import { servePty } from '../src/pty-remote.js'
import { ptyDescriptors, type PtyDescriptor, type PtyFrame, type PtyLease, type PtyResult } from '../src/pty-wire.js'
import { PLUGIN_ID } from '../src/plugin-id.js'

it('registers all session-scoped PTY Remote methods and closes streams on disposal', async () => {
  const ctx = new Context()
  const registry = ctx.plugin(TypertRegistry)
  await registry
  const access = ctx.plugin(RemoteAccessService)
  await access
  const gateway = ctx.plugin(TypertGatewayService)
  await gateway
  const descriptor: PtyDescriptor = {
    sessionId: 'session', ptyId: 'pty', sandboxId: 'sandbox', selectionId: 'selection', pid: 4,
    cwd: '/workspace', state: 'connected', sequence: 0, leaseGeneration: 0, createdAt: Date.now(),
  }
  let finish: (() => void) | undefined
  const runtime = {
    list: vi.fn(async () => [descriptor]),
    create: vi.fn(async () => descriptor),
    connect: vi.fn(async () => descriptor),
    async *watch(): AsyncIterable<PtyFrame> { await new Promise<void>(resolve => { finish = resolve }); yield { sessionId: 'session', ptyId: 'pty', sequence: 1, kind: 'heartbeat' } },
    acquireInput: vi.fn(async () => ({ token: 'lease', owner: 'user', generation: 1 }) as PtyLease),
    releaseInput: vi.fn(async () => 'ok' as PtyResult),
    sendInput: vi.fn(async () => 'ok' as PtyResult),
    resize: vi.fn(async () => 'ok' as PtyResult),
    kill: vi.fn(async () => 'ok' as PtyResult),
  }
  const owner = ctx.plugin(scope => servePty(scope, runtime))
  await owner
  await vi.waitFor(() => expect(ctx.typert.local.get('e2bSandboxPty/watch')).toBeDefined())
  const remote = ctx.get('e2bSandboxPty')
  expect(remoteMethods(remote).map(method => method.method).sort()).toEqual([
    'acquireInput', 'connect', 'create', 'kill', 'list', 'releaseInput', 'resize', 'sendInput', 'watch',
  ])
  const signal = new AbortController().signal
  const result = await ctx.typertGateway.invoke({ namespace: 'e2bSandboxPty', method: 'list', args: { sessionId: 'session' }, signal,
    peer: { principal: { kind: 'owner' }, signal } })
  expect(result).toEqual([descriptor])
  await expect(ctx.typertGateway.invoke({ namespace: 'e2bSandboxPty', method: 'list', args: { sessionId: 'session' }, signal,
    peer: { principal: { kind: 'guest' }, signal } })).rejects.toMatchObject({ code: 'remote-access/denied' })
  expect(runtime.list).toHaveBeenCalledTimes(1)
  const stream = await ctx.typertGateway.stream({ namespace: 'e2bSandboxPty', method: 'watch', args: { sessionId: 'session', ptyId: 'pty', afterSequence: 0 }, signal,
    peer: { principal: { kind: 'owner' }, signal } })
  const iterator = stream[Symbol.asyncIterator]()
  const pending = iterator.next()
  await owner.dispose()
  finish?.()
  await expect(pending).resolves.toMatchObject({ done: true })
  await gateway.dispose()
  await access.dispose()
  await registry.dispose()
})

it('registers panel, task and PTY Remote methods through one Host package-face contribution', async () => {
  const ctx = new Context()
  const registry = ctx.plugin(TypertRegistry)
  await registry
  const access = ctx.plugin(RemoteAccessService)
  await access
  const gateway = ctx.plugin(TypertGatewayService)
  await gateway
  const runtime = new SandboxRuntime(ctx, () => { throw new Error('Registration must not resolve a deployment') })
  const descriptor: PtyDescriptor = {
    sessionId: 'session', ptyId: 'pty', sandboxId: 'sandbox', selectionId: 'selection', pid: 4,
    cwd: '/workspace', state: 'connected', sequence: 0, leaseGeneration: 0, createdAt: Date.now(),
  }
  const ptyRuntime = {
    async list() { return [descriptor] },
    async create() { return descriptor },
    async connect() { return descriptor },
    async *watch(): AsyncIterable<PtyFrame> { yield { sessionId: 'session', ptyId: 'pty', sequence: 1, kind: 'heartbeat' } },
    async acquireInput() { return { token: 'lease', owner: 'user', generation: 1 } as PtyLease },
    async releaseInput() { return 'ok' as PtyResult },
    async sendInput() { return 'ok' as PtyResult },
    async resize() { return 'ok' as PtyResult },
    async kill() { return 'ok' as PtyResult },
  }
  const owner = ctx.plugin(scope => {
    servePanel(scope, runtime, ptyDescriptors)
    servePty(scope, ptyRuntime, { registerInvocations: false })
  })
  await owner
  await vi.waitFor(() => expect(ctx.typert.local.get('e2bSandboxPty/watch')).toBeDefined())
  expect(ctx.typert.listPackages({ package: PLUGIN_ID, face: 'host' })).toHaveLength(1)
  for (const [service, methods] of [
    ['e2bSandboxPanel', ['connect', 'create', 'list', 'manage', 'watch']],
    ['e2bSandboxTasks', ['list', 'manage', 'watch']],
  ] as const) {
    expect(remoteMethods(ctx.get(service)).map(method => method.method).sort()).toEqual(methods)
    for (const method of methods) expect(ctx.typert.local.get(service + '/' + method)).toBeDefined()
  }
  expect(remoteMethods(ctx.get('e2bSandboxPty')).map(method => method.method).sort()).toEqual([
    'acquireInput', 'connect', 'create', 'kill', 'list', 'releaseInput', 'resize', 'sendInput', 'watch',
  ])
  const signal = new AbortController().signal
  const result = await ctx.typertGateway.invoke({ namespace: 'e2bSandboxPty', method: 'list', args: { sessionId: 'session' }, signal,
    peer: { principal: { kind: 'owner' }, signal } })
  expect(result).toEqual([descriptor])
  await owner.dispose()
  runtime.dispose()
  await gateway.dispose()
  await access.dispose()
  await registry.dispose()
})
