import { useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { Comparison, FileAction, FilePreview, SandboxFileEntry } from '../files/types.js'
import type { PanelTranslate } from './panel-projection.js'
import { ComparisonView } from './file-compare.js'
import { useDirectory, type FileApi, type FileIds } from './file-directory.js'

interface BrowserProps { ids: FileIds; api: FileApi; t: PanelTranslate }
const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } as const
const grid = { display: 'grid', gap: 8, minWidth: 0 } as const
const root = '/home/user/workspace/'

export function FilesPanel({ state, ...props }: BrowserProps & { state: string }) {
  const [open, setOpen] = useState(false)
  const { t } = props
  return <div style={{ ...grid, borderTop: '1px solid var(--dsw-alias-line-secondary)', paddingTop: 8 }}>
    <div style={row}>
      <Button variant="outline" size="sm" disabled={!open && state !== 'running'} onClick={() => setOpen(!open)}>
        {open ? t('file.close') : t('panel.files')}
      </Button>
      {open && <strong>{t('panel.files')} · {props.ids[1]}</strong>}
    </div>
    {state !== 'running' && <div role="status">{t('panel.fileUnavailable')}</div>}
    {open && <FileBrowser {...props} enabled={state === 'running'} />}
  </div>
}

function FileBrowser({ ids, api, t, enabled }: BrowserProps & { enabled: boolean }) {
  const [path, setPath] = useState('')
  const { listing, refresh, disconnected } = useDirectory(api, ids, path, t, enabled)
  const [selected, setSelected] = useState<string[]>([])
  const [action, setAction] = useState<FileAction>()
  const [input, setInput] = useState('')
  const [target, setTarget] = useState('')
  const [version, setVersion] = useState<string>()
  const [preview, setPreview] = useState<FilePreview>()
  const [scan, setScan] = useState<Comparison>()
  const [message, setMessage] = useState('')
  const [results, setResults] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const request = useRef<AbortController | undefined>(undefined)
  const entries = listing?.status === 'ok' ? listing.entries : []
  const single = selected.length === 1 ? entries.find(item => item.path === selected[0]) : undefined
  const regular = single?.kind === 'file' || single?.kind === 'directory'
  const busy = !!progress
  const parent = path.split('/').slice(0, -1).join('/')
  useEffect(() => {
    if (!enabled) {
      setScan(undefined)
      setVersion(undefined)
      setPreview(undefined)
      setAction(undefined)
    }
    return () => request.current?.abort()
  }, [enabled])

  function reset() {
    setVersion(undefined)
    setMessage('')
    setResults([])
    setAction(undefined)
    setPreview(undefined)
    setScan(undefined)
  }

  function navigate(directory: string) {
    reset()
    setSelected([])
    setPath(directory)
    if (path === directory) refresh()
  }

  function choose(paths: string[]) {
    reset()
    setSelected(paths)
    const item = paths.length === 1 ? entries.find(entry => entry.path === paths[0]) : undefined
    setTarget(item?.kind === 'directory' ? item.name + '.tar.gz' : item?.path ?? '')
  }

  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (!enabled || request.current) return
    const controller = new AbortController()
    request.current = controller
    setMessage('')
    setResults([])
    setProgress({ done: 0, total: 1 })
    try { await task(controller.signal) }
    catch (error) {
      setMessage(controller.signal.aborted ? t('file.interrupted') : error instanceof Error ? error.message : t('panel.failed'))
    } finally {
      request.current = undefined
      setProgress(undefined)
    }
  }

  function begin(next: FileAction) {
    reset()
    setInput(next === 'rename' ? single?.name ?? '' : '')
    setAction(next)
  }

  async function applyChange(signal: AbortSignal) {
    if (!action) return
    const source = action === 'delete' || action === 'rename' ? single?.path : path
    if (source === undefined) throw new Error(t('panel.stale'))
    const result = await api.changeFile(...ids, { action, path: source, value: action === 'delete' ? root + source : input }, signal)
    if (!result.ok) throw new Error(t('file.interrupted'))
    if (result.value.status === 'error') throw new Error(result.value.message)
    navigate(path)
    setMessage(t('panel.done') + ' · ' + result.value.message)
  }

  async function showPreview(signal: AbortSignal) {
    if (!single) return
    reset()
    const result = await api.previewFile(...ids, single.path, signal)
    if (!result.ok) throw new Error(t('file.unavailable'))
    signal.throwIfAborted()
    setPreview(result.value)
  }

  async function compare(signal: AbortSignal) {
    reset()
    const result = await api.compareFiles(...ids, selected, signal)
    if (!result.ok) throw new Error(t('file.interrupted'))
    if (result.value.error) throw new Error(result.value.error)
    signal.throwIfAborted()
    setScan(result.value)
  }

  async function transfer(paths: string[], signal: AbortSignal, comparison?: Comparison) {
    const completed: string[] = []
    setScan(undefined)
    setVersion(undefined)
    setProgress({ done: 0, total: paths.length })
    for (const [index, source] of paths.entries()) {
      const item = entries.find(entry => entry.path === source)
      const destination = comparison ? source : paths.length === 1 ? target : downloadTarget(item, source)
      try {
        signal.throwIfAborted()
        const response = await api.downloadFile(...ids, source, destination, comparison?.scanId ?? version, signal)
        if (!response.ok) throw new Error(t('file.unknown'))
        const value = response.value
        if (value.status === 'conflict' && !comparison && paths.length === 1) {
          signal.throwIfAborted()
          setTarget(value.targetPath ?? destination)
          setVersion(value.overwriteVersion)
          setMessage(t('panel.fileConflict') + ' ' + destination)
          return
        }
        if (value.status !== 'downloaded') throw new Error(value.message ?? t('panel.failed'))
        completed.push(t('panel.done') + ' · ' + source + ' → ' + value.targetPath + ' (' + value.bytes + ' B)')
        setProgress({ done: index + 1, total: paths.length })
        setResults([...completed])
      } catch (error) {
        setResults([...completed, ...paths.slice(index).map(name => t('file.unfinished') + ' · ' + name)])
        setMessage(signal.aborted ? t('panel.fileCancelled') : error instanceof Error ? error.message : t('file.unknown'))
        return
      }
    }
  }

  return <section style={grid}>
    {enabled && <>
    <code>{root}{path}</code>
    <div style={row}>
      {path && <Button size="sm" variant="outline" disabled={busy} onClick={() => navigate(parent)}>{t('panel.fileBack')}</Button>}
      {(['upload', 'mkdir'] as const).map(name => <Button key={name} size="sm" variant="outline" disabled={busy}
        onClick={() => begin(name)}>{t(name === 'upload' ? 'file.upload' : 'file.mkdir')}</Button>)}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => navigate(path)}>{t('panel.fileRefresh')}</Button>
    </div>
    {disconnected && <div role="status">{t('file.disconnected')}</div>}
    {!listing && <div role="status">{t('panel.fileLoading')}</div>}
    {listing && listing.status !== 'ok' && <div role="alert">{listing.error ?? t('panel.stale')}</div>}
    {listing?.status === 'ok' && !entries.length && <div>{t('panel.fileEmpty')}</div>}
    <div style={{ maxHeight: 270, overflowY: 'auto' }}>
      {entries.map(entry => <div key={entry.path} style={{ ...row, paddingBlock: 4 }}>
        <input type="checkbox" aria-label={entry.path} checked={selected.includes(entry.path)} disabled={busy}
          onChange={event => choose(event.target.checked ? [...selected, entry.path] : selected.filter(key => key !== entry.path))} />
        <button type="button" disabled={busy} onClick={() => entry.kind === 'directory' ? navigate(entry.path) : choose([entry.path])}
          style={{ flex: 1, minWidth: 80, textAlign: 'left', border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', overflowWrap: 'anywhere' }}>
          {entry.kind === 'directory' ? '▸ ' : entry.kind === 'symlink' ? '↪ ' : ''}{entry.name}
        </button>
        <span>{entry.kind === 'file' ? entry.size + ' B' : entry.kind === 'symlink' ? t('panel.fileSymlink') : '—'}</span>
        <small>{entry.modifiedAt && new Date(entry.modifiedAt).toLocaleString()}</small>
      </div>)}
    </div>
    {selected.length > 0 && <>
      <strong>{t('file.selected')} {selected.length} · {selected.join(', ')}</strong>
      {single && <span>{single.permissions} · {single.size} B · {single.modifiedAt ?? '—'}</span>}
      {!action && !scan && <>
        {regular && <label style={grid}>{t('panel.fileTarget')}
          <input value={target} disabled={busy} onChange={event => { setTarget(event.target.value); setVersion(undefined); setMessage('') }} />
        </label>}
        <div style={row}>
          <Button size="sm" variant="outline" disabled={busy || single?.kind !== 'file'} onClick={() => void run(showPreview)}>{t('file.preview')}</Button>
          <Button size="sm" variant="outline" disabled={busy || selected.length === 1 && (!regular || !target)}
            onClick={() => void run(signal => transfer(selected, signal))}>{version ? t('file.overwrite') : t('file.download')}</Button>
          <Button size="sm" disabled={busy} onClick={() => void run(compare)}>{results.length ? t('file.compare') : t('file.return')}</Button>
          <Button size="sm" variant="outline" disabled={busy || !regular} onClick={() => begin('rename')}>{t('file.rename')}</Button>
          <Button size="sm" variant="outline" disabled={busy || !regular} onClick={() => begin('delete')}>{t('file.delete')}</Button>
        </div>
      </>}
    </>}
    {action && <div style={grid}>
      {action === 'delete' ? <div role="alert">{t('file.deleteWarning')} <code>{root}{selected[0]}</code></div>
        : <label style={grid}>{t(action === 'upload' ? 'file.selectPath' : 'file.name')}
          <input id="e2b-file-action" disabled={busy} value={input} onChange={event => setInput(event.target.value)} />
        </label>}
      <div style={row}>
        <Button size="sm" disabled={busy || (action === 'delete' ? !regular : !input)} onClick={() => void run(applyChange)}>
          {action === 'delete' ? t('file.confirmDelete') : t('file.write')}
        </Button>
        {!busy && <Button size="sm" variant="outline" onClick={reset}>{t('panel.cancel')}</Button>}
      </div>
    </div>}
    {preview?.kind === 'text' && <pre style={{ overflow: 'auto', maxHeight: 260, whiteSpace: 'pre-wrap' }}>{preview.content || t('file.empty')}</pre>}
    {preview?.kind === 'image' && <img style={{ maxWidth: '100%', maxHeight: 320 }} src={preview.content} alt={selected[0]} />}
    {preview?.kind === 'error' && <div role="alert">{preview.message}</div>}
    {scan && <ComparisonView key={scan.scanId} scan={scan} sandboxId={ids[1]} t={t} cancel={reset}
      confirm={paths => void run(signal => transfer(paths, signal, scan))} />}
    </>}
    {progress && <div style={row} role="status">
      <progress max={progress.total} value={progress.done} /> {t('file.working')} {progress.done}/{progress.total}
      <Button size="sm" variant="outline" onClick={() => request.current?.abort()}>{t('panel.cancel')}</Button>
    </div>}
    {message && <div role="status">{message}</div>}
    {results.map(result => <div key={result}>{result}</div>)}
  </section>
}

function downloadTarget(item: SandboxFileEntry | undefined, source: string) {
  return item?.kind === 'directory' ? item.name + '.tar.gz' : source
}
