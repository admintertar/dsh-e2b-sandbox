import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { PeerId, PeerScope, Principal, RemoteAccessBinding } from '@deepseek-ai/dsh-typert-protocol'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import * as clientGateway from '@deepseek-ai/dsh-api-gateway/client'
import { RemoteAccessService } from '@deepseek-ai/dsh-api-remote-access'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { PtyRuntime, type PtyProvider, type PtyProviderHandle } from '../src/pty-runtime.ts'
import { decodeFrame, type PtyRemote } from '../src/pty-wire.ts'
import { servePty } from '../src/pty-remote.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap { ptyguest: { readonly kind: 'ptyguest'; readonly id: string } }
}

const sessionId = 'session-1'
const sandboxId = 'sandbox-1'
const selectionId = 'selection-1'
const peerPrincipal: Principal = { kind: 'ptyguest', id: 'person-1' }
const actions = [
  'e2bSandboxPty/list', 'e2bSandboxPty/open', 'e2bSandboxPty/reconnect', 'e2bSandboxPty/watch',
  'e2bSandboxPty/input', 'e2bSandboxPty/resize', 'e2bSandboxPty/requestControl',
  'e2bSandboxPty/releaseControl', 'e2bSandboxPty/returnControl', 'e2bSandboxPty/disconnect', 'e2bSandboxPty/close',
]

class TestProvider implements PtyProvider {
  private nextPid = 700
  readonly callbacks = new Map<number, (data: Uint8Array) => void>()
  readonly inputs: { pid: number; data: Uint8Array }[] = []
  readonly kills = new Set<number>()

  async create(options: Parameters<PtyProvider['create']>[0]): Promise<PtyProviderHandle> {
    const pid = ++this.nextPid
    this.callbacks.set(pid, options.onData)
    return { pid, disconnect() {} }
  }
  async connect(pid: number, options: Parameters<PtyProvider['connect']>[1]): Promise<PtyProviderHandle> {
    this.callbacks.set(pid, options.onData)
    return { pid, disconnect() {} }
  }
  async sendInput(pid: number, data: Uint8Array): Promise<void> {
    this.inputs.push({ pid, data: new Uint8Array(data) })
  }
  async resize(): Promise<void> {}
  async kill(pid: number): Promise<boolean> { this.kills.add(pid); return true }
  emit(pid: number, data: Uint8Array): void { this.callbacks.get(pid)?.(data) }
}

interface HarnessClient {
  remote: { $mount(input: { package: string; descriptors: typeof import('../src/pty-wire.ts').ptyDescriptors }): Promise<() => Promise<void>>; e2bSandboxPty: PtyRemote }
  dispose(): Promise<unknown>
}

describe('PTY Remote authorization through Typert Gateway and Client Remote', () => {
  const cleanups: (() => Promise<void>)[] = []
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  })

  it('binds leases to peer, selection, source and PTY while preserving the byte wire', async () => {
    const host = new Context()
    const hostRegistry = host.plugin(TypertRegistry)
    await hostRegistry
    const access = host.plugin(RemoteAccessService)
    await access
    const gateway = host.plugin(TypertGatewayService)
    await gateway
    let granted = false
    let allowWatch = true
    let allowReturnControl = true
    const policy = host.inject(['remoteAccess'], scope => {
      scope.remoteAccess.registerPolicy('ptyguest', {
        bindings: () => {
          if (!granted) return []
          const permittedActions = actions.filter(action =>
            (allowWatch || action !== 'e2bSandboxPty/watch')
            && (allowReturnControl || action !== 'e2bSandboxPty/returnControl'))
          const role = { name: 'pty user', resource: 'session', actions: permittedActions }
          const sandboxRole = { name: 'pty sandbox', resource: 'sandbox', actions: permittedActions }
          const ptyRole = { name: 'pty user', resource: 'pty', actions: permittedActions }
          return [
            { role, resource: { kind: 'session', id: sessionId } },
            { role: sandboxRole, resource: { kind: 'sandbox', id: sandboxId } },
            { role: ptyRole, resource: { kind: 'pty', id: 'terminal-a' } },
            { role: ptyRole, resource: { kind: 'pty', id: 'terminal-b' } },
          ] as unknown as RemoteAccessBinding[]
        },
      })
    })
    await policy
    const provider = new TestProvider()
    const pty = new PtyRuntime(provider)
    let selectionLive = true
    const selectionAbort = new AbortController()
    const selectedContext = {
      pty,
      sandbox: {},
      signal: selectionAbort.signal,
      check: () => selectionLive && !selectionAbort.signal.aborted,
    } satisfies { pty: PtyRuntime; sandbox: object; signal: AbortSignal; check: () => boolean }
    const hostPlugin = host.plugin(scope => {
      servePty(scope, {
        async ptySelection(session, sandbox, selectedId, signal) {
          if (session !== sessionId || sandbox !== sandboxId || selectedId !== selectionId || signal.aborted || !selectionLive) return
          return selectedContext
        },
      } as never)
    })
    await hostPlugin
    cleanups.push(async () => { await host.fiber.dispose() })
    await vi.waitFor(() => expect(host.typert.local.get('e2bSandboxPty/input')).toBeDefined())
    const controller = host.get('e2bSandboxPty')
    const methods = remoteMethods(controller)
    expect(methods.find(method => method.method === 'watch')?.resources?.pty).toBeTypeOf('function')
    expect(methods.find(method => method.method === 'input')?.resources?.session).toBeTypeOf('function')

    const peers: { scope: PeerScope; abort: AbortController }[] = []
    const clients: HarnessClient[] = []
    const rpcErrors: string[] = []
    async function makeClient(id: string): Promise<HarnessClient> {
      const abort = new AbortController()
      const peerCtx = host.extend()
      const scope = {
        id: id as PeerId, ctx: peerCtx, principal: peerPrincipal, signal: abort.signal, interactions: 'none' as const,
        async dispose() { abort.abort() },
      } as PeerScope
      peers.push({ scope, abort })
      const client = new Context()
      const registry = client.plugin(TypertRegistry)
      await registry
      client.provide('connection', {
        interactions: 'none',
        rpc: {
          async call(_path: string, endpoint: string, payload: { args: Record<string, unknown> }, signal: AbortSignal) {
            const [namespace, method] = endpoint.split('/')
            try {
              return { ok: true, value: await host.typertGateway.invoke({ namespace, method, args: payload.args, signal, peer: scope }) }
            } catch (error) {
              rpcErrors.push(namespace + '/' + method + ': ' + String(error))
              throw error
            }
          },
          async *open(_path: string, endpoint: string, payload: { args: Record<string, unknown> }, signal: AbortSignal) {
            const [namespace, method] = endpoint.split('/')
            yield* await host.typertGateway.stream({ namespace, method, args: payload.args, signal, peer: scope })
          },
        },
      } as never)
      const service = client.plugin(clientGateway)
      await service
      const unmount = await client.remote.$mount({ package: 'dsh-e2b-sandbox', descriptors: (await import('../src/pty-wire.ts')).ptyDescriptors })
      const wrapper = client as unknown as HarnessClient
      clients.push(wrapper)
      cleanups.push(async () => { await unmount(); await service.dispose(); await registry.dispose(); await scope.dispose() })
      return wrapper
    }

    const first = await makeClient('peer-first')
    const second = await makeClient('peer-second')
    const remoteA = first.remote.e2bSandboxPty
    const remoteB = second.remote.e2bSandboxPty
    const timeout = () => AbortSignal.timeout(5_000)
    const longStreamTimeout = () => AbortSignal.timeout(75_000)

    const denied = await remoteA.open(sessionId, sandboxId, selectionId, { ptyId: 'terminal-a', cols: 80, rows: 24 }, timeout())
    expect(denied.ok).toBe(false)
    granted = true
    host.remoteAccess.invalidate(peerPrincipal)
    const opened = await remoteA.open(sessionId, sandboxId, selectionId, { ptyId: 'terminal-a', cols: 80, rows: 24, cwd: '/workspace' }, timeout())
    expect(opened, rpcErrors.join('\n')).toMatchObject({ ok: true, value: { ptyId: 'terminal-a', state: 'running' } })
    const secondPty = await remoteA.open(sessionId, sandboxId, selectionId, { ptyId: 'terminal-b', cols: 100, rows: 30 }, timeout())
    expect(secondPty.ok).toBe(true)

    const leaseResult = await remoteA.requestControl(sessionId, sandboxId, selectionId, 'terminal-a', 'user', timeout())
    expect(leaseResult.ok).toBe(true)
    if (!leaseResult.ok || !leaseResult.value) throw new Error('Expected a PTY control lease')
    const lease = leaseResult.value
    expect(lease).toMatchObject({ source: 'user', selectionId, ptyId: 'terminal-a' })

    const bytes = new Uint8Array([0, 3, 27, 255, 228, 184, 173])
    const input = await remoteA.input(sessionId, sandboxId, selectionId, 'terminal-a', lease, btoa(String.fromCharCode(...bytes)), timeout())
    expect(input).toEqual({ ok: true, value: 'ok' })
    expect(Array.from(provider.inputs.at(-1)?.data ?? [])).toEqual(Array.from(bytes))

    const forgedPty = await remoteA.input(sessionId, sandboxId, selectionId, 'terminal-b', lease, 'AA==', timeout())
    expect(forgedPty).toMatchObject({ ok: true, value: 'denied' })
    const forgedPeer = await remoteB.input(sessionId, sandboxId, selectionId, 'terminal-a', lease, 'AA==', timeout())
    expect(forgedPeer).toMatchObject({ ok: true, value: 'denied' })
    await expect(host.typertGateway.invoke({
      namespace: 'e2bSandboxPty', method: 'requestControl',
      args: { sessionId, sandboxId, selectionId, ptyId: 'terminal-a', source: 'agent' },
      peer: peers[0].scope, signal: timeout(),
    })).rejects.toThrow(/source/)

    const stream = remoteA.watch(sessionId, sandboxId, selectionId, 'terminal-a', longStreamTimeout())
    const reader = stream[Symbol.asyncIterator]()
    expect(decodeFrame((await reader.next()).value).type).toBe('state')
    provider.emit(701, bytes)
    const output = await reader.next()
    expect(output.done).toBe(false)
    expect(Array.from(decodeFrame(output.value).data ?? [])).toEqual(Array.from(bytes))
    await new Promise(resolve => setTimeout(resolve, 61_000))
    provider.emit(701, bytes)
    const outputAfterSixtyOneSeconds = await reader.next()
    expect(outputAfterSixtyOneSeconds.done).toBe(false)
    expect(Array.from(decodeFrame(outputAfterSixtyOneSeconds.value).data ?? [])).toEqual(Array.from(bytes))

    allowWatch = false
    host.remoteAccess.invalidate(peerPrincipal)
    await vi.waitFor(() => expect(reader.next()).resolves.toMatchObject({ done: true }), { timeout: 2_000 })
    allowWatch = true
    host.remoteAccess.invalidate(peerPrincipal)

    const wrongSelection = await remoteA.requestControl(sessionId, sandboxId, 'selection-old', 'terminal-a', 'user', timeout())
    expect(wrongSelection).toEqual({ ok: true, value: undefined })

    selectionLive = false
    host.remoteAccess.invalidate(peerPrincipal)
    const staleInput = await remoteA.input(sessionId, sandboxId, selectionId, 'terminal-a', lease, 'AA==', timeout())
    expect(staleInput).toMatchObject({ ok: true, value: 'denied' })
    await vi.waitFor(() => expect(reader.next()).resolves.toMatchObject({ done: true }), { timeout: 2_000 })
    expect(provider.inputs).toHaveLength(1)

    selectionLive = true
    const nextLease = await remoteA.requestControl(sessionId, sandboxId, selectionId, 'terminal-a', 'user', timeout())
    expect(nextLease.ok).toBe(true)
    if (!nextLease.ok || !nextLease.value) throw new Error('Expected a second control lease')

    allowReturnControl = false
    host.remoteAccess.invalidate(peerPrincipal)
    const unauthorizedReturn = await remoteA.returnControl(sessionId, sandboxId, selectionId, 'terminal-a', nextLease.value, timeout())
    expect(unauthorizedReturn.ok).toBe(false)
    allowReturnControl = true
    host.remoteAccess.invalidate(peerPrincipal)
    const returned = await remoteA.returnControl(sessionId, sandboxId, selectionId, 'terminal-a', nextLease.value, timeout())
    expect(returned).toEqual({ ok: true, value: 'ok' })

    const finalLease = await remoteA.requestControl(sessionId, sandboxId, selectionId, 'terminal-a', 'user', timeout())
    expect(finalLease.ok).toBe(true)
    peers[0].abort.abort()
    await vi.waitFor(() => expect(pty.snapshot({ sessionId, sandboxId, ptyId: 'terminal-a' }).controller).toBe('agent'))
    await pty.dispose()
  }, 80_000)
})
