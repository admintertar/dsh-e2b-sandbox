import { useEffect, useRef, useState } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, StateDot, IconPauseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelAction, PanelRemote } from '../panel-wire.js'
import type { PanelSnapshot } from '../panel.js'
import type { TaskRemote } from '../tasks/wire.js'
import { TaskMenu } from './task-menu.tsx'
import type { E2bSettingsKey } from './locales.ts'
import { duration, panelToolLabel, renewalEstimate, type PanelTranslate } from './panel-projection.js'
import { SandboxSelector } from './sandbox-selector.js'
import type { PreviewRemote } from '../preview/wire.js'

export { duration } from './panel-projection.js'

export interface PanelFace {
  keyedHooks: { panel: (id: string) => ObservableSnapshot<PanelSnapshot | undefined> | undefined }
  panelSessionId: string
  manage: PanelRemote['manage']
  list: PanelRemote['list']
  connect: PanelRemote['connect']
  create: PanelRemote['create']
  taskRemote: TaskRemote
  previewRemote: PreviewRemote
  taskLocale: () => 'zh' | 'en'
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
export function SandboxDetails({ panelSessionId, usePanel, manage, list, connect, create, taskRemote, previewRemote, taskLocale, t }: ContentProps) {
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
  if (!frame || frame.sessionId !== panelSessionId) return null
  if (!sandbox) return <div style={{ padding: '4px 6px 8px 30px' }}>
    <SandboxSelector sessionId={frame.sessionId} list={list} connect={connect} create={create} t={t} />
  </div>
  const now = Date.now()
  const selectionId = sandbox.selectionId
  const current = frame.activities.filter(item => item.status === 'running' && item.sandboxId === sandbox.sandboxId)
  const expiry = Date.parse(sandbox.endAt)
  const rows = [
    ['ID', sandbox.sandboxId],
    [t('provider'), t(sandbox.provider === 'aliyun' ? 'aliyun' : 'custom')],
    [t('panel.region'), sandbox.region],
    [t('template'), sandbox.templateId],
    [t('panel.status'), t(sandbox.state === 'running' ? 'panel.running' : sandbox.state === 'paused' ? 'panel.paused' : 'panel.unknown')],
    [t('panel.remaining'), sandbox.state === 'running' ? duration(expiry - now, t) : '—'],
  ]
  if (Number.isFinite(expiry)) rows.push([t('panel.endAt'), new Date(expiry).toLocaleString()])
  if (sandbox.state === 'unknown' && sandbox.lastState) {
    rows.push([t('panel.lastState'), t(sandbox.lastState === 'running' ? 'panel.running' : 'panel.paused')])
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
      {sandbox.state === 'paused' && <span>{t('panel.pausedStorage')}</span>}
      {sandbox.state === 'paused' && <span>{t('panel.autoResumeHint')}</span>}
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
      <SandboxSelector sessionId={frame.sessionId} list={list} connect={connect} create={create} t={t} />
      {selectionId && (
        <Controls key={selectionId} t={t} state={sandbox.state} endAt={sandbox.endAt} id={sandbox.sandboxId}
          run={(action, timeoutMs, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, timeoutMs, signal)} />
      )}
      {selectionId && taskRemote && sandbox.state === 'running' && (
        <TaskMenu key={'tasks-' + selectionId} sessionId={frame.sessionId} sandboxId={sandbox.sandboxId}
          selectionId={selectionId} endAt={sandbox.endAt} remote={taskRemote} locale={taskLocale()} />
      )}
      {selectionId && previewRemote && sandbox.state === 'running' && (
        <PreviewMenu sessionId={frame.sessionId} sandboxId={sandbox.sandboxId} selectionId={selectionId}
          preview={previewRemote} tasks={taskRemote} locale={taskLocale()} />
      )}
    </div>
  )
}

function PreviewMenu(props: { sessionId: string, sandboxId: string, selectionId: string, preview: PreviewRemote, tasks: TaskRemote, locale: 'en' | 'zh' }) {
  const [open, setOpen] = useState(false)
  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}>{props.locale === 'zh' ? '应用预览' : 'Application preview'}</Button>
  return <div role="region" aria-label={props.locale === 'zh' ? '应用预览' : 'Application preview'}><Button variant="outline" size="sm" onClick={() => setOpen(false)}>{props.locale === 'zh' ? '关闭' : 'Close'}</Button><PreviewList {...props} /></div>
}

function PreviewList(props: { sessionId: string, sandboxId: string, selectionId: string, preview: PreviewRemote, tasks: TaskRemote, locale: 'en' | 'zh' }) {
  const [items, setItems] = useState<import('../preview/remote.js').PreviewSnapshot[]>([])
  const [error, setError] = useState<string>()
  const [active, setActive] = useState<import('../preview/remote.js').PreviewSnapshot>()
  const [output, setOutput] = useState<import('../tasks/types.js').TaskOutputFrame>()
  const [showOutput, setShowOutput] = useState(false)
  const text = props.locale === 'zh' ? { empty: '没有已确认监听的服务', denied: '权限不足', unavailable: '服务不可用', refresh: '刷新', open: '打开', stop: '停止任务', copy: '复制地址', public: '公开', protected: '受保护' } : { empty: 'No verified listening services', denied: 'Permission denied', unavailable: 'Service unavailable', refresh: 'Refresh', open: 'Open', stop: 'Stop task', copy: 'Copy address', public: 'Public', protected: 'Protected' }
  const load = async () => {
    try { const result = await props.preview.list(props.sessionId, props.sandboxId, props.selectionId, AbortSignal.timeout(15_000)); if (!result.ok) throw Object.assign(new Error(), { code: (result as { error?: { code?: string } }).error?.code }); setItems(result.value); setError(undefined) }
    catch (cause) { setError((cause as { code?: string })?.code === 'remote-access/denied' ? text.denied : text.unavailable) }
  }
  useEffect(() => { void load() }, [props.sessionId, props.sandboxId, props.selectionId])
  useEffect(() => () => {
    if (active?.routeId) void props.preview.close(props.sessionId, props.sandboxId, props.selectionId, active.routeId, AbortSignal.timeout(5_000))
  }, [active, props.preview, props.sessionId, props.sandboxId, props.selectionId])
  useEffect(() => {
    if (!active || !showOutput) return
    const controller = new AbortController()
    void (async () => {
      try { for await (const frame of props.tasks.watch(props.sessionId, props.sandboxId, props.selectionId, active.taskRef, controller.signal)) { setOutput(frame); if (frame.ended) break } }
      catch { /* task output remains optional */ }
    })()
    return () => controller.abort()
  }, [active, showOutput, props.tasks, props.sessionId, props.sandboxId, props.selectionId])
  const open = async (item: import('../preview/remote.js').PreviewSnapshot) => { try { const result = item.routeId ? { ok: true as const, value: item } : await props.preview.open(props.sessionId, props.sandboxId, props.selectionId, item.taskRef, item.port, AbortSignal.timeout(15_000)); if (!result.ok) throw new Error('open failed'); setActive(result.value) } catch { setError(text.unavailable) } }
  const stop = async (item: import('../preview/remote.js').PreviewSnapshot) => { try { await props.tasks.manage(props.sessionId, props.sandboxId, props.selectionId, item.taskRef, 'kill', '', 0, AbortSignal.timeout(15_000)); await load() } catch { setError(text.unavailable) } }
  return <div style={{ display: 'grid', gap: 6, marginTop: 6 }}><Button variant="outline" size="sm" onClick={() => void load()}>{text.refresh}</Button>{error && <div role="alert">{error}</div>}{!error && items.length === 0 && <div role="status">{text.empty}</div>}{items.map(item => <div key={item.taskRef + ':' + item.port}><span><code>{item.taskRef.slice(0, 8)}</code> · :{item.port} · {item.access === 'public' ? text.public : text.protected} · {item.status}</span><div style={{ display: 'flex', gap: 6 }}><Button size="sm" disabled={item.status !== 'ready'} onClick={() => void open(item)}>{text.open}</Button><Button size="sm" variant="outline" onClick={() => { setActive(item); setShowOutput(value => !value) }}>{props.locale === 'zh' ? '服务输出' : 'Service output'}</Button><Button size="sm" variant="outline" onClick={() => void stop(item)}>{text.stop}</Button>{item.access === 'public' && item.publicUrl && <Button size="sm" variant="outline" onClick={() => void navigator.clipboard?.writeText(item.publicUrl!)}>{text.copy}</Button>}</div></div>)}{active?.routeId && <><iframe title="preview" src={active.publicUrl ?? '/e2b/preview/' + active.routeId + '/'} sandbox="allow-scripts" style={{ width: '100%', minHeight: 280 }} />{showOutput && <pre style={{ maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{output?.stdout || output?.stderr || '—'}</pre>}</>}</div>
}

function Controls({ run, state, endAt, t, id }: {
  run: (action: PanelAction, timeoutMs: number, signal: AbortSignal) => ReturnType<PanelRemote['manage']>
  state: string
  endAt: string
  id: string
  t: PanelTranslate
}) {
  const lock = useRef(false)
  const [confirmDestroy, setConfirmDestroy] = useState(false)
  const [confirmShortening, setConfirmShortening] = useState(false)
  const [renewOpen, setRenewOpen] = useState(false)
  const [durationChoice, setDurationChoice] = useState('30')
  const [customMinutes, setCustomMinutes] = useState('30')
  const [pending, setPending] = useState<PanelAction>()
  const [message, setMessage] = useState<E2bSettingsKey>()
  const lastConfirmedState = useRef(state)
  useEffect(() => {
    if (state === 'running' && lastConfirmedState.current === 'paused') setMessage('panel.resumed')
    if (state === 'running' || state === 'paused') lastConfirmedState.current = state
  }, [state])
  const durationMinutes = durationChoice === 'custom' ? customMinutes : durationChoice
  const estimate = renewalEstimate(durationMinutes, endAt)
  async function submit(action: PanelAction, timeoutMs = 0) {
    if (lock.current) return
    lock.current = true
    let completed = false
    setPending(action)
    setMessage(undefined)
    try {
      const result = await run(action, timeoutMs, AbortSignal.timeout(35_000))
      if (!result.ok) {
        const error = (result as unknown as { error?: { code?: string } }).error
        setMessage(error?.code === 'remote-access/denied' ? 'panel.manageDenied' : 'panel.manageOffline')
      }
      else if (result.value === 'failed') setMessage('panel.manageFailed')
      else if (result.value === 'busy') setMessage('panel.busy')
      else if (result.value === 'stale') setMessage('panel.stale')
      else if (result.value === 'denied') setMessage('panel.manageDenied')
      else if (result.value === 'rejected') setMessage('panel.manageRejected')
      else if (result.value === 'offline') setMessage('panel.manageOffline')
      else if (action === 'renew') {
        setMessage('panel.renewed')
        completed = true
      }
    } catch (error) {
      const code = (error as { code?: string })?.code
      setMessage(code === 'remote-access/denied' ? 'panel.manageDenied' : 'panel.manageOffline')
    }
    finally {
      lock.current = false
      setPending(undefined)
      if (action === 'destroy') setConfirmDestroy(false)
      if (action === 'renew' && completed) {
        setRenewOpen(false)
        setConfirmShortening(false)
      }
    }
  }
  return <>
    {confirmDestroy && <div role="alert">{t('panel.destroyWarning')} <code>{id}</code></div>}
    {renewOpen && <div role="group" aria-label={t('panel.renewTitle')} style={{ display: 'grid', gap: 6 }}>
      <strong>{t('panel.renewTitle')} · {id}</strong>
      <span>{t('panel.remaining')}: {duration(Date.parse(endAt) - Date.now(), t)}</span>
      {Number.isFinite(estimate.currentExpiry) && <span>{t('panel.endAt')}: {new Date(estimate.currentExpiry).toLocaleString()}</span>}
      <label htmlFor="e2b-renew-minutes">{t('panel.renewForMinutes')}</label>
      <select id="e2b-renew-minutes" value={durationChoice} disabled={!!pending} onChange={event => { setDurationChoice(event.target.value); setConfirmShortening(false) }}>
        <option value="10">10 {t('panel.minute')}</option>
        <option value="30">30 {t('panel.minute')}</option>
        <option value="60">1 {t('panel.hour')}</option>
        <option value="1440">1 {t('panel.day')}</option>
        <option value="custom">{t('panel.renewCustomMinutes')}</option>
      </select>
      {durationChoice === 'custom' && <>
        <label htmlFor="e2b-renew-custom">{t('panel.renewCustomMinutes')}</label>
        <input id="e2b-renew-custom" type="number" min="1" step="1" value={customMinutes} disabled={!!pending}
          onChange={event => { setCustomMinutes(event.target.value); setConfirmShortening(false) }} />
      </>}
      {estimate.valid && <span>{t('panel.renewEstimated')}: {new Date(estimate.estimatedEnd).toLocaleString()}</span>}
      {estimate.shortening && <div role="alert">{t('panel.renewShortens')} {duration(estimate.currentExpiry - Date.now(), t)} → {duration(estimate.timeoutMs, t)}</div>}
      {estimate.expiryUnknown && <div role="alert">{t('panel.renewExpiryUnknown')}</div>}
    </div>}
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {state === 'running' && !confirmDestroy && !renewOpen && (
        <Button variant="outline" size="sm" disabled={!!pending} onClick={() => void submit('pause')}>
          {t(pending === 'pause' ? 'panel.pausing' : 'panel.pauseButton')}
        </Button>
      )}
      {state === 'paused' && !confirmDestroy && !renewOpen && (
        <Button variant="outline" size="sm" disabled={!!pending} onClick={() => void submit('resume')}>
          {t(pending === 'resume' ? 'panel.resuming' : 'panel.resumeButton')}
        </Button>
      )}
      {(state === 'running' || state === 'paused') && !confirmDestroy && !renewOpen && (
        <Button variant="outline" size="sm" disabled={!!pending} onClick={() => setRenewOpen(true)}>{t('panel.renewButton')}</Button>
      )}
      {renewOpen && <Button size="sm" disabled={!!pending || !estimate.valid || state === 'unknown'} onClick={() => {
        if (estimate.confirmationRequired && !confirmShortening) setConfirmShortening(true)
        else void submit('renew', estimate.timeoutMs)
      }}>
        {t(pending === 'renew' ? 'panel.renewing' : estimate.confirmationRequired && confirmShortening ? 'panel.confirmShorten' : 'panel.renewConfirm')}
      </Button>}
      {renewOpen && estimate.shortening && !pending && <Button variant="outline" size="sm" onClick={() => { setRenewOpen(false); setConfirmShortening(false) }}>{t('panel.keepCurrent')}</Button>}
      {(confirmDestroy || renewOpen) && <Button variant="outline" size="sm" disabled={!!pending} onClick={() => { setConfirmDestroy(false); setRenewOpen(false); setConfirmShortening(false) }}>{t('panel.cancel')}</Button>}
      {!renewOpen && state !== 'unknown' && <Button variant="outline" size="sm" disabled={!!pending} style={{ color: 'var(--dsw-alias-state-error-primary)' }}
        onClick={() => confirmDestroy ? void submit('destroy') : setConfirmDestroy(true)}>
        {t(pending === 'destroy' ? 'panel.destroying' : confirmDestroy ? 'panel.confirmDestroy' : 'panel.destroyButton')}
      </Button>}
    </div>
    {message && <div role="status">{t(message)}</div>}
  </>
}
