import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { CodeRemote } from '../code-interpreter/wire.js'
import type { CodeSnapshot } from '../code-interpreter/types.js'

/** Session-scoped remote subscription shared by the context manager and execution cards. */
export function codeSource(remote: Pick<CodeRemote, 'watch'>, sessionId: string): ObservableSnapshot<CodeSnapshot | undefined> {
  const listeners = new Set<() => void>()
  let latest: CodeSnapshot | undefined
  let owner: AbortController | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 500
  const notify = () => { for (const listener of listeners) listener() }
  async function connect(signal: AbortSignal): Promise<void> {
    try {
      for await (const frame of remote.watch(sessionId, signal)) {
        if (signal.aborted || frame.sessionId !== sessionId || frame.version <= (latest?.version ?? -1)) continue
        delay = 500
        latest = frame
        notify()
      }
    } catch (error) {
      if (signal.aborted || (error as { code?: string })?.code === 'remote-access/denied') return
    }
    if (!signal.aborted) retry = setTimeout(() => { void connect(signal) }, delay)
    delay = Math.min(15_000, delay * 2)
  }
  return {
    getSnapshot: () => latest,
    subscribe(listener) {
      listeners.add(listener)
      if (!owner) { owner = new AbortController(); void connect(owner.signal) }
      return () => {
        listeners.delete(listener)
        if (listeners.size) return
        clearTimeout(retry)
        owner?.abort()
        owner = undefined
        latest = undefined
      }
    },
  }
}
