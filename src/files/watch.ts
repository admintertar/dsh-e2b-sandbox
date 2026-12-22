import { FileType, type Sandbox } from 'e2b'
import { inspectSandboxPath } from './browse.js'
import { sandboxWorkspacePath } from './paths.js'
import type { FileNotice } from './types.js'

/** Keep a single pending notification even while the consumer is refreshing. */
export async function* watchDirectory(sandbox: Sandbox, path: string, signal: AbortSignal): AsyncGenerator<FileNotice> {
  const info = await inspectSandboxPath(sandbox, path, signal)
  if (info.type !== FileType.DIR) throw new Error('expected a directory')
  let timer: ReturnType<typeof setTimeout> | undefined
  let wake: (() => void) | undefined
  let dirty = false
  let closed = false
  function stop() {
    closed = true
    clearTimeout(timer)
    wake?.()
  }
  function changed() {
    if (closed || timer || dirty) return
    timer = setTimeout(() => {
      timer = undefined
      dirty = true
      wake?.()
    }, 150)
  }
  signal.throwIfAborted()
  signal.addEventListener('abort', stop, { once: true })
  try {
    const handle = await sandbox.files.watchDir(sandboxWorkspacePath(path), changed, {
      signal, recursive: false, timeoutMs: 0, onExit: stop,
    })
    try {
      // Cover changes between the initial listing and watcher startup.
      if (!closed) yield 'refresh'
      while (!closed) {
        if (!dirty) await new Promise<void>(resolve => { wake = resolve })
        wake = undefined
        if (closed) break
        dirty = false
        yield 'refresh'
      }
    } finally {
      await handle.stop()
    }
  } finally {
    stop()
    signal.removeEventListener('abort', stop)
  }
  if (!signal.aborted) yield 'disconnected'
}
