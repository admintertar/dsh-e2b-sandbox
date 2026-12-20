import { useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelRemote, PanelSnapshotInfo, PanelSnapshotResult } from '../panel-wire.js'
import type { E2bSettingsKey } from './locales.ts'

type Translate = (key: E2bSettingsKey) => string
type SnapshotRemote = Pick<PanelRemote, 'snapshots' | 'createSnapshot' | 'createSnapshotCopies' | 'deleteSnapshot' | 'selectSnapshotCopy'>
function value<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (result.ok) return result.value
  const error = result.error as { message?: unknown }
  throw new Error(typeof error?.message === 'string' ? error.message : String(result.error))
}

export function SnapshotControls({ remote, sessionId, sandboxId, selectionId, running, t }: {
  remote: SnapshotRemote
  sessionId: string
  sandboxId: string
  selectionId: string
  running: boolean
  t: Translate
}) {
  const [items, setItems] = useState<PanelSnapshotInfo[]>([])
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<PanelSnapshotInfo>()
  const [copies, setCopies] = useState<PanelSnapshotResult['copies']>([])
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function refresh() {
    setPending('list')
    setMessage('')
    try {
      const next = value(await remote.snapshots(sessionId, sandboxId, selectionId, AbortSignal.timeout(30_000)))
      setItems(next)
      setSelected(current => current && next.find(item => item.snapshotId === current.snapshotId))
    } catch (error) { setMessage(error instanceof Error ? error.message : t('panel.snapshotRefreshFailed')) }
    finally { setPending('') }
  }

  useEffect(() => { void refresh() }, [sessionId, sandboxId, selectionId])

  async function save() {
    if (!name.trim() || pending) return
    setPending('save')
    setMessage('')
    try {
      const result = value(await remote.createSnapshot(sessionId, sandboxId, selectionId, name.trim(), AbortSignal.timeout(330_000)))
      setMessage(result.status === 'created' ? t('panel.snapshotCreated') : result.message || t('panel.snapshotFailed'))
      if (result.status === 'created') { setName(''); await refresh() }
    } catch (error) { setMessage(error instanceof Error ? error.message : t('panel.snapshotFailed')) }
    finally { setPending('') }
  }

  async function createCopies() {
    if (!selected || pending) return
    setPending('copies')
    setMessage('')
    try {
      const result = value(await remote.createSnapshotCopies(sessionId, selected.snapshotId, AbortSignal.timeout(660_000)))
      setCopies(result.copies ?? [])
      setMessage(result.message || '')
    } catch (error) { setMessage(error instanceof Error ? error.message : t('panel.snapshotFailed')) }
    finally { setPending('') }
  }

  async function remove() {
    if (!selected || pending) return
    setPending('delete')
    try {
      const result = value(await remote.deleteSnapshot(sessionId, sandboxId, selectionId, selected.snapshotId,
        selected.names[0] ?? selected.snapshotId, AbortSignal.timeout(330_000)))
      setMessage(result.status === 'deleted' ? t('panel.snapshotDeleted') : result.message || t('panel.snapshotFailed'))
      if (result.status === 'deleted') { setSelected(undefined); setConfirmDelete(false); await refresh() }
    } catch (error) { setMessage(error instanceof Error ? error.message : t('panel.snapshotFailed')) }
    finally { setPending('') }
  }

  async function selectCopy(sandboxId: string) {
    setPending(sandboxId)
    try {
      const result = value(await remote.selectSnapshotCopy(sessionId, sandboxId, AbortSignal.timeout(60_000)))
      setMessage(result.status === 'selected' ? t('panel.snapshotSelected') : result.message || t('panel.snapshotFailed'))
    } catch (error) { setMessage(error instanceof Error ? error.message : t('panel.snapshotFailed')) }
    finally { setPending('') }
  }

  return <section style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--dsw-alias-border-secondary)', paddingTop: 8 }}>
    <strong>{t('panel.snapshotsTitle')} · {sandboxId}</strong>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <Button size="sm" variant="outline" disabled={!!pending} onClick={() => void refresh()}>{t(pending === 'list' ? 'panel.snapshotLoading' : 'panel.snapshotRefresh')}</Button>
      {items.map(item => <Button key={item.snapshotId} size="sm" variant="outline" disabled={!!pending}
        onClick={() => { setSelected(item); setCopies([]); setConfirmDelete(false) }}>
        {item.names[0] ?? item.snapshotId}
      </Button>)}
    </div>
    {running && <div style={{ display: 'flex', gap: 6 }}>
      <input aria-label={t('panel.snapshotName')} value={name} maxLength={128} disabled={!!pending}
        placeholder={t('panel.snapshotName')} onChange={event => setName(event.target.value)} />
      <Button size="sm" disabled={!!pending || !name.trim()} onClick={() => void save()}>
        {t(pending === 'save' ? 'panel.snapshotSaving' : 'panel.snapshotSave')}
      </Button>
    </div>}
    {!running && <span>{t('panel.snapshotRunningOnly')}</span>}
    {selected && <div style={{ display: 'grid', gap: 6 }}>
      <div>{t('panel.snapshotId')} <code>{selected.snapshotId}</code></div>
      <div>{t('panel.snapshotName')} {selected.names.join(', ') || selected.snapshotId}</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <Button size="sm" disabled={!!pending} onClick={() => void createCopies()}>
          {t(pending === 'copies' ? 'panel.snapshotCopying' : 'panel.snapshotCreateCopies')}
        </Button>
        <Button size="sm" variant="outline" disabled={!!pending} onClick={() => setConfirmDelete(true)}>{t('panel.snapshotDelete')}</Button>
      </div>
      {confirmDelete && <div role="alert" style={{ display: 'grid', gap: 4 }}>
        <span>{t('panel.snapshotDeleteConfirm')} {selected.names[0] ?? selected.snapshotId} · {selected.snapshotId}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <Button size="sm" variant="outline" disabled={!!pending} onClick={() => setConfirmDelete(false)}>{t('panel.cancel')}</Button>
          <Button size="sm" disabled={!!pending} onClick={() => void remove()}>{t('panel.snapshotDelete')}</Button>
        </div>
      </div>}
    </div>}
    {copies?.map((copy, index) => copy.sandboxId ? <div key={copy.sandboxId} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <span>{t('panel.snapshotCopy')} {index + 1} · <code>{copy.sandboxId}</code></span>
      <Button size="sm" variant="outline" disabled={!!pending} onClick={() => void selectCopy(copy.sandboxId!)}>{t('panel.snapshotSelect')}</Button>
    </div> : <div key={index} role="status">{t('panel.snapshotCopyFailed')} {copy.error}</div>)}
    <span>{t('panel.snapshotReconnectHint')}</span>
    {message && <div role="status">{message}</div>}
  </section>
}
