/** E2B PTY adapter. It preserves Uint8Array output and never kills on disconnect. */
import { CommandExitError } from 'e2b'

export interface PtyCreateOptions {
  readonly identityMarker: string
  readonly cwd?: string
  readonly cols: number
  readonly rows: number
  readonly signal?: AbortSignal
}
export interface PtyConnection {
  readonly pid: number
  readonly handle: unknown
  readonly completion?: Promise<{ readonly state: 'exited' | 'disconnected'; readonly exitCode?: number }>
}
export interface PtyProcessInfo {
  readonly pid: number
  readonly cmd?: string
  readonly args?: readonly string[]
  readonly cwd?: string
  readonly envs?: Readonly<Record<string, string>>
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

type E2bHandle = { pid: number; disconnect?: () => void | Promise<void>; wait?: () => Promise<unknown> }
export const PTY_IDENTITY_ENV = 'DSH_E2B_PTY_ID'
export function matchesPtyProcess(process: PtyProcessInfo | undefined, marker: string, cwd: string): boolean {
  return !!process && process.cwd === cwd && process.envs?.[PTY_IDENTITY_ENV] === marker
    && process.cmd?.endsWith('/bash') === true && process.args?.includes('-i') === true && process.args.includes('-l')
}
type E2bPtyApi = {
  create(options: Record<string, unknown>): Promise<E2bHandle>
  connect(pid: number, options?: Record<string, unknown>): Promise<E2bHandle>
  sendInput(pid: number, data: Uint8Array, options?: Record<string, unknown>): Promise<void>
  resize(pid: number, size: { cols: number; rows: number }, options?: Record<string, unknown>): Promise<void>
  kill(pid: number, options?: Record<string, unknown>): Promise<boolean>
}
type E2bCommandsApi = { list(options?: Record<string, unknown>): Promise<readonly PtyProcessInfo[]> }
type E2bSandboxLike = { pty: E2bPtyApi; commands: E2bCommandsApi }

function requestOptions(signal?: AbortSignal): Record<string, unknown> {
  return { requestTimeoutMs: 15_000, ...(signal ? { signal } : {}) }
}
function connectionOptions(signal?: AbortSignal): Record<string, unknown> {
  return { ...requestOptions(signal), timeoutMs: 0 }
}
async function startWithHandshakeAbort<T>(
  signal: AbortSignal | undefined, start: (handshakeSignal?: AbortSignal) => Promise<T>,
): Promise<T> {
  if (!signal) return start()
  const handshake = new AbortController()
  const forwardAbort = () => handshake.abort(signal.reason)
  if (signal.aborted) forwardAbort()
  else signal.addEventListener('abort', forwardAbort, { once: true })
  try { return await start(handshake.signal) }
  finally { signal.removeEventListener('abort', forwardAbort) }
}
function completion(handle: E2bHandle): PtyConnection['completion'] {
  if (!handle.wait) return
  return handle.wait().then(
    result => ({ state: 'exited' as const, ...((result as { exitCode?: number })?.exitCode === undefined ? {} : { exitCode: (result as { exitCode: number }).exitCode }) }),
    error => error instanceof CommandExitError
      ? { state: 'exited' as const, exitCode: error.exitCode }
      : { state: 'disconnected' as const },
  )
}

export function e2bPtyProvider(sandbox: unknown): PtyProvider {
  const value = sandbox as E2bSandboxLike
  const pty = value.pty
  return {
    async create(options, onData) {
      const handle = await startWithHandshakeAbort(options.signal, signal => pty.create({
        cols: options.cols, rows: options.rows, ...(options.cwd ? { cwd: options.cwd } : {}),
        envs: { [PTY_IDENTITY_ENV]: options.identityMarker }, onData, ...connectionOptions(signal),
      }))
      return { pid: handle.pid, handle, completion: completion(handle) }
    },
    async connect(pid, onData, signal) {
      const handle = await startWithHandshakeAbort(signal, handshakeSignal =>
        pty.connect(pid, { onData, ...connectionOptions(handshakeSignal) }))
      return { pid: handle.pid, handle, completion: completion(handle) }
    },
    async inspect(pid, signal) {
      const items = await value.commands.list(requestOptions(signal))
      return items.find(item => item.pid === pid)
    },
    sendInput: (pid, bytes, signal) => pty.sendInput(pid, bytes, requestOptions(signal)),
    resize: (pid, cols, rows, signal) => pty.resize(pid, { cols, rows }, requestOptions(signal)),
    kill: (pid, signal) => pty.kill(pid, requestOptions(signal)),
    async disconnect(connection) {
      const handle = connection.handle as E2bHandle
      await handle.disconnect?.()
    },
  }
}
