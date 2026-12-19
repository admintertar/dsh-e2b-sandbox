import { useEffect, useRef, useState } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, StateDot, IconPauseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelAction, PanelRemote } from '../panel-wire.js'
import type { PanelSnapshot } from '../panel.js'
import type { E2bSettingsKey } from './locales.ts'
import { panelToolLabel, type PanelTranslate } from './session-panel.js'
import { CommandOutput } from './command-output.tsx'

export interface PanelFace {
  keyedHooks: { panel: (id: string) => ObservableSnapshot<PanelSnapshot | undefined> | undefined }
  panelSessionId: string
  manage: PanelRemote['manage']
  commands: Pick<PanelRemote, 'output' | 'stop'>
}

export function duration(ms: number, t: PanelTranslate): string {
  if (!Number.isFinite(ms)) return '—'
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return Math.floor(hours / 24) + t('panel.day') + hours % 24 + t('panel.hour')
  if (hours) return hours + t('panel.hour') + minutes % 60 + t('panel.minute')
  if (minutes) return minutes + t('panel.minute') + seconds % 60 + t('panel.second')
  return seconds + t('panel.second')
}

type StatusProps = PropsRuntime<'conversation.session.panel.activity.item.status'> & InjectFace<PanelFace>
export function SandboxStatus({ panelSessionId, usePanel, status }: StatusProps) {
  const state = usePanel(panelSessionId, frame => frame?.sandbox?.state) ?? status
  if (state === 'running') return <StateDot state="ongoing" size={14} />
  if (state === 'paused') return <IconPauseOutlineRegular size={14} />
  if (state === 'unknown') return <StateDot state="warning" />
  return <StateDot state={state === 'done' ? 'done' : state === 'failed' ? 'error' : 'idle'} />
}

type ContentProps = PropsRuntime<'conversation.session.panel.activity.item.content'> & PropsLocale<'settings.e2bSandbox'> & InjectFace<PanelFace>
export function SandboxDetails({ panelSessionId, usePanel, manage, commands, t }: ContentProps) {
  const frame = usePanel(panelSessionId)
  const sandbox = frame?.sandbox
  // Row labels may update only once a minute. The drawer counts down to the second.
  const ticking = sandbox?.state === 'running' || frame?.activities.some(item => item.status === 'running')
  const [, tick] = useState(0)
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => tick(value => value + 1), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  if (!sandbox || !frame || frame.sessionId !== panelSessionId) return null
  const now = Date.now()
  const selectionId = sandbox.selectionId
  const current = frame.activities.filter(item => item.status === 'running' && item.sandboxId === sandbox.sandboxId
    && (!selectionId || item.tool !== 'e2b_run_command'))
  const expiry = Date.parse(sandbox.endAt)
  const rows = [
    ['ID', sandbox.sandboxId],
    [t('provider'), t(sandbox.provider === 'aliyun' ? 'aliyun' : 'custom')],
    [t('panel.region'), sandbox.region],
    [t('template'), sandbox.templateId],
    [t('panel.status'), t(sandbox.state === 'running' ? 'panel.running' : sandbox.state === 'paused' ? 'panel.paused' : 'panel.unknown')],
    [t('panel.remaining'), sandbox.state === 'running' ? duration(expiry - now, t) : '—'],
  ]
  if (sandbox.state === 'unknown') {
    if (sandbox.lastState) rows.push([t('panel.lastState'), t(sandbox.lastState === 'running' ? 'panel.running' : 'panel.paused')])
    if (Number.isFinite(expiry)) rows.push([t('panel.endAt'), new Date(expiry).toLocaleString()])
  }
  return (
    <div style={{
      display: 'grid', gap: 8, padding: '4px 6px 8px 30px', overflowWrap: 'anywhere',
      font: 'var(--dsw-font-xs-13)', color: 'var(--dsw-alias-label-primary)',
    }}>
      <dl style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '4px 10px', margin: 0 }}>
        {rows.map(([label, value]) => value && (
          <div key={label} style={{ display: 'contents' }}>
            <dt style={{ color: 'var(--dsw-alias-label-secondary)' }}>{label}</dt>
            <dd style={{ margin: 0 }}>{value}</dd>
          </div>
        ))}
      </dl>
      {sandbox.state === 'unknown' && <span>{t('panel.retrying')}</span>}
      {selectionId && <CommandOutput key={'output-' + selectionId} sessionId={frame.sessionId} sandboxId={sandbox.sandboxId}
        selectionId={selectionId} remote={commands} t={t} />}
      {current.length > 0 && (
        <div>
          {t('panel.current')}
          {current.map(item => (
            <div key={item.id}>
              {item.tool === 'e2b_run_command' && item.commandPreview
                ? <code>$ {item.commandPreview}</code>
                : panelToolLabel(item.tool, t)} · {duration(now - item.startedAt, t)}
            </div>
          ))}
        </div>
      )}
      {selectionId && sandbox.state !== 'unknown' && (
        <Controls key={selectionId} t={t} canPause={sandbox.state === 'running'} id={sandbox.sandboxId}
          run={(action, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, signal)} />
      )}
    </div>
  )
}

function Controls({ run, canPause, t, id }: {
  run: (action: PanelAction, signal: AbortSignal) => ReturnType<PanelRemote['manage']>
  canPause: boolean
  id: string
  t: PanelTranslate
}) {
  const lock = useRef(false)
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState<PanelAction>()
  const [message, setMessage] = useState<E2bSettingsKey>()
  async function submit(action: PanelAction) {
    if (lock.current) return
    lock.current = true
    setPending(action)
    setMessage(undefined)
    try {
      const result = await run(action, AbortSignal.timeout(35_000))
      if (!result.ok || result.value === 'failed') setMessage('panel.manageFailed')
      else if (result.value === 'busy') setMessage('panel.busy')
      else if (result.value === 'stale') setMessage('panel.stale')
    } catch { setMessage('panel.manageFailed') }
    finally {
      lock.current = false
      setPending(undefined)
      setConfirm(false)
    }
  }
  return <>
    {confirm && <div role="alert">{t('panel.destroyWarning')} <code>{id}</code></div>}
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {canPause && !confirm && (
        <Button variant="outline" size="sm" disabled={!!pending} onClick={() => void submit('pause')}>
          {t(pending === 'pause' ? 'panel.pausing' : 'panel.pauseButton')}
        </Button>
      )}
      {confirm && <Button size="sm" disabled={!!pending} onClick={() => setConfirm(false)}>{t('panel.cancel')}</Button>}
      <Button variant="outline" size="sm" disabled={!!pending} style={{ color: 'var(--dsw-alias-state-error-primary)' }}
        onClick={() => confirm ? void submit('destroy') : setConfirm(true)}>
        {t(pending === 'destroy' ? 'panel.destroying' : confirm ? 'panel.confirmDestroy' : 'panel.destroyButton')}
      </Button>
    </div>
    {message && <div role="status">{t(message)}</div>}
  </>
}
