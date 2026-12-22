import { useEffect, useRef, useState } from 'react'
import type { PanelRemote } from '../panel-wire.js'
import type { FileBrowseResult } from '../files/types.js'
import type { PanelTranslate } from './panel-projection.js'

export type FileApi = Pick<PanelRemote, 'watchFiles' | 'browseFiles' | 'downloadFile' | 'compareFiles' | 'previewFile' | 'changeFile'>
export type FileIds = [session: string, sandbox: string, selection: string]

export function useDirectory(api: FileApi, ids: FileIds, path: string, t: PanelTranslate, enabled: boolean) {
  const [listing, setListing] = useState<FileBrowseResult>()
  const [disconnected, setDisconnected] = useState(false)
  const [revision, setRevision] = useState(0)
  const [session, sandbox, selection] = ids
  const active = useRef<AbortController | undefined>(undefined)
  useEffect(() => {
    if (!enabled) return
    const watcher = new AbortController()
    setDisconnected(false)
    setListing(undefined)
    async function reload() {
      active.current?.abort()
      const controller = new AbortController()
      active.current = controller
      try {
        const response = await api.browseFiles(...ids, path, controller.signal)
        if (!response.ok) throw new Error()
        if (!controller.signal.aborted) setListing(response.value)
      } catch {
        if (!controller.signal.aborted) setListing({ status: 'error', error: t('file.interrupted'), path, entries: [] })
      }
    }
    async function watch() {
      try {
        for await (const notice of api.watchFiles(...ids, path, watcher.signal)) {
          if (watcher.signal.aborted || notice === 'disconnected') break
          await reload()
        }
      } catch { /* The manual refresh button recreates the subscription. */ }
      if (!watcher.signal.aborted) setDisconnected(true)
    }
    void reload()
    void watch()
    return () => {
      watcher.abort()
      active.current?.abort()
    }
  }, [session, sandbox, selection, path, revision, enabled])
  return { listing: listing?.path === path ? listing : undefined, disconnected, refresh: () => setRevision(value => value + 1) }
}
