/** One live stream per observed session. A fresh Host can restart its revision counter. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { PanelSnapshot } from '../panel.js'
import { parseSnapshot, type PanelRemote } from '../panel-wire.js'

export function panelSource(remote: Pick<PanelRemote, 'watch'>, id: string): ObservableSnapshot<PanelSnapshot | undefined> {
  const listeners = new Set<() => void>()
  let latest: PanelSnapshot | undefined
  let owner: AbortController | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 500

  function publish(snapshot: PanelSnapshot | undefined) {
    if (snapshot === latest) return
    latest = snapshot
    for (const notify of listeners) notify()
  }

  /** A late frame cannot overwrite a newer stream or keep a disconnected island active. */
  async function connect(signal: AbortSignal) {
    try {
      for await (const value of remote.watch(id, signal)) {
        if (signal.aborted) return
        const frame = parseSnapshot(value)
        if (frame.sessionId !== id || frame.version <= (latest?.version ?? -1)) continue
        delay = 500
        publish(frame)
      }
    } catch (error) {
      if (signal.aborted) return
      if ((error as { code?: string })?.code === 'remote-access/denied') {
        publish(undefined)
        return
      }
    }
    if (signal.aborted) return
    publish(undefined)
    if (!signal.aborted) retry = setTimeout(() => { void connect(signal) }, delay)
    delay = Math.min(15000, delay * 2)
  }

  return {
    getSnapshot: () => latest,
    subscribe(listener) {
      listeners.add(listener)
      if (!owner) {
        owner = new AbortController()
        void connect(owner.signal)
      }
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
