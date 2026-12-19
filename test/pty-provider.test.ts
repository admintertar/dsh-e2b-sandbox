import { describe, expect, it, vi } from 'vitest'
import { CommandExitError, SandboxError, type Sandbox } from 'e2b'
import { SandboxPtyProvider } from '../src/pty-provider.ts'
import type { PtyProviderHandle } from '../src/pty-runtime.ts'

const identityKey = 'DSH_INTERNAL_PTY_IDENTITY'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((settle, fail) => { resolve = settle; reject = fail })
  return { promise, resolve, reject }
}

function sandboxMock(handles: { create?: PtyProviderHandle; connect?: PtyProviderHandle } = {}) {
  const processList: { pid: number; envs: Record<string, string> }[] = []
  const sandbox = {
    sandboxId: 'sandbox-a',
    pty: {
      create: vi.fn(async (options: { envs: Record<string, string>; timeoutMs: number; signal: AbortSignal; onData: (data: Uint8Array) => void }) => {
        processList.push({ pid: 412, envs: options.envs })
        return handles.create ?? { pid: 412, disconnect: vi.fn() }
      }),
      connect: vi.fn(async (_pid: number, options: { timeoutMs: number; signal: AbortSignal; onData: (data: Uint8Array) => void }) => handles.connect ?? ({
        pid: 412, disconnect: vi.fn(), options,
      })),
      sendInput: vi.fn(async () => {}),
      resize: vi.fn(async () => {}),
      kill: vi.fn(async () => true),
    },
    commands: { list: vi.fn(async () => processList) },
  }
  return { sandbox: sandbox as unknown as Sandbox, processList }
}

describe('Sandbox PTY provider', () => {
  it('sets timeoutMs to zero and binds reconnect to the original process identity', async () => {
    const { sandbox, processList } = sandboxMock()
    const provider = new SandboxPtyProvider(sandbox)
    const lifetime = new AbortController().signal
    const handle = await provider.create({
      cols: 80, rows: 24, timeoutMs: 15_000, signal: lifetime, envs: { LANG: 'C.UTF-8' }, onData: () => {},
    })

    expect(sandbox.pty.create).toHaveBeenCalledWith(expect.objectContaining({
      timeoutMs: 0, signal: lifetime, envs: expect.objectContaining({ LANG: 'C.UTF-8' }),
    }))
    const marker = processList[0].envs[identityKey]
    expect(marker).toEqual(expect.any(String))
    expect(marker).not.toBe('')

    await provider.connect(handle.pid, { timeoutMs: 20_000, signal: lifetime, onData: () => {} })
    expect(sandbox.commands.list).toHaveBeenCalledWith({ signal: lifetime })
    expect(sandbox.pty.connect).toHaveBeenCalledWith(412, expect.objectContaining({ timeoutMs: 0, signal: lifetime }))

    processList[0].envs[identityKey] = 'reused-pid-from-another-process'
    await expect(provider.connect(handle.pid, { signal: lifetime, onData: () => {} }))
      .rejects.toMatchObject({ name: 'ProcessNotFoundError' })
    expect(sandbox.pty.connect).toHaveBeenCalledTimes(1)
  })

  it('uses the independent runtime signal for data operations and forgets a killed PID', async () => {
    const { sandbox } = sandboxMock()
    const provider = new SandboxPtyProvider(sandbox)
    const lifetime = new AbortController().signal
    const handle = await provider.create({ cols: 80, rows: 24, signal: lifetime, onData: () => {} })

    await provider.sendInput(handle.pid, new Uint8Array([0, 255]), { signal: lifetime })
    await provider.resize(handle.pid, { cols: 100, rows: 30 }, { signal: lifetime })
    expect(sandbox.pty.sendInput).toHaveBeenCalledWith(412, new Uint8Array([0, 255]), { signal: lifetime })
    expect(sandbox.pty.resize).toHaveBeenCalledWith(412, { cols: 100, rows: 30 }, { signal: lifetime })
    await expect(provider.kill(handle.pid, { signal: lifetime })).resolves.toBe(true)
    await expect(provider.connect(handle.pid, { signal: lifetime, onData: () => {} }))
      .rejects.toMatchObject({ name: 'ProcessNotFoundError' })
  })

  it('rejects input and resize when the original PID identity has been replaced', async () => {
    const { sandbox, processList } = sandboxMock()
    const provider = new SandboxPtyProvider(sandbox)
    const lifetime = new AbortController().signal
    const handle = await provider.create({ cols: 80, rows: 24, signal: lifetime, onData: () => {} })
    processList[0].envs[identityKey] = 'a different process reused this PID'

    await expect(provider.sendInput(handle.pid, new Uint8Array([65]), { signal: lifetime }))
      .rejects.toMatchObject({ name: 'ProcessNotFoundError' })
    await expect(provider.resize(handle.pid, { cols: 100, rows: 30 }, { signal: lifetime }))
      .rejects.toMatchObject({ name: 'ProcessNotFoundError' })
    expect(sandbox.pty.sendInput).not.toHaveBeenCalled()
    expect(sandbox.pty.resize).not.toHaveBeenCalled()
  })

  it.each(['create', 'connect'] as const)('forgets a confirmed exit from a %s handle', async source => {
    const exited = deferred<{ exitCode: number }>()
    const handle = { pid: 412, wait: vi.fn(() => exited.promise) }
    const { sandbox } = sandboxMock({ [source]: handle })
    const provider = new SandboxPtyProvider(sandbox)
    await provider.create({ cols: 80, rows: 24, onData: () => {} })
    if (source === 'connect') await provider.connect(412, { onData: () => {} })

    exited.resolve({ exitCode: 0 })
    await vi.waitFor(() => expect(handle.wait).toHaveResolved())
    await expect(provider.sendInput(412, new Uint8Array([65])))
      .rejects.toMatchObject({ name: 'ProcessNotFoundError' })
    expect(sandbox.pty.sendInput).not.toHaveBeenCalled()
  })

  it('forgets a PID after a confirmed nonzero CommandExitError', async () => {
    const exited = deferred<{ exitCode: number }>()
    const handle = { pid: 412, wait: vi.fn(() => exited.promise) }
    const { sandbox } = sandboxMock({ create: handle })
    const provider = new SandboxPtyProvider(sandbox)
    await provider.create({ cols: 80, rows: 24, onData: () => {} })

    exited.reject(new CommandExitError({ exitCode: 7, error: 'shell exited', stdout: '', stderr: '' }))
    await expect(exited.promise).rejects.toBeInstanceOf(CommandExitError)
    await expect(provider.connect(412, { onData: () => {} }))
      .rejects.toMatchObject({ name: 'ProcessNotFoundError' })
    expect(sandbox.pty.connect).not.toHaveBeenCalled()
  })

  it.each([
    new TypeError('network stream lost'),
    new SandboxError('Process exited without a result'),
  ])('retains the PID identity after an unconfirmed wait failure %s', async error => {
    const ended = deferred<{ exitCode: number }>()
    const handle = { pid: 412, wait: vi.fn(() => ended.promise) }
    const { sandbox } = sandboxMock({ create: handle })
    const provider = new SandboxPtyProvider(sandbox)
    await provider.create({ cols: 80, rows: 24, onData: () => {} })

    ended.reject(error)
    await expect(ended.promise).rejects.toBe(error)
    await expect(provider.connect(412, { onData: () => {} })).resolves.toMatchObject({ pid: 412 })
    await expect(provider.sendInput(412, new Uint8Array([65]))).resolves.toBeUndefined()
    expect(sandbox.pty.sendInput).toHaveBeenCalledTimes(1)
  })

  it('preserves a newer PID identity when an older handle reports a late exit', async () => {
    const exited = deferred<{ exitCode: number }>()
    const handles = { create: { pid: 412, wait: vi.fn(() => exited.promise) } as PtyProviderHandle }
    const { sandbox, processList } = sandboxMock(handles)
    const provider = new SandboxPtyProvider(sandbox)
    await provider.create({ cols: 80, rows: 24, onData: () => {} })
    const oldWait = handles.create.wait!
    processList.length = 0
    handles.create = { pid: 412 }
    await provider.create({ cols: 80, rows: 24, onData: () => {} })

    exited.resolve({ exitCode: 0 })
    await vi.waitFor(() => expect(oldWait).toHaveResolved())
    await expect(provider.sendInput(412, new Uint8Array([65]))).resolves.toBeUndefined()
    expect(sandbox.pty.sendInput).toHaveBeenCalledTimes(1)
  })

  it('accepts a refreshed handle for the same sandbox and rejects another sandbox', async () => {
    const first = sandboxMock().sandbox
    const refreshed = sandboxMock().sandbox
    const provider = new SandboxPtyProvider(first)
    provider.setSandbox(refreshed)
    const other = { ...refreshed, sandboxId: 'sandbox-b' } as Sandbox

    expect(() => provider.setSandbox(other)).toThrow('different sandbox')
    await provider.create({ cols: 80, rows: 24, onData: () => {} })
    expect(refreshed.pty.create).toHaveBeenCalledTimes(1)
    expect(first.pty.create).not.toHaveBeenCalled()
  })
})
