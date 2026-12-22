import { randomUUID } from 'node:crypto'
import { CommandExitError, type Sandbox } from 'e2b'
import { CommandOutputStore, MAX_COMMAND_ENTRIES, MAX_COMMAND_SESSIONS } from '../commands/output-store.js'
import { CommandResultBuffer } from '../commands/result-buffer.js'
import type { CommandSnapshot, CommandTarget } from '../commands/types.js'
import { PLUGIN_ID } from '../plugin-id.js'

interface CommandHandle {
  _stdout: string
  _stderr: string
  kill(): Promise<boolean>
  wait(): Promise<{ exitCode: number; stdout: string; stderr: string }>
}

interface CommandStartOptions {
  cwd: string | undefined
  timeoutMs: number
  onStdout(text: string): void
  onStderr(text: string): void
}

/** E2B 2.51 types its only streaming callback entry point as private. */
interface StreamingCommands {
  start(command: string, options: CommandStartOptions): Promise<CommandHandle>
}

interface RunningCommand {
  readonly target: CommandTarget
  startPromise?: Promise<CommandHandle>
  stopAttempt?: Promise<'ok' | 'pending' | 'finished' | 'stale' | 'failed'>
  handle?: CommandHandle
  killPromise?: Promise<boolean>
  stopping: boolean
  stopReason?: 'user' | 'agent' | 'selection' | 'dispose'
  stopAllowed?: () => boolean
  stopSelectionValid?: () => boolean
}

/** Owns each process separately from its panel subscribers. */
export class CommandManager {
  private readonly commands = new Set<RunningCommand>()

  constructor(private readonly output: CommandOutputStore) {}

  async run(
    sandbox: Sandbox | Promise<Sandbox>, target: CommandTarget, command: string, cwd: string | undefined, signal: AbortSignal,
    isSelected: () => boolean, redact: (error: unknown) => Error,
  ) {
    signal.throwIfAborted()
    const sessionCommands = [...this.commands].filter(entry => entry.target.sessionId === target.sessionId)
    if (sessionCommands.length >= MAX_COMMAND_SESSIONS || this.commands.size >= MAX_COMMAND_ENTRIES) {
      throw new Error('Too many commands are already running')
    }
    const result = new CommandResultBuffer()
    this.output.begin(target)
    const entry: RunningCommand = { target, stopping: false }
    this.commands.add(entry)
    const abort = () => {
      if (entry.stopReason === 'selection' || entry.stopReason === 'dispose') return
      entry.stopping = true
      entry.stopReason = 'agent'
      entry.stopAllowed = undefined
      entry.stopSelectionValid = undefined
      this.output.status(target, 'stopping')
      if (entry.handle) void this.kill(entry).catch(() => this.resetFailedStop(entry))
    }
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    let handle: CommandHandle | undefined
    try {
      const selectedSandbox = await sandbox
      if (signal.aborted) throw signal.reason ?? new Error('Command canceled before start')
      if (entry.stopping) {
        this.output.status(target, 'canceled', 130)
        return result.result(130)
      }
      if (!isSelected()) throw new Error(PLUGIN_ID + ': command selection changed')
      entry.startPromise = (selectedSandbox.commands as unknown as StreamingCommands).start(command, {
        cwd, timeoutMs: 115_000,
        onStdout: text => {
          if (handle) result.truncateSdkOutput(handle)
          if (!isSelected()) return
          if (!entry.stopping && this.output.snapshot(target)?.status === 'stopping') this.output.status(target, 'running')
          result.appendStdout(text)
          this.output.append(target, 'stdout', text)
        },
        onStderr: text => {
          if (handle) result.truncateSdkOutput(handle)
          if (!isSelected()) return
          if (!entry.stopping && this.output.snapshot(target)?.status === 'stopping') this.output.status(target, 'running')
          result.appendStderr(text)
          this.output.append(target, 'stderr', text)
        },
      })
      handle = await entry.startPromise
      entry.handle = handle
      result.truncateSdkOutput(handle)
      if (entry.stopping && entry.stopReason !== 'user') await this.kill(entry)
      if (entry.stopping && entry.stopReason === 'user' && !entry.killPromise) {
        if (entry.stopAllowed?.() && entry.stopSelectionValid?.()) await this.kill(entry)
        else this.clearUserStop(entry, false)
      }
      if (!isSelected() || signal.aborted) {
        if (!entry.killPromise) await this.kill(entry)
        throw new Error('Command selection changed before the process was ready')
      }
      const completed = await handle.wait()
      if (entry.stopAttempt) await entry.stopAttempt
      if (!isSelected() || (signal.aborted && !entry.stopping)) throw new Error(PLUGIN_ID + ': command selection changed')
      if (entry.stopping) {
        this.output.status(target, 'canceled', completed.exitCode)
        return result.result(completed.exitCode)
      }
      this.output.status(target, 'done', completed.exitCode)
      return result.result(completed.exitCode)
    } catch (error) {
      if (entry.stopAttempt) await entry.stopAttempt
      if (signal.aborted) {
        this.output.status(target, 'canceled', error instanceof CommandExitError ? error.exitCode : undefined)
        throw error
      }
      if (entry.stopping && entry.stopReason !== 'user') {
        const code = error instanceof CommandExitError ? error.exitCode : 130
        this.output.status(target, 'canceled', code)
        return result.result(code)
      }
      if (entry.stopping && error instanceof CommandExitError) {
        this.output.status(target, 'canceled', error.exitCode)
        return result.result(error.exitCode)
      }
      if (entry.stopping) {
        this.resetFailedStop(entry)
        throw redact(error)
      }
      if (error instanceof CommandExitError) {
        if (!isSelected()) throw error
        this.output.status(target, 'failed', error.exitCode)
        return result.result(error.exitCode)
      }
      if (isSelected()) this.output.status(target, 'failed')
      throw redact(error)
    } finally {
      signal.removeEventListener('abort', abort)
      this.commands.delete(entry)
      const snapshot = this.output.snapshot(target)
      if (snapshot?.status === 'running' || snapshot?.status === 'stopping') {
        this.output.status(target, entry.stopping || signal.aborted ? 'canceled' : 'failed')
      }
    }
  }

  async stop(
    target: CommandTarget, signal: AbortSignal, allowed: () => boolean, isSelected: () => boolean,
  ): Promise<'ok' | 'pending' | 'finished' | 'stale' | 'failed'> {
    if (signal.aborted || !allowed()) return 'stale'
    const entry = [...this.commands].find(command => this.same(command.target, target))
    if (!entry || !isSelected() || !allowed()) return 'stale'
    if (entry.stopAttempt) {
      const result = await entry.stopAttempt
      return signal.aborted || !allowed() || !isSelected() ? 'stale' : result
    }
    if (entry.stopping) {
      return entry.stopReason === 'user' && !entry.handle && entry.startPromise ? 'pending' : 'ok'
    }
    entry.stopping = true
    entry.stopReason = 'user'
    entry.stopAllowed = allowed
    entry.stopSelectionValid = isSelected
    this.output.status(target, 'stopping')
    const attempt = this.stopEntry(entry, signal, allowed, isSelected)
    entry.stopAttempt = attempt
    try {
      return await attempt
    } finally {
      if (entry.stopAttempt === attempt) entry.stopAttempt = undefined
    }
  }

  private async stopEntry(
    entry: RunningCommand, signal: AbortSignal, allowed: () => boolean, isSelected: () => boolean,
  ): Promise<'ok' | 'pending' | 'finished' | 'stale' | 'failed'> {
    if (!entry.handle && !entry.startPromise) {
      this.output.status(entry.target, 'canceled', 130)
      return 'ok'
    }
    try {
      const handle = entry.handle ?? await this.waitForHandle(entry, signal)
      if (!handle) {
        if (!allowed() || !isSelected()) {
          this.clearUserStop(entry, false)
          return 'stale'
        }
        return 'pending'
      }
      if (!allowed() || !isSelected()) {
        this.clearUserStop(entry, false)
        return 'stale'
      }
      entry.handle = handle
      const killed = await this.kill(entry)
      if (!allowed() || !isSelected()) {
        if (!killed) this.clearUserStop(entry, false)
        return 'stale'
      }
      if (!killed) this.clearUserStop(entry)
      if (signal.aborted) return 'stale'
      return killed ? 'ok' : 'finished'
    } catch {
      if (entry.stopReason === 'user') {
        if (!allowed() || !isSelected()) {
          this.clearUserStop(entry, false)
          return 'stale'
        }
        if (!entry.handle) {
          entry.killPromise = undefined
          entry.stopping = false
          entry.stopReason = undefined
          entry.stopAllowed = undefined
          entry.stopSelectionValid = undefined
          return 'failed'
        }
        this.resetFailedStop(entry)
        return 'failed'
      }
      return 'stale'
    }
  }

  async *watch(
    target: CommandTarget, signal: AbortSignal, allowed: () => boolean, isSelected: () => boolean,
  ): AsyncIterable<CommandSnapshot> {
    if (signal.aborted || !isSelected() || !allowed()) return
    const entry = [...this.commands].find(command => this.same(command.target, target))
    if (entry && !entry.stopping && this.output.snapshot(target)?.status === 'stopping') {
      this.output.status(target, 'running')
    }
    for await (const snapshot of this.output.watch(target, signal)) {
      if (!allowed() || !isSelected()) return
      yield snapshot
    }
  }

  stopSession(sessionId: string): void {
    for (const entry of this.commands) {
      if (entry.target.sessionId !== sessionId) continue
      entry.stopping = true
      entry.stopReason = 'selection'
      entry.stopAllowed = undefined
      entry.stopSelectionValid = undefined
      this.output.status(entry.target, 'stopping')
      if (entry.handle) void this.kill(entry).catch(() => this.resetFailedStop(entry))
    }
  }

  dispose(): void {
    for (const entry of this.commands) {
      entry.stopping = true
      entry.stopReason = 'dispose'
      entry.stopAllowed = undefined
      entry.stopSelectionValid = undefined
      this.output.status(entry.target, 'stopping')
      if (entry.handle) void this.kill(entry).catch(() => this.resetFailedStop(entry))
    }
    this.commands.clear()
  }

  private async waitForHandle(entry: RunningCommand, signal: AbortSignal): Promise<CommandHandle | undefined> {
    if (signal.aborted) return undefined
    const pending = entry.startPromise
    if (!pending) return undefined
    let onAbort: (() => void) | undefined
    const aborted = new Promise<undefined>(resolve => {
      onAbort = () => resolve(undefined)
      signal.addEventListener('abort', onAbort, { once: true })
    })
    try {
      return await Promise.race([pending, aborted])
    } finally {
      if (onAbort) signal.removeEventListener('abort', onAbort)
    }
  }

  private kill(entry: RunningCommand): Promise<boolean> {
    if (!entry.handle) return Promise.reject(new Error('Command handle is not ready'))
    const pending = entry.killPromise ?? entry.handle.kill()
    entry.killPromise = pending
    return pending
  }

  private resetFailedStop(entry: RunningCommand): void {
    entry.killPromise = undefined
    entry.stopping = false
    entry.stopReason = undefined
    entry.stopAllowed = undefined
    entry.stopSelectionValid = undefined
    this.output.status(entry.target, 'running')
  }

  private clearUserStop(entry: RunningCommand, updateOutput = true): void {
    if (entry.stopReason !== 'user') return
    entry.killPromise = undefined
    entry.stopping = false
    entry.stopReason = undefined
    entry.stopAllowed = undefined
    entry.stopSelectionValid = undefined
    if (updateOutput) this.output.status(entry.target, 'running')
  }

  private same(left: CommandTarget, right: CommandTarget): boolean {
    return left.sessionId === right.sessionId && left.sandboxId === right.sandboxId
      && left.selectionId === right.selectionId && left.commandId === right.commandId
  }
}
