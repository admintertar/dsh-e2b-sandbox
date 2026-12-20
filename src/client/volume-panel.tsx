import { useRef, useState } from 'react'
import type { VolumeMountPreset, VolumeMountState } from '../volumes/types.js'

import { zh } from './locales.js'
import type { PanelTranslate } from './panel-projection.js'
import { validateVolumeMount } from '../volumes/validation.js'

export interface VolumeMountPanelProps {
  readonly mode: 'preset' | 'running'
  readonly mount?: Partial<VolumeMountPreset>
  readonly t?: PanelTranslate
  readonly progress?: 'checking' | 'mounting'
  readonly disabled?: boolean
  readonly onEdit?: (draft: VolumeMountPreset) => void
  readonly state?: VolumeMountState
  readonly mounts?: readonly { name: string; path: string }[]
  readonly onSubmit?: (mount: VolumeMountPreset, confirmed: boolean, confirmationId?: string) => Promise<VolumeMountState | void> | VolumeMountState | void
}

const mono = { fontFamily: 'var(--dsw-font-mono, ui-monospace, monospace)', fontSize: 12 }
const field = { ...mono, minWidth: 0, width: '100%', boxSizing: 'border-box' as const }

/** The settings card owns its staged fields. Running mounts belong to one selection. */
export function VolumeMountPanel({ mode, mount, state, mounts = [], progress, disabled, onEdit, onSubmit,
  t = key => zh[key] }: VolumeMountPanelProps) {
  const preset = mode === 'preset'
  const initial: VolumeMountPreset = { provider: 'aliyun', name: '', path: '', accessMode: 'readWrite', ...mount }
  const [local, setLocal] = useState(initial)
  const draft = onEdit ? initial : local
  const [result, setResult] = useState<VolumeMountState>()
  const [pending, setPending] = useState(false)
  const lock = useRef(false)
  const current = result ?? state
  const confirmation = current?.conflict?.confirmationId
  const retry = current?.status === 'failed' && current.requestApplied
  const invalid = draft.name ? validateVolumeMount(draft) : undefined
  const busy = pending || !!progress
  const edit = (change: Partial<VolumeMountPreset>) => {
    setResult(undefined)
    const next = { ...draft, allowNonEmpty: false, ...change }
    if (next.accessMode !== 'readOnly') next.readProbePath = ''
    if (onEdit) onEdit(next)
    else setLocal(next)
  }
  async function submit() {
    if (!onSubmit || lock.current || invalid || disabled || busy) return
    lock.current = true
    setPending(true)
    setResult(undefined)
    try {
      const next = await onSubmit(draft, !!confirmation, confirmation)
      if (next) setResult(next)
    } catch {
      setResult({ status: 'failed', reason: t('panel.manageOffline'), updatedAt: Date.now() })
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  const title = t(preset ? 'volumePreset' : 'volumeDirectories')
  const label = preset ? 'volumeSave' : retry ? 'volumeRetry' : confirmation ? 'volumeConfirm' : 'volumeAppend'
  return <fieldset disabled={disabled || busy} style={{ minWidth: 0, margin: 0, border: 0, padding: 0 }}>
    <legend>{title}</legend>
    <div style={{ display: 'grid', gap: 8, minWidth: 0, overflowWrap: 'anywhere' }}>
      {mounts.map(item => <div key={item.path} style={mono}>{item.path} · {item.name}</div>)}
      <label>{t('volumeName')}<input style={field} placeholder={t('volumeNameHint')} value={draft.name}
        onChange={event => edit({ name: event.currentTarget.value })} /></label>
      <label>{t('volumePath')}<input style={field} placeholder="/mnt/workspace" title={t('volumePathHint')} value={draft.path}
        onChange={event => edit({ path: event.currentTarget.value })} /></label>
      <label>{t('volumeAccessMode')}<select style={field} value={draft.accessMode}
        onChange={event => edit({ accessMode: event.currentTarget.value === 'readOnly' ? 'readOnly' : 'readWrite' })}>
        <option value="readOnly">{t('volumeReadOnly')}</option><option value="readWrite">{t('volumeReadWrite')}</option>
      </select></label>
      {draft.accessMode === 'readOnly' && <label>{t('volumeFile')}<input style={field} value={draft.readProbePath ?? ''}
        onChange={event => edit({ readProbePath: event.currentTarget.value })} /></label>}
      <small>{t('volumeHint')}</small>
      {preset && draft.name && <label><input type="checkbox" checked={draft.allowNonEmpty === true}
        onChange={event => edit({ allowNonEmpty: event.currentTarget.checked })} /> {t('volumeNonEmptyConfirm')}</label>}
      {invalid && <div role="alert">{invalid.message}</div>}
      {busy && <div role="status">{t(progress === 'mounting' ? 'volumeMounting' : 'volumeChecking')}</div>}
      {!busy && current?.status === 'mounted' && <div role="status">
        {t(current.mount?.accessMode === 'readOnly' ? 'volumeRead' : 'volumeVerified')}
      </div>}
      {!busy && current?.conflict && <div role="alert">{current.conflict.message} {confirmation && t('volumeNonEmptyConfirm')}</div>}
      {!busy && current?.reason && <div role="alert">{current.reason}</div>}
      {onSubmit && <button type="button" disabled={!draft.name || !!invalid || (preset && !draft.allowNonEmpty)}
        onClick={() => void submit()}>{t(label)}</button>}
    </div>
  </fieldset>
}
