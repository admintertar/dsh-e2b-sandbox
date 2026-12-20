import { expect, it, vi } from 'vitest'
import { CommandExitError } from 'e2b'
import { e2bPtyProvider, PTY_IDENTITY_ENV } from '../src/runtime/pty-provider.js'

it('uses a PTY identity marker and keeps E2B stream and input bytes intact', async () => {
  const create = vi.fn(async (_options: { onData(bytes: Uint8Array): void }) => ({ pid: 71, async disconnect() {} }))
  const connect = vi.fn(async (_pid: number, _options: { onData(bytes: Uint8Array): void }) => ({ pid: 71, async disconnect() {} }))
  const sendInput = vi.fn(async () => {})
  const resize = vi.fn(async () => {})
  const kill = vi.fn(async () => true)
  const provider = e2bPtyProvider({
    pty: { create, connect, sendInput, resize, kill },
    commands: { async list() { return [] } },
  })
  const onData = vi.fn()
  const created = await provider.create({ identityMarker: 'pty-identity', cwd: '/work', cols: 90, rows: 30 }, onData)
  expect(create.mock.calls[0][0]).toMatchObject({
    cwd: '/work', cols: 90, rows: 30, envs: { [PTY_IDENTITY_ENV]: 'pty-identity' },
    timeoutMs: 0, requestTimeoutMs: 15_000,
  })
  const output = Uint8Array.from([0xe4, 0xbd, 0xa0, 0x1b])
  create.mock.calls[0][0].onData(output)
  expect(onData).toHaveBeenCalledWith(output)
  const connected = await provider.connect(71, onData)
  expect(connect.mock.calls[0][1]).toMatchObject({ timeoutMs: 0, requestTimeoutMs: 15_000 })
  expect(created.pid).toBe(71)
  expect(connected.pid).toBe(71)
  const bytes = Uint8Array.from([0, 0xe4, 0xbd, 0xa0, 0xff])
  await provider.sendInput(71, bytes)
  expect(sendInput.mock.calls[0][1]).toBe(bytes)
  await provider.resize(71, 90, 30)
  expect(resize.mock.calls[0][1]).toEqual({ cols: 90, rows: 30 })
  await expect(provider.kill(71)).resolves.toBe(true)
  expect(kill).toHaveBeenCalledOnce()
})

it.each(['create', 'connect'] as const)('stops forwarding caller abort after the %s handshake', async kind => {
  const handle = { pid: 71, async disconnect() {} }
  const create = vi.fn(async (_options: Record<string, unknown>) => handle)
  const connect = vi.fn(async (_pid: number, _options?: Record<string, unknown>) => handle)
  const provider = e2bPtyProvider({
    pty: { create, connect, async sendInput() {}, async resize() {}, async kill() { return true } },
    commands: { async list() { return [] } },
  })
  const caller = new AbortController()
  const connection = kind === 'create'
    ? await provider.create({ identityMarker: 'pty-identity', cols: 80, rows: 24, signal: caller.signal }, () => {})
    : await provider.connect(71, () => {}, caller.signal)
  const options = kind === 'create' ? create.mock.calls[0][0] : connect.mock.calls[0][1]
  const handshakeSignal = options?.signal as AbortSignal
  caller.abort()
  expect(handshakeSignal.aborted).toBe(false)
  await provider.disconnect(connection)
})

it.each(['create', 'connect'] as const)('cancels a pending %s handshake when the caller aborts', async kind => {
  let handshakeSignal: AbortSignal | undefined
  const waitForAbort = (signal?: AbortSignal) => {
    handshakeSignal = signal
    return new Promise<{ pid: number }>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  }
  const provider = e2bPtyProvider({
    pty: {
      create: options => waitForAbort(options.signal as AbortSignal | undefined),
      connect: (_pid, options) => waitForAbort(options?.signal as AbortSignal | undefined),
      async sendInput() {}, async resize() {}, async kill() { return true },
    },
    commands: { async list() { return [] } },
  })
  const caller = new AbortController()
  const pending = kind === 'create'
    ? provider.create({ identityMarker: 'pty-identity', cols: 80, rows: 24, signal: caller.signal }, () => {})
    : provider.connect(71, () => {}, caller.signal)
  caller.abort(new Error('caller cancelled handshake'))
  await expect(pending).rejects.toThrow('caller cancelled handshake')
  expect(handshakeSignal?.aborted).toBe(true)
})

it('recognizes the SDK CommandExitError instance as a completed PTY', async () => {
  const error = new CommandExitError({ exitCode: 23, stdout: '', stderr: '', error: 'shell exited' })
  const handle = { pid: 71, async disconnect() {}, wait: () => Promise.reject(error) }
  const provider = e2bPtyProvider({
    pty: { async create() { return handle }, async connect() { return handle }, async sendInput() {},
      async resize() {}, async kill() { return true } },
    commands: { async list() { return [] } },
  })
  const connection = await provider.create({ identityMarker: 'pty-identity', cols: 80, rows: 24 }, () => {})
  await expect(connection.completion).resolves.toEqual({ state: 'exited', exitCode: 23 })
})
