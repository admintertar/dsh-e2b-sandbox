/** Small E2B adapter used only by the independent PTY runtime. */
import { CommandExitError, type Sandbox } from 'e2b'
import { randomUUID } from 'node:crypto'
import type { PtyCreateOptions, PtyProvider, PtyProviderHandle } from './pty-runtime.js'

const PTY_IDENTITY_ENV = 'DSH_INTERNAL_PTY_IDENTITY'

/**
 * Keep the provider independent from a particular Sandbox SDK object. A
 * reconnect after a refreshed selection replaces the handle through
 * setSandbox, while existing PTY records and remote PIDs remain intact.
 */
export class SandboxPtyProvider implements PtyProvider {
  private current?: Sandbox
  private readonly identities = new Map<number, string>()
  private readonly verification = new Map<number, Promise<void>>()

  constructor(sandbox?: Sandbox) {
    this.current = sandbox
  }

  setSandbox(sandbox: Sandbox): void {
    if (this.current && this.current.sandboxId !== sandbox.sandboxId) {
      throw new Error('PTY provider cannot switch to a different sandbox')
    }
    this.current = sandbox
  }

  private sandbox(): Sandbox {
    if (!this.current) throw new Error('A current sandbox handle is required for PTY access')
    return this.current
  }

  async create(options: PtyCreateOptions & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle> {
    const identity = randomUUID()
    const handle = await this.sandbox().pty.create({
      ...options,
      envs: { ...options.envs, [PTY_IDENTITY_ENV]: identity },
      timeoutMs: 0,
    })
    this.identities.set(handle.pid, identity)
    this.observeExit(handle, identity)
    return handle
  }

  async connect(pid: number, options: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'> & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle> {
    return this.withVerifiedPid(pid, options.signal, async identity => {
      const handle = await this.sandbox().pty.connect(pid, { ...options, timeoutMs: 0 })
      this.observeExit(handle, identity)
      return handle
    })
  }

  async sendInput(pid: number, data: Uint8Array, options?: { signal?: AbortSignal }): Promise<void> {
    await this.withVerifiedPid(pid, options?.signal, () => this.sandbox().pty.sendInput(pid, data, options))
  }

  async resize(pid: number, size: { cols: number; rows: number }, options?: { signal?: AbortSignal }): Promise<void> {
    await this.withVerifiedPid(pid, options?.signal, () => this.sandbox().pty.resize(pid, size, options))
  }

  async kill(pid: number, options?: { signal?: AbortSignal }): Promise<boolean> {
    return this.withVerifiedPid(pid, options?.signal, async identity => {
      const killed = await this.sandbox().pty.kill(pid, options)
      if (killed) this.forgetIdentity(pid, identity)
      return killed
    })
  }

  private observeExit(handle: PtyProviderHandle, identity: string): void {
    if (!handle.wait) return
    void Promise.resolve().then(() => handle.wait!()).then(
      () => this.forgetIdentity(handle.pid, identity),
      error => {
        if (error instanceof CommandExitError && Number.isSafeInteger(error.exitCode)) {
          this.forgetIdentity(handle.pid, identity)
        }
      },
    )
  }

  private forgetIdentity(pid: number, identity: string): void {
    if (this.identities.get(pid) === identity) this.identities.delete(pid)
  }

  private async withVerifiedPid<T>(pid: number, signal: AbortSignal | undefined, operation: (identity: string) => Promise<T>): Promise<T> {
    const previous = this.verification.get(pid) ?? Promise.resolve()
    let unlock!: () => void
    const next = new Promise<void>(resolve => { unlock = resolve })
    const queued = previous.then(() => next)
    this.verification.set(pid, queued)
    await previous
    try {
      const identity = await this.assertIdentity(pid, signal)
      signal?.throwIfAborted()
      if (this.identities.get(pid) !== identity) throw this.missingProcess()
      return await operation(identity)
    } finally {
      unlock()
      if (this.verification.get(pid) === queued) this.verification.delete(pid)
    }
  }

  private async assertIdentity(pid: number, signal?: AbortSignal): Promise<string> {
    const expected = this.identities.get(pid)
    if (!expected) throw this.missingProcess()
    const processes = await this.sandbox().commands.list({ signal })
    const process = processes.find(item => item.pid === pid)
    if (process?.envs[PTY_IDENTITY_ENV] !== expected) {
      this.forgetIdentity(pid, expected)
      throw this.missingProcess()
    }
    return expected
  }

  private missingProcess(): Error {
    const error = new Error('PTY process identity is unavailable')
    error.name = 'ProcessNotFoundError'
    return error
  }
}
