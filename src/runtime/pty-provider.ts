/** E2B PTY adapter. It preserves Uint8Array output and never kills on disconnect. */

export interface PtyCreateOptions {
  readonly cwd?: string
  readonly cols: number
  readonly rows: number
  readonly signal?: AbortSignal
}
export interface PtyConnection {
  readonly pid: number
  readonly handle: unknown
}
export interface PtyProcessInfo {
  readonly pid: number
  readonly cmd?: string
  readonly args?: readonly string[]
  readonly cwd?: string
}
export interface PtyProvider {
  create(options: PtyCreateOptions, onData: (bytes: Uint8Array) => void): Promise<PtyConnection>
  connect(pid: number, onData: (bytes: Uint8Array) => void, signal?: AbortSignal): Promise<PtyConnection>
  inspect(pid: number, signal?: AbortSignal): Promise<PtyProcessInfo | undefined>
  sendInput(pid: number, bytes: Uint8Array, signal?: AbortSignal): Promise<void>
  resize(pid: number, cols: number, rows: number, signal?: AbortSignal): Promise<void>
  kill(pid: number, signal?: AbortSignal): Promise<boolean>
  disconnect(connection: PtyConnection): Promise<void>
}

type E2bHandle = { pid: number; disconnect?: () => void | Promise<void> }
type E2bPtyApi = {
  create(options: Record<string, unknown>): Promise<E2bHandle>
  connect(pid: number, options?: Record<string, unknown>): Promise<E2bHandle>
  sendInput(pid: number, data: Uint8Array, options?: Record<string, unknown>): Promise<void>
  resize(pid: number, size: { cols: number; rows: number }, options?: Record<string, unknown>): Promise<void>
  kill(pid: number, options?: Record<string, unknown>): Promise<boolean>
}
type E2bCommandsApi = { list(options?: Record<string, unknown>): Promise<readonly PtyProcessInfo[]> }
type E2bSandboxLike = { pty: E2bPtyApi; commands: E2bCommandsApi }

function timeoutOptions(signal?: AbortSignal): Record<string, unknown> {
  return { timeoutMs: 0, requestTimeoutMs: 15_000, ...(signal ? { signal } : {}) }
}

export function e2bPtyProvider(sandbox: unknown): PtyProvider {
  const value = sandbox as E2bSandboxLike
  const pty = value.pty
  return {
    async create(options, onData) {
      const handle = await pty.create({
        cols: options.cols, rows: options.rows, ...(options.cwd ? { cwd: options.cwd } : {}),
        onData, ...timeoutOptions(options.signal),
      })
      return { pid: handle.pid, handle }
    },
    async connect(pid, onData, signal) {
      const handle = await pty.connect(pid, { onData, ...timeoutOptions(signal) })
      return { pid: handle.pid, handle }
    },
    async inspect(pid, signal) {
      const items = await value.commands.list(timeoutOptions(signal))
      return items.find(item => item.pid === pid)
    },
    sendInput: (pid, bytes, signal) => pty.sendInput(pid, bytes, timeoutOptions(signal)),
    resize: (pid, cols, rows, signal) => pty.resize(pid, { cols, rows }, timeoutOptions(signal)),
    kill: (pid, signal) => pty.kill(pid, timeoutOptions(signal)),
    async disconnect(connection) {
      const handle = connection.handle as E2bHandle
      await handle.disconnect?.()
    },
  }
}
