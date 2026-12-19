/** Session-scoped sandbox browsing and explicit workspace return. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Button, Checkbox, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { DirectoryFrame, FileContent, FileEntry, FileMutation, FileTarget, FilesRemote, FileUpload, FileUploadResult } from '../files-wire.js'
import type { ReturnComparison, ReturnResult } from '../file-return.js'
import type { PanelTranslate } from './session-panel.js'
import type { E2bSettingsKey } from './locales.js'

interface Props extends FileTarget { remote: FilesRemote; t: PanelTranslate }
const initialPath = '/home/user/workspace'
const toolbar: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }
const surface: CSSProperties = { display: 'grid', gap: 10, minWidth: 0, overflowWrap: 'anywhere' }
const textBox: CSSProperties = { margin: 0, padding: 8, maxHeight: '30vh', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: 'var(--dsw-alias-fill-secondary)', borderRadius: 6, fontSize: 12 }

/** Decode only data bytes. Downloads always use a local Blob URL. */
export function fileBlob(content: Pick<FileContent, 'data' | 'mime'>): Blob {
  const raw = atob(content.data ?? '')
  const bytes = Uint8Array.from(raw, character => character.charCodeAt(0))
  return new Blob([bytes], { type: content.mime })
}

/** Release the temporary download URL after the browser has accepted the click. */
export function saveFile(content: FileContent): void {
  const url = URL.createObjectURL(fileBlob(content))
  const link = document.createElement('a')
  link.href = url
  link.download = content.path.split('/').pop() || 'download'
  try { link.click() } finally { setTimeout(() => URL.revokeObjectURL(url), 0) }
}

export function childPath(directory: string, name: string): string | undefined {
  if (!name || name === '.' || name === '..' || /[\\/\0]/u.test(name)) return
  return directory.replace(/\/+$/u, '') + '/' + name
}

function parentPath(path: string): string { return path.replace(/\/+$/u, '').split('/').slice(0, -1).join('/') || '/' }
function sizeLabel(size: number): string {
  if (size < 1024) return size + ' B'
  if (size < 1024 ** 2) return Number((size / 1024).toFixed(1)) + ' KiB'
  return Number((size / 1024 ** 2).toFixed(2)) + ' MiB'
}
function statusKey(status: string): E2bSettingsKey {
  if (status === 'unsupported') return 'files.unsupported'
  if (status === 'too-large') return 'files.tooLarge'
  if (status === 'ok') return 'files.ok'
  if (status === 'stale') return 'files.stale'
  if (status === 'conflict') return 'files.conflict'
  if (status === 'canceled') return 'files.canceled'
  return 'files.failed'
}

export function FileBrowser({ sessionId, sandboxId, selectionId, remote, t }: Props) {
  const [open, setOpen] = useState(false)
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{t('files.open')}</Button>
    {open && <BrowserDialog key={selectionId} sessionId={sessionId} sandboxId={sandboxId} selectionId={selectionId} remote={remote} t={t} close={() => setOpen(false)} />}
  </>
}

function BrowserDialog({ sessionId, sandboxId, selectionId, remote, t, close }: Props & { close: () => void }) {
  const target = useMemo(() => ({ sessionId, sandboxId, selectionId }), [sessionId, sandboxId, selectionId])
  const [path, setPath] = useState(initialPath)
  const [pathInput, setPathInput] = useState(initialPath)
  const [attempt, refresh] = useState(0)
  const [directory, setDirectory] = useState<DirectoryFrame>()
  const [disconnected, setDisconnected] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [preview, setPreview] = useState<FileContent>()
  const [message, setMessage] = useState<E2bSettingsKey>()
  const [busy, setBusy] = useState(false)
  const [editor, setEditor] = useState<'mkdir' | 'rename' | 'delete'>()
  const [name, setName] = useState('')
  const [uploadConfirm, setUploadConfirm] = useState<FileUpload>()
  const [uploadResult, setUploadResult] = useState<FileUploadResult>()
  const [returning, setReturning] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const operation = useRef<AbortController | null>(null)
  const owner = useRef<AbortController | null>(null)
  const selection = directory?.entries.filter(entry => selected.includes(entry.name)) ?? []
  const one = selection.length === 1 ? selection[0] : undefined
  const regular = one?.type === 'file'

  useEffect(() => {
    const controller = new AbortController(); owner.current = controller
    return () => { controller.abort(); operation.current?.abort() }
  }, [target])

  useEffect(() => {
    const controller = new AbortController(); const { signal } = controller
    setDirectory(undefined); setDisconnected(false); setSelected([]); setPreview(undefined); setEditor(undefined); setUploadConfirm(undefined)
    async function watch() {
      try {
        for await (const frame of remote.watch(target, path, signal)) {
          if (signal.aborted) return
          if (frame.sessionId !== sessionId || frame.sandboxId !== sandboxId || frame.selectionId !== selectionId || frame.path !== path) continue
          setDirectory(frame)
          setSelected(current => current.filter(value => frame.entries.some(entry => entry.name === value)))
          setPreview(undefined)
        }
      } catch { /* Refresh opens a new stream after disconnect. */ }
      if (!signal.aborted) setDisconnected(true)
    }
    void watch(); return () => { controller.abort(); operation.current?.abort() }
  }, [remote, target, path, attempt, sessionId, sandboxId, selectionId])

  function navigate(next: string) { if (busy) return; setPath(next); setPathInput(next); setMessage(undefined) }
  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (operation.current) return
    const controller = new AbortController(); operation.current = controller; setBusy(true); setMessage(undefined)
    try { await action(controller.signal) } catch { if (!owner.current?.signal.aborted) setMessage(controller.signal.aborted ? 'files.canceled' : 'files.failed') }
    finally { operation.current = null; if (!owner.current?.signal.aborted) setBusy(false) }
  }
  async function read(download: boolean) {
    if (!one || !regular) return
    await run(async signal => {
      const response = await remote.read(target, one.path, !download, signal)
      if (signal.aborted) return
      if (!response.ok) { setMessage('files.failed'); return }
      if (response.value.status !== 'ok') { setMessage(statusKey(response.value.status)); return }
      if (download) saveFile(response.value); else setPreview(response.value)
    })
  }
  async function mutate() {
    if (!editor) return
    let request: FileMutation
    if (editor === 'mkdir') { const destination = childPath(path, name); if (!destination) { setMessage('files.invalidName'); return }; request = { kind: 'mkdir', path: destination } }
    else if (!one) return
    else if (editor === 'delete') request = { kind: 'delete', path: one.path, confirmedPath: one.path }
    else { if (!childPath(path, name)) { setMessage('files.invalidName'); return }; request = { kind: 'rename', path: one.path, name } }
    await run(async signal => { const response = await remote.mutate(target, request, signal); if (signal.aborted) return; if (!response.ok) setMessage('files.failed'); else { setMessage(statusKey(response.value.status)); if (response.value.status === 'ok') { setEditor(undefined); refresh(value => value + 1) } } })
  }
  async function upload(request: FileUpload) {
    await run(async signal => { const response = await remote.upload(target, request, signal); if (signal.aborted) return; if (!response.ok) { setMessage('files.failed'); return }; const result = response.value; setUploadResult(result); if (result.status === 'confirm' && result.scanId) setUploadConfirm({ ...request, scanId: result.scanId }); else { setUploadConfirm(undefined); setMessage(statusKey(result.status)); if (result.status === 'ok') refresh(value => value + 1) } })
  }
  async function selectUpload(file: File | undefined) {
    if (!file) return
    const destination = childPath(path, file.name)
    if (!destination || file.size > 64 * 1024 ** 2) { setMessage('files.uploadLimit'); return }
    await run(async signal => {
      const bytes = new Uint8Array(await file.arrayBuffer()); signal.throwIfAborted(); let binary = ''
      for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768))
      const response = await remote.upload(target, { path: destination, data: btoa(binary) }, signal)
      if (signal.aborted) return; if (!response.ok) { setMessage('files.failed'); return }; const result = response.value; setUploadResult(result)
      if (result.status === 'confirm' && result.scanId) setUploadConfirm({ path: destination, data: btoa(binary), scanId: result.scanId }); else { setMessage(statusKey(result.status)); if (result.status === 'ok') refresh(value => value + 1) }
    })
  }
  const directoryMessage = disconnected ? 'files.disconnected' : directory?.status === 'missing' ? 'files.missing' : directory?.status === 'stale' ? 'files.stale' : directory?.status === 'failed' ? 'files.failed' : directory?.status === 'disconnected' ? 'files.disconnected' : !directory ? 'files.loading' : undefined
  return <Modal open onClose={close} title={t('files.open') + ' · ' + sandboxId} closeLabel={t('files.close')}>
    <div style={surface}>
      <form style={toolbar} onSubmit={event => { event.preventDefault(); navigate(pathInput) }}><input aria-label={t('files.path')} value={pathInput} onChange={event => setPathInput(event.target.value)} disabled={busy} style={{ flex: '1 1 260px', minWidth: 0 }} /><Button size="sm" type="submit" disabled={busy}>{t('files.go')}</Button><Button size="sm" variant="outline" disabled={busy || path === '/'} onClick={() => navigate(parentPath(path))}>{t('files.up')}</Button></form>
      <div style={toolbar}><Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>{t('files.upload')}</Button><input type="file" hidden ref={input} onChange={event => { void selectUpload(event.target.files?.[0]); event.target.value = '' }} /><Button size="sm" variant="outline" disabled={busy} onClick={() => { setEditor('mkdir'); setName('') }}>{t('files.mkdir')}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => refresh(value => value + 1)}>{t('files.refresh')}</Button></div>
      {directoryMessage && <div role="status">{t(directoryMessage)}</div>}{directory?.status === 'ready' && directory.entries.length === 0 && <div>{t('files.empty')}</div>}
      {!!directory?.entries.length && <div style={{ overflow: 'auto', maxHeight: '35vh' }}><table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}><thead><tr><th>{t('files.name')}</th><th>{t('files.size')}</th><th>{t('files.modified')}</th></tr></thead><tbody>{directory.entries.map(entry => <FileRow key={entry.name} entry={entry} checked={selected.includes(entry.name)} disabled={busy} t={t} select={checked => setSelected(current => checked ? [...current, entry.name] : current.filter(value => value !== entry.name))} open={() => navigate(entry.path)} />)}</tbody></table></div>}
      <div>{t('files.selected')} {selection.length}</div><div style={toolbar}><Button size="sm" variant="outline" disabled={busy || !regular} onClick={() => void read(false)}>{t('files.preview')}</Button><Button size="sm" variant="outline" disabled={busy || !regular} onClick={() => void read(true)}>{t('files.download')}</Button><Button size="sm" variant="outline" disabled={busy || !selection.length} onClick={() => setReturning(true)}>{t('files.return')}</Button><Button size="sm" variant="outline" disabled={busy || !one} onClick={() => { setEditor('rename'); setName(one?.name ?? '') }}>{t('files.rename')}</Button><Button size="sm" variant="outline" disabled={busy || !one} onClick={() => setEditor('delete')}>{t('files.delete')}</Button></div>
      {editor && <div style={surface}>{editor === 'delete' ? <div role="alert">{t('files.deleteWarning')} <code>{one?.path}</code></div> : <label>{t(editor === 'mkdir' ? 'files.mkdir' : 'files.rename')} <input value={name} onChange={event => setName(event.target.value)} disabled={busy} /></label>}<div style={toolbar}><Button size="sm" disabled={busy} onClick={() => void mutate()}>{t(editor === 'delete' ? 'files.confirmDelete' : 'files.save')}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => setEditor(undefined)}>{t('files.cancel')}</Button></div></div>}
      {uploadConfirm && <div style={surface}><div role="alert">{t('files.confirmOverwrite')} <code>{uploadConfirm.path}</code></div><div style={toolbar}><Button size="sm" disabled={busy} onClick={() => void upload(uploadConfirm)}>{t('files.save')}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => setUploadConfirm(undefined)}>{t('files.cancel')}</Button></div></div>}
      {busy && <div style={toolbar}><span role="status">{t('files.pending')}</span><Button size="sm" variant="outline" onClick={() => operation.current?.abort()}>{t('files.cancel')}</Button></div>}{message && <div role="status">{t(message)}</div>}{uploadResult && uploadResult.confirmedBytes !== undefined && <div>{t('files.uploadResult')} {uploadResult.confirmedBytes} / {uploadResult.totalBytes ?? '—'}</div>}{uploadResult?.cleaned === false && <div role="alert">{t('files.cleanupFailed')}</div>}{preview && <Preview content={preview} t={t} />}{returning && <ReturnDialog target={target} path={path} paths={selected} remote={remote} t={t} close={() => setReturning(false)} />}
    </div>
  </Modal>
}

function FileRow({ entry, checked, select, open, disabled, t }: { entry: FileEntry; checked: boolean; select: (checked: boolean) => void; open: () => void; disabled: boolean; t: PanelTranslate }) {
  return <tr onDoubleClick={entry.type === 'dir' ? open : undefined}><td style={{ padding: '4px 8px 4px 0' }}><div style={toolbar}><Checkbox checked={checked} onChange={select} disabled={disabled} label={entry.type === 'dir' ? entry.name + '/' : entry.name} />{entry.type === 'dir' && <Button size="sm" variant="ghost" disabled={disabled} onClick={open}>{t('files.go')}</Button>}{entry.type === 'symlink' && <span>{t('files.link')}</span>}</div></td><td>{entry.type === 'file' ? sizeLabel(entry.size) : '—'}</td><td>{entry.modifiedAt ? new Date(entry.modifiedAt).toLocaleString() : '—'}</td></tr>
}

function Preview({ content, t }: { content: FileContent; t: PanelTranslate }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => { if (content.kind !== 'image' || content.data === undefined) return; const value = URL.createObjectURL(fileBlob(content)); setUrl(value); return () => { URL.revokeObjectURL(value); setUrl(undefined) } }, [content])
  return <section style={surface}><strong>{content.path}</strong><span>{t('files.mime')} {content.mime} · {sizeLabel(content.size)}</span>{content.hash && <code>{t('files.sha')} {content.hash}</code>}{content.kind === 'text' && <pre style={textBox}>{content.text}</pre>}{content.kind === 'image' && url && <img src={url} alt={content.path} style={{ maxWidth: '100%', maxHeight: '45vh', objectFit: 'contain' }} />}{content.kind === 'binary' && <span>{t('files.unsupported')}</span>}</section>
}

function ReturnDialog({ target, path, paths, remote, t, close }: { target: FileTarget; path: string; paths: string[]; remote: FilesRemote; t: PanelTranslate; close: () => void }) {
  const [attempt, retry] = useState(0); const [comparison, setComparison] = useState<ReturnComparison>(); const [selected, setSelected] = useState<string[]>([]); const [result, setResult] = useState<ReturnResult>(); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false); const [diff, setDiff] = useState<string>(); const active = useRef<AbortController | null>(null); const scan = useRef<string | null>(null)
  useEffect(() => { const controller = new AbortController(); active.current = controller; setComparison(undefined); setResult(undefined); setFailed(false); async function compare() { try { const response = await remote.compare(target, path, paths, controller.signal); if (controller.signal.aborted) return; if (!response.ok) { setFailed(true); return }; scan.current = response.value.scanId; setComparison(response.value); setSelected(response.value.entries.filter(entry => entry.status === 'new').map(entry => entry.path)) } catch { if (!controller.signal.aborted) setFailed(true) } }; void compare(); return () => { controller.abort(); active.current?.abort(); if (scan.current) void remote.cancel(target, scan.current, AbortSignal.timeout(10_000)).catch(() => {}); scan.current = null } }, [remote, target, path, paths, attempt])
  async function apply() { if (!comparison || busy || selected.length === 0) return; const controller = new AbortController(); active.current = controller; setBusy(true); setFailed(false); const overwrite = comparison.entries.filter(entry => entry.status === 'conflict' && selected.includes(entry.path)).map(entry => entry.path); try { const response = await remote.apply(target, comparison.scanId, selected, overwrite, controller.signal); if (controller.signal.aborted) return; if (response.ok) setResult(response.value); else setFailed(true) } catch { if (!controller.signal.aborted) setFailed(true) } finally { if (!controller.signal.aborted) { setBusy(false); scan.current = null } } }
  async function cancel() { if (busy && scan.current) { try { await remote.cancel(target, scan.current, AbortSignal.timeout(10_000)) } catch { setFailed(true) } } else close() }
  const diffEntry = comparison?.entries.find(entry => entry.path === diff)
  return <Modal open onClose={() => { void cancel() }} title={t('files.compareTitle')} closeLabel={t('files.close')} footer={<><Button size="sm" variant="outline" onClick={() => void cancel()}>{t('files.cancel')}</Button>{result || failed ? <Button size="sm" onClick={() => retry(value => value + 1)}>{t('files.compareAgain')}</Button> : <Button size="sm" disabled={!comparison || busy || !selected.length} onClick={() => void apply()}>{t('files.confirmReturn')}</Button>}</>}><div style={surface}><div>{t('files.source')} <code>{target.sandboxId}</code> · <code>{path}</code></div>{comparison && <div>{t('files.workspace')} <code>{comparison.workspace}</code></div>}{!comparison && !failed && <div role="status">{t('files.comparing')}</div>}{failed && <div role="alert">{t('files.returnFailed')}</div>}{comparison && !result && <div style={{ overflow: 'auto', maxHeight: '35vh' }}><table style={{ width: '100%', textAlign: 'left' }}><thead><tr><th>{t('files.name')}</th><th>{t('files.size')}</th><th>{t('files.return')}</th></tr></thead><tbody>{comparison.entries.map(entry => <tr key={entry.path}><td><code>{entry.path}</code></td><td>{sizeLabel(entry.size)}</td><td>{entry.status === 'new' || entry.status === 'conflict' ? <Checkbox checked={selected.includes(entry.path)} disabled={busy || failed} label={t(entry.status === 'new' ? 'files.new' : 'files.overwrite')} onChange={checked => setSelected(current => checked ? [...current, entry.path] : current.filter(value => value !== entry.path))} /> : <span>{t(entry.status === 'same' ? 'files.same' : 'files.blocked')}</span>}{entry.status === 'conflict' && <><div>{t('files.returnConflict')}</div><Button size="sm" variant="ghost" onClick={() => setDiff(entry.path)}>{t('files.diff')}</Button></>}{entry.reason && <div>{entry.reason}</div>}</td></tr>)}</tbody></table></div>}{diffEntry && !result && <div style={surface}><strong>{diffEntry.path}</strong>{diffEntry.sourceText !== undefined && diffEntry.targetText !== undefined ? <><span>{t('files.sourceVersion')}</span><pre style={textBox}>{diffEntry.sourceText}</pre><span>{t('files.targetVersion')}</span><pre style={textBox}>{diffEntry.targetText}</pre></> : <span>{t('files.binaryDiff')}</span>}</div>}{busy && <div role="status">{t('files.pending')}</div>}{result && <div style={surface} role="status"><strong>{t(result.status === 'completed' ? 'files.returnCompleted' : result.status === 'stale' ? 'files.stale' : result.status === 'canceled' ? 'files.canceled' : 'files.returnFailed')}</strong><PathList title={t('files.completedPaths')} paths={result.completedPaths} /><PathList title={t('files.pendingPaths')} paths={result.pendingPaths} />{result.failedPath && <div>{t('files.failedPath')} <code>{result.failedPath}</code></div>}{!!result.unconfirmedPaths?.length && <PathList title={t('files.unconfirmedPaths')} paths={result.unconfirmedPaths} />}<div>{result.message}</div></div>}</div></Modal>
}
function PathList({ title, paths }: { title: string; paths: string[] }) { return <div>{title} {paths.length}{paths.length > 0 && <ul style={{ margin: '4px 0', paddingLeft: 20 }}>{paths.map(path => <li key={path}><code>{path}</code></li>)}</ul>}</div> }
