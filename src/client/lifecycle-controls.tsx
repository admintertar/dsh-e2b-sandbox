import { useEffect, useId, useRef, useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelSandbox } from '../panel.js'
import { validMinutes, type PanelAction, type PanelRemote, type PanelResult } from '../panel-wire.js'
import type { E2bSettingsKey } from './locales.ts'
import type { PanelTranslate } from './session-panel.js'

const actions = { display: 'flex', gap: 6, flexWrap: 'wrap' } as const
const feedback: Record<Exclude<PanelResult, 'ok' | 'failed'>, E2bSettingsKey> = {
  stale: 'panel.stale', busy: 'panel.busy', shorten: 'panel.review', limit: 'panel.limit',
  denied: 'panel.denied', unsupported: 'panel.unsupported', network: 'panel.network', unverified: 'panel.unverified',
}

interface Props {
  run: (action: PanelAction, signal: AbortSignal) => ReturnType<PanelRemote['manage']>
  sandbox: PanelSandbox
  now: number
  t: PanelTranslate
}

export function LifecycleControls({ run, sandbox, now, t }: Props) {
  const lock = useRef(false)
  const [mode, setMode] = useState<'renew' | 'destroy'>()
  const [pending, setPending] = useState<PanelAction>()
  const [message, setMessage] = useState<E2bSettingsKey>()
  const paused = sandbox.state === 'paused' || (sandbox.state === 'unknown' && sandbox.lastState === 'paused')
  useEffect(() => {
    setMode(undefined)
    setMessage(undefined)
  }, [paused])

  async function submit(action: PanelAction) {
    if (lock.current) return
    lock.current = true
    setPending(action)
    setMessage(undefined)
    let result: PanelResult = 'network'
    try {
      const response = await run(action, AbortSignal.timeout(35_000))
      result = response.ok ? response.value : 'failed'
    } catch { /* A lost transport response leaves the outcome uncertain. */ }
    finally {
      lock.current = false
      setPending(undefined)
    }
    if (result === 'ok' || mode === 'destroy') setMode(undefined)
    if (result === 'ok') {
      if (typeof action === 'object') setMessage('panel.renewed')
    } else if (result === 'failed') {
      if (typeof action === 'object') setMessage('panel.renewFailed')
      else if (action === 'resume') setMessage('panel.resumeFailed')
      else if (action === 'pause') setMessage('panel.pauseFailed')
      else setMessage('panel.manageFailed')
    } else setMessage(feedback[result])
  }
  function show(next?: 'renew' | 'destroy') {
    setMode(next)
    setMessage(undefined)
  }
  const confirm = mode === 'destroy'
  const disabled = !!pending
  return <>
    {paused && <span>{t('panel.storage')}</span>}
    {sandbox.state === 'running' && mode === 'renew' && (
      <RenewalForm t={t} now={now} sandbox={sandbox} disabled={disabled} cancel={() => show()} submit={submit} />
    )}
    {sandbox.state !== 'unknown' && mode !== 'renew' && <>
      {confirm && <div role="alert">{t('panel.destroyWarning')} <code>{sandbox.sandboxId}</code></div>}
      <div style={actions}>
        {!confirm && !paused && <>
          <Button variant="outline" size="sm" disabled={disabled} onClick={() => show('renew')}>{t('panel.renew')}</Button>
          <Button variant="outline" size="sm" disabled={disabled} onClick={() => void submit('pause')}>
            {t(pending === 'pause' ? 'panel.pausing' : 'panel.pauseButton')}
          </Button>
        </>}
        {!confirm && paused && (
          <Button variant="outline" size="sm" disabled={disabled} onClick={() => void submit('resume')}>
            {t(pending === 'resume' ? 'panel.resuming' : 'panel.resume')}
            {message && !pending && ' · ' + t('panel.retry')}
          </Button>
        )}
        {confirm && <Button size="sm" disabled={disabled} onClick={() => show()}>{t('panel.cancel')}</Button>}
        <Button variant="outline" size="sm" disabled={disabled} style={{ color: 'var(--dsw-alias-state-error-primary)' }}
          onClick={() => confirm ? void submit('destroy') : show('destroy')}>
          {t(pending === 'destroy' ? 'panel.destroying' : confirm ? 'panel.confirmDestroy' : 'panel.destroyButton')}
        </Button>
      </div>
    </>}
    {message && <div role="status">{t(message)}</div>}
  </>
}

function RenewalForm({ t, sandbox, now, disabled, cancel, submit }: Omit<Props, 'run'> & {
  disabled: boolean
  cancel: () => void
  submit: (action: PanelAction) => void
}) {
  const group = useId()
  const [preset, setPreset] = useState<number | 'custom'>(30)
  const [custom, setCustom] = useState('45')
  const minutes = preset === 'custom' ? Number(custom) : preset
  const valid = validMinutes(minutes)
  const estimate = now + minutes * 60_000
  const shorter = valid && estimate < Date.parse(sandbox.endAt)
  return <fieldset disabled={disabled} style={{ display: 'grid', gap: 8, minWidth: 0, margin: 0, padding: 0, border: 0 }}>
    <legend>{t('panel.keepFor')}</legend>
    <div style={actions}>
      {[10, 30, 60].map(value => <label key={value}>
        <input name={group} type="radio" checked={preset === value} onChange={() => setPreset(value)} />
        {value === 60 ? '1 ' + t('panel.hour') : value + ' ' + t('panel.minutes')}
      </label>)}
    </div>
    <div style={{ ...actions, alignItems: 'center' }}>
      <label><input name={group} type="radio" checked={preset === 'custom'} onChange={() => setPreset('custom')} />{t('panel.custom')}</label>
      <Input aria-label={t('panel.minutes')} type="number" min={1} step={1} value={custom} style={{ width: 76 }}
        onFocus={() => setPreset('custom')} onChange={event => setCustom(event.target.value)} />
      {t('panel.minutes')}
    </div>
    {valid ? <span>{t('panel.estimate')} · {new Date(estimate).toLocaleString()}</span> : <span role="alert">{t('panel.invalidMinutes')}</span>}
    {shorter && <span role="alert">{t('panel.shorten')} {minutes} {t('panel.minutes')}</span>}
    <div style={actions}>
      <Button size="sm" onClick={cancel}>{t(shorter ? 'panel.keep' : 'panel.cancel')}</Button>
      <Button variant="primary" size="sm" disabled={!valid || disabled}
        onClick={() => submit({ kind: 'renew', minutes, shortenFrom: shorter ? sandbox.endAt : undefined })}>
        {t(disabled ? 'panel.renewing' : shorter ? 'panel.confirmShorten' : 'panel.confirmRenew')}
      </Button>
    </div>
  </fieldset>
}
