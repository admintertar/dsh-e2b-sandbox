/** Small E2B adapter used only by the independent PTY runtime. */
import type { Sandbox } from 'e2b'
import type { PtyCreateOptions, PtyProvider, PtyProviderHandle } from './pty-runtime.js'

/**
 * Keep the provider independent from a particular Sandbox SDK object. A
 * reconnect after a refreshed selection replaces the handle through
 * setSandbox, while existing PTY records and remote PIDs remain intact.
 */
export class SandboxPtyProvider implements PtyProvider {
  private current?: Sandbox

  constructor(sandbox?: Sandbox) {
    this.current = sandbox
  }

  setSandbox(sandbox: Sandbox): void {
    this.current = sandbox
  }

  private sandbox(): Sandbox {
    if (!this.current) throw new Error('A current sandbox handle is required for PTY access')
    return this.current
  }

  async create(options: PtyCreateOptions & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle> {
    return this.sandbox().pty.create({
      ...options,
      timeoutMs: options.timeoutMs ?? 0,
    })
  }

  async connect(pid: number, options: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'> & { onData: (data: Uint8Array) => void | Promise<void> }): Promise<PtyProviderHandle> {
    return this.sandbox().pty.connect(pid, {
      ...options,
      timeoutMs: options.timeoutMs ?? 0,
    })
  }

  async sendInput(pid: number, data: Uint8Array, options?: { signal?: AbortSignal }): Promise<void> {
    await this.sandbox().pty.sendInput(pid, data, options)
  }

  async resize(pid: number, size: { cols: number; rows: number }, options?: { signal?: AbortSignal }): Promise<void> {
    await this.sandbox().pty.resize(pid, size, options)
  }

  async kill(pid: number, options?: { signal?: AbortSignal }): Promise<boolean> {
    return this.sandbox().pty.kill(pid, options)
  }
}
