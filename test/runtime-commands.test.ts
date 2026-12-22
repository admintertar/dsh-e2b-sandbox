import { expect, it, vi } from 'vitest'
import type { Sandbox } from 'e2b'
import { CommandOutputStore } from '../src/commands/output-store.js'
import { MAX_COMMAND_RESULT_CHARS } from '../src/commands/result-buffer.js'
import type { CommandTarget } from '../src/commands/types.js'
import { CommandManager } from '../src/runtime/commands.js'

it('runs two commands independently and stops only the selected handle', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const handles = new Map<string, { kill(): Promise<boolean>; complete(value: { exitCode: number; stdout: string; stderr: string }): void }>()
  const options = new Map<string, { onStdout(text: string): void; onStderr(text: string): void }>()
  const sandbox = {
    commands: {
      async start(command: string, opts: { onStdout(text: string): void; onStderr(text: string): void }) {
        const wait = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
        const handle = { kill: vi.fn(async () => true), wait: () => wait.promise, _stdout: '', _stderr: '' }
        handles.set(command, { kill: handle.kill, complete: wait.resolve })
        options.set(command, opts)
        return handle
      },
    },
  } as unknown as Sandbox
  const agentAbort = new AbortController()
  const first: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'A' }
  const second: CommandTarget = { ...first, commandId: 'B' }
  const redact = (error: unknown) => error instanceof Error ? error : new Error(String(error))
  const commandA = manager.run(sandbox, first, 'A', undefined, agentAbort.signal, () => true, redact)
  const commandB = manager.run(sandbox, second, 'B', undefined, agentAbort.signal, () => true, redact)
  await vi.waitFor(() => expect(handles.size).toBe(2))
  options.get('A')!.onStdout('building A')
  options.get('B')!.onStderr('warning B')
  expect(output.snapshot(first)?.chunks[0].text).toBe('building A')
  expect(output.snapshot(second)?.chunks[0].text).toBe('warning B')

  await expect(manager.stop(first, new AbortController().signal, () => true, () => true)).resolves.toBe('ok')
  await expect(manager.stop(first, new AbortController().signal, () => true, () => true)).resolves.toBe('ok')
  expect(handles.get('A')!.kill).toHaveBeenCalledTimes(1)
  expect(handles.get('B')!.kill).not.toHaveBeenCalled()

  handles.get('A')!.complete({ exitCode: 137, stdout: '', stderr: '' })
  handles.get('B')!.complete({ exitCode: 0, stdout: '', stderr: '' })
  await expect(commandA).resolves.toMatchObject({ exitCode: 137 })
  await expect(commandB).resolves.toMatchObject({ exitCode: 0 })
  expect(output.snapshot(first)?.status).toBe('canceled')
  expect(output.snapshot(second)?.status).toBe('done')
})

it('waits for an in-flight Stop before reporting success to a second caller', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const killed = Promise.withResolvers<boolean>()
  const completed = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
  const started = Promise.withResolvers<void>()
  const kill = vi.fn(() => killed.promise)
  const sandbox = { commands: { async start() {
    started.resolve()
    return { _stdout: '', _stderr: '', kill, wait: () => completed.promise }
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'double-stop' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await started.promise
  await vi.waitFor(() => expect(output.snapshot(target)?.status).toBe('running'))
  const firstStop = manager.stop(target, new AbortController().signal, () => true, () => true)
  await vi.waitFor(() => expect(kill).toHaveBeenCalledTimes(1))
  let secondSettled = false
  const secondStop = manager.stop(target, new AbortController().signal, () => true, () => true).then(result => {
    secondSettled = true
    return result
  })
  await Promise.resolve()
  expect(secondSettled).toBe(false)

  killed.resolve(true)
  await expect(firstStop).resolves.toBe('ok')
  await expect(secondStop).resolves.toBe('ok')
  expect(kill).toHaveBeenCalledTimes(1)
  completed.resolve({ exitCode: 137, stdout: '', stderr: '' })
  await expect(command).resolves.toMatchObject({ exitCode: 137 })
})

it('keeps a command running when its output watcher closes', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const wait = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
  const kill = vi.fn(async () => true)
  let onStdout!: (text: string) => void
  const sandbox = { commands: { async start(_command: string, options: { onStdout(text: string): void }) {
    onStdout = options.onStdout
    return { _stdout: '', _stderr: '', kill, wait: () => wait.promise }
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'watcher-detach' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(onStdout).toBeDefined())
  const controller = new AbortController()
  const watcher = manager.watch(target, controller.signal, () => true, () => true)[Symbol.asyncIterator]()
  expect((await watcher.next()).value?.status).toBe('running')

  controller.abort()
  await watcher.next()
  onStdout('still running after details close')
  expect(output.snapshot(target)?.chunks[0].text).toBe('still running after details close')
  expect(kill).not.toHaveBeenCalled()

  wait.resolve({ exitCode: 0, stdout: '', stderr: '' })
  await expect(command).resolves.toMatchObject({ exitCode: 0 })
})

it('waits for a command handle before stopping a process that is still starting', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const start = Promise.withResolvers<{ _stdout: string; _stderr: string; kill(): Promise<boolean>; wait(): Promise<{ exitCode: number; stdout: string; stderr: string }> }>()
  const wait = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
  let startOptions: { signal?: AbortSignal } | undefined
  const kill = vi.fn(async () => true)
  const sandbox = { commands: {
    start(_command: string, options: { signal?: AbortSignal }) {
      startOptions = options
      return start.promise
    },
  } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'starting' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(startOptions).toBeDefined())
  const stopping = manager.stop(target, new AbortController().signal, () => true, () => true)
  expect(startOptions?.signal).toBeUndefined()
  start.resolve({ _stdout: '', _stderr: '', kill, wait: () => wait.promise })
  await expect(stopping).resolves.toBe('ok')
  expect(kill).toHaveBeenCalledTimes(1)
  wait.resolve({ exitCode: 137, stdout: '', stderr: '' })
  await expect(command).resolves.toMatchObject({ exitCode: 137 })
  expect(output.snapshot(target)?.status).toBe('canceled')
})

it('registers output before sandbox resolution and lets Stop prevent process start', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const selected = Promise.withResolvers<Sandbox>()
  const start = vi.fn()
  const sandbox = { commands: { start } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'pending-selection' }
  const command = manager.run(selected.promise, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  expect(output.snapshot(target)?.status).toBe('running')
  const watcher = output.watch(target, new AbortController().signal)[Symbol.asyncIterator]()
  expect((await watcher.next()).value).toMatchObject({ status: 'running' })
  await expect(manager.stop(target, new AbortController().signal, () => true, () => true)).resolves.toBe('ok')
  selected.resolve(sandbox)
  await expect(command).resolves.toMatchObject({ exitCode: 130 })
  expect(start).not.toHaveBeenCalled()
  await watcher.return?.()
})

it('keeps the natural exit result when kill reports that the process already finished', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const wait = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
  let handle!: { kill(): Promise<boolean>; wait(): Promise<{ exitCode: number; stdout: string; stderr: string }>; _stdout: string; _stderr: string }
  let onStdout!: (text: string) => void
  const sandbox = { commands: { async start(_command: string, options: { onStdout(text: string): void }) {
    onStdout = options.onStdout
    handle = { async kill() { return false }, wait: () => wait.promise, _stdout: '', _stderr: '' }
    return handle
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'already-done' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(handle).toBeDefined())
  handle._stdout = 'done'
  onStdout('done')
  wait.resolve({ exitCode: 0, stdout: 'done', stderr: '' })
  await expect(manager.stop(target, new AbortController().signal, () => true, () => true)).resolves.toBe('finished')
  await expect(command).resolves.toMatchObject({ exitCode: 0, stdout: 'done' })
  expect(output.snapshot(target)?.status).toBe('done')
})

it('rechecks authorization before killing a handle returned after access is revoked', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const start = Promise.withResolvers<{ _stdout: string; _stderr: string; kill(): Promise<boolean>; wait(): Promise<{ exitCode: number; stdout: string; stderr: string }> }>()
  const wait = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
  const kill = vi.fn(async () => true)
  let allowed = true
  let startOptions: { onStdout(text: string): void } | undefined
  const sandbox = { commands: { start(_command: string, options: { onStdout(text: string): void }) {
    startOptions = options
    return start.promise
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'revoked' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(startOptions).toBeDefined())
  const stopping = manager.stop(target, new AbortController().signal, () => allowed, () => true)
  allowed = false
  start.resolve({ _stdout: '', _stderr: '', kill, wait: () => wait.promise })
  await expect(stopping).resolves.toBe('stale')
  expect(kill).not.toHaveBeenCalled()
  wait.resolve({ exitCode: 0, stdout: '', stderr: '' })
  await expect(command).resolves.toMatchObject({ exitCode: 0 })
})

it('keeps command completion accurate when access is revoked during kill', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const wait = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
  const kill = Promise.withResolvers<boolean>()
  let allowed = true
  let handle!: { kill(): Promise<boolean>; wait(): Promise<{ exitCode: number; stdout: string; stderr: string }>; _stdout: string; _stderr: string }
  const sandbox = { commands: { async start() {
    handle = { kill: () => kill.promise, wait: () => wait.promise, _stdout: '', _stderr: '' }
    return handle
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'revoked-during-kill' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(handle).toBeDefined())
  const stopping = manager.stop(target, new AbortController().signal, () => allowed, () => true)
  allowed = false
  kill.resolve(true)
  await expect(stopping).resolves.toBe('stale')
  wait.resolve({ exitCode: 137, stdout: '', stderr: '' })
  await expect(command).resolves.toMatchObject({ exitCode: 137 })
  expect(output.snapshot(target)?.status).toBe('canceled')
})

it('rejects stale callbacks after a selection change without exposing their text', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  let current = true
  let onStdout!: (text: string) => void
  let resolveWait!: (value: { exitCode: number; stdout: string; stderr: string }) => void
  let handle!: { _stdout: string; _stderr: string; kill(): Promise<boolean>; wait(): Promise<{ exitCode: number; stdout: string; stderr: string }> }
  const sandbox = { commands: { async start(_command: string, opts: { onStdout(text: string): void }) {
    onStdout = opts.onStdout
    let resolve!: (value: { exitCode: number; stdout: string; stderr: string }) => void
    const wait = new Promise<{ exitCode: number; stdout: string; stderr: string }>(done => { resolve = done })
    resolveWait = resolve
    handle = { _stdout: '', _stderr: '', async kill() { return true }, wait: () => wait }
    return handle
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'old', commandId: 'old' }
  const pending = manager.run(sandbox, target, 'build', undefined, new AbortController().signal,
    () => current, error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(handle).toBeDefined())
  await new Promise(resolve => setTimeout(resolve, 0))
  handle._stdout = 'x'.repeat(90_000)
  current = false
  onStdout('private stale chunk')
  expect(output.snapshot(target)?.chunks).toEqual([])
  expect(handle._stdout.length).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
  resolveWait({ exitCode: 0, stdout: '', stderr: '' })
  await expect(pending).rejects.toThrow(/selection changed/)
})

it('keeps an authorized stop intent after its signal aborts before the handle is ready', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const start = Promise.withResolvers<{ _stdout: string; _stderr: string; kill(): Promise<boolean>; wait(): Promise<{ exitCode: number; stdout: string; stderr: string }> }>()
  const wait = Promise.withResolvers<{ exitCode: number; stdout: string; stderr: string }>()
  const kill = vi.fn(async () => true)
  let startOptions: { onStdout(text: string): void } | undefined
  const sandbox = { commands: { start(_command: string, options: { onStdout(text: string): void }) {
    startOptions = options
    return start.promise
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'stop-timeout' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(startOptions).toBeDefined())

  const stopSignal = new AbortController()
  const stopping = manager.stop(target, stopSignal.signal, () => true, () => true)
  stopSignal.abort()
  await expect(stopping).resolves.toBe('pending')
  await expect(manager.stop(target, new AbortController().signal, () => true, () => true)).resolves.toBe('pending')

  start.resolve({ _stdout: '', _stderr: '', kill, wait: () => wait.promise })
  await vi.waitFor(() => expect(kill).toHaveBeenCalledTimes(1))
  wait.resolve({ exitCode: 137, stdout: '', stderr: '' })
  await expect(command).resolves.toMatchObject({ exitCode: 137 })
  expect(output.snapshot(target)?.status).toBe('canceled')
})

it('keeps a failed start visible when Stop is waiting for its handle', async () => {
  const output = new CommandOutputStore()
  const manager = new CommandManager(output)
  const start = Promise.withResolvers<never>()
  let startOptions: { onStdout(text: string): void } | undefined
  const sandbox = { commands: { start(_command: string, options: { onStdout(text: string): void }) {
    startOptions = options
    return start.promise
  } } } as unknown as Sandbox
  const target: CommandTarget = { sessionId: 's', sandboxId: 'A', selectionId: 'sel', commandId: 'failed-start' }
  const command = manager.run(sandbox, target, 'A', undefined, new AbortController().signal, () => true,
    error => error instanceof Error ? error : new Error(String(error)))
  await vi.waitFor(() => expect(startOptions).toBeDefined())
  const stopping = manager.stop(target, new AbortController().signal, () => true, () => true)
  const commandFailure = expect(command).rejects.toThrow('start failed')
  start.reject(new Error('start failed'))
  await expect(stopping).resolves.toBe('failed')
  await commandFailure
  expect(output.snapshot(target)?.status).toBe('failed')
})
