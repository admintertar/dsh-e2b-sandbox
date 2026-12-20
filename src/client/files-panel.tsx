import { useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelRemote } from '../panel-wire.js'
import type { FileBrowseResult, SandboxFileEntry } from '../files/types.js'
import type { PanelTranslate } from './panel-projection.js'

type BrowseFiles = PanelRemote['browseFiles']
type DownloadFile = PanelRemote['downloadFile']

export function FilesPanel({ sessionId, sandboxId, selectionId, state, t, browse, download }: {
  sessionId: string
  sandboxId: string
  selectionId: string
  state: string
  t: PanelTranslate
  browse: BrowseFiles
  download: DownloadFile
}) {
  const [open, setOpen] = useState(false)
  const [path, setPath] = useState('')
  const [listing, setListing] = useState<FileBrowseResult>()
  const [selected, setSelected] = useState<SandboxFileEntry>()
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [message, setMessage] = useState('')
  const [overwriteVersion, setOverwriteVersion] = useState<string>()
  const controller = useRef<AbortController | undefined>(undefined)

  useEffect(() => {
    controller.current?.abort()
    controller.current = undefined
    setPath('')
    setOpen(false)
    setListing(undefined)
    setSelected(undefined)
    setTarget('')
    setMessage('')
    setOverwriteVersion(undefined)
    setBusy(false)
    setDownloading(false)
    return () => { controller.current?.abort() }
  }, [sessionId, sandboxId, selectionId])

  useEffect(() => {
    if (state !== 'running') {
      controller.current?.abort()
      controller.current = undefined
      setBusy(false)
      setOverwriteVersion(undefined)
    }
  }, [state])

  async function refresh(nextPath = path) {
    controller.current?.abort()
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setDownloading(false)
    setMessage('')
    setListing(undefined)
    setSelected(undefined)
    try {
      const response = await browse(sessionId, sandboxId, selectionId, nextPath, request.signal)
      if (request.signal.aborted) return
      if (!response.ok) throw new Error('File panel is offline or no longer authorized.')
      setListing(response.value)
      setPath(nextPath)
      setSelected(undefined)
      setTarget('')
      setOverwriteVersion(undefined)
      setMessage(response.value.status === 'ok' ? '' : response.value.error ?? 'File list is stale.')
    } catch (error) {
      if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : 'File list failed.')
    } finally {
      if (controller.current === request) setBusy(false)
    }
  }

  function choose(entry: SandboxFileEntry) {
    setSelected(entry)
    setOverwriteVersion(undefined)
    setMessage('')
    setTarget(entry.kind === 'directory' ? entry.name + '.tar.gz' : entry.path)
  }

  async function downloadSelected() {
    if (!selected || !target || selected.kind === 'symlink' || selected.kind === 'other') return
    controller.current?.abort()
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setDownloading(true)
    setMessage(t('panel.fileDownloading'))
    try {
      const result = await download(sessionId, sandboxId, selectionId, selected.path, target, overwriteVersion, request.signal)
      if (controller.current !== request || request.signal.aborted) return
      if (!result.ok) throw new Error('File download is offline or no longer authorized.')
      const value = result.value
      if (value.status === 'conflict') {
        setOverwriteVersion(value.overwriteVersion)
        setMessage(t('panel.fileConflict') + ' ' + (value.targetPath ?? target))
      } else if (value.status === 'downloaded') {
        setOverwriteVersion(undefined)
        setMessage(t('panel.fileDownloaded') + ': ' + (value.targetPath ?? target) + ' (' + (value.bytes ?? 0) + ' bytes)')
      } else {
        setOverwriteVersion(undefined)
        setMessage(value.message ?? t(value.status === 'cancelled' ? 'panel.fileCancelled' : 'panel.failed'))
      }
    } catch (error) {
      if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : t('panel.failed'))
    } finally {
      if (controller.current === request) setBusy(false)
    }
  }

  const parent = path.split('/').slice(0, -1).join('/')
  return <div style={{ display: 'grid', gap: 7, borderTop: '1px solid var(--dsw-alias-line-secondary)', paddingTop: 7 }}>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <Button variant="outline" size="sm" disabled={state !== 'running'} onClick={() => {
        if (open) {
          controller.current?.abort()
          controller.current = undefined
          setBusy(false)
          setMessage(t('panel.fileCancelled'))
        }
        setOpen(value => !value)
        if (!open && listing === undefined) void refresh('')
      }}>{t('panel.files')}</Button>
      {open && <>
        <code>/{path}</code>
        {path && <Button variant="outline" size="sm" disabled={busy || state !== 'running'} onClick={() => void refresh(parent)}>{t('panel.fileBack')}</Button>}
        <Button variant="outline" size="sm" disabled={busy || state !== 'running'} onClick={() => void refresh()}>{t('panel.fileRefresh')}</Button>
      </>}
    </div>
    {state !== 'running' && <div role="status">{t('panel.fileUnavailable')}</div>}
    {open && <>
      {busy && <div role="status"><progress aria-label={t(downloading ? 'panel.fileDownloading' : 'panel.fileLoading')} /> {t(downloading ? 'panel.fileDownloading' : 'panel.fileLoading')}</div>}
      {listing?.status === 'ok' && listing.entries.length === 0 && <div>{t('panel.fileEmpty')}</div>}
      {listing?.status === 'ok' && listing.entries.map(entry => <div key={entry.path} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', alignItems: 'center', gap: 8 }}>
        <button type="button" disabled={busy || state !== 'running'} onClick={() => entry.kind === 'directory' ? void refresh(entry.path) : choose(entry)}
          style={{ textAlign: 'left', border: 0, background: 'transparent', color: 'inherit', padding: '3px 0', cursor: 'pointer' }}>
          {entry.kind === 'directory' ? '▸ ' : entry.kind === 'symlink' ? '↪ ' : '  '}{entry.name}
        </button>
        <span>{entry.kind === 'file' ? entry.size + ' B' : entry.kind === 'symlink' ? t('panel.fileSymlink') : '—'}</span>
        <span>{entry.modifiedAt ? new Date(entry.modifiedAt).toLocaleString() : ''}</span>
        {entry.kind === 'directory' && <Button variant="outline" size="sm" disabled={busy || state !== 'running'} onClick={() => choose(entry)}>{t('panel.fileDownload')}</Button>}
      </div>)}
      {selected && <div style={{ display: 'grid', gap: 5, borderTop: '1px solid var(--dsw-alias-line-secondary)', paddingTop: 6 }}>
        <strong>{selected.path}</strong>
        <span>{selected.permissions} · {selected.size} B · {selected.modifiedAt ?? '—'}</span>
        <label style={{ display: 'grid', gap: 3 }}>
          {t('panel.fileTarget')}
          <input value={target} disabled={busy || state !== 'running'} onChange={event => { setTarget(event.target.value); setOverwriteVersion(undefined) }} />
        </label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Button size="sm" disabled={busy || state !== 'running' || selected.kind === 'symlink' || selected.kind === 'other' || !target}
            onClick={() => void downloadSelected()}>
            {overwriteVersion ? t('panel.fileConflict') : t('panel.fileDownload')}
          </Button>
          {busy && <Button variant="outline" size="sm" onClick={() => {
            controller.current?.abort()
            controller.current = undefined
            setBusy(false)
            setMessage(t('panel.fileCancelled'))
          }}>{t('panel.cancel')}</Button>}
        </div>
      </div>}
      {message && <div role="status">{message}</div>}
    </>}
  </div>
}
