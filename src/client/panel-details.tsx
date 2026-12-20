import { useEffect, useRef, useState } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, StateDot, IconPauseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelAction, PanelRemote } from '../panel-wire.js'
import type { PanelSnapshot } from '../panel.js'
import { hasCommandOutputGap, type CommandSnapshot, type CommandStatus } from '../commands/types.js'
import type { TaskRemote } from '../tasks/wire.js'
import { TaskMenu } from './task-menu.tsx'
import type { E2bSettingsKey } from './locales.ts'
import { duration, panelToolLabel, renewalEstimate, type PanelTranslate } from './panel-projection.js'
import { SandboxSelector } from './sandbox-selector.js'

export { duration } from './panel-projection.js'

export interface PanelFace {
  keyedHooks: { panel: (id: string) => ObservableSnapshot<PanelSnapshot | undefined> | undefined }
  panelSessionId: string
  manage: PanelRemote['manage']
  commands: PanelRemote['watchCommand']
  stopCommand: PanelRemote['stopCommand']
  list: PanelRemote['list']
  connect: PanelRemote['connect']
  create: PanelRemote['create']
  taskRemote: TaskRemote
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
export function SandboxDetails({
  panelSessionId, usePanel, manage, commands, stopCommand, list, connect, create, taskRemote, taskLocale, t,
}: ContentProps) {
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
  const commandFrames = frame.commands ?? []
  const current = frame.activities.filter(item => item.status === 'running' && item.sandboxId === sandbox.sandboxId)
  const otherActivities = current.filter(item => !selectionId || !commandFrames.some(command => command.commandId === item.id))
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
      {(current.length > 0 || commandFrames.length > 0) && (
        <div>
          {t('panel.current')}
          {selectionId && commandFrames.map(command => {
            const activity = current.find(item => item.id === command.commandId)
            return <CommandDetails key={selectionId + ':' + command.commandId}
              sessionId={frame.sessionId} sandboxId={sandbox.sandboxId} selectionId={selectionId}
              commandId={command.commandId} command={activity?.commandPreview ?? t('panel.run')}
              startedAt={command.startedAt} status={command.status} watch={commands} stop={stopCommand} t={t} />
          })}
          {otherActivities.map(item => (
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
    </div>
  )
}

function CommandDetails({ sessionId, sandboxId, selectionId, commandId, command, startedAt, status, watch, stop, t }: {
  sessionId: string; sandboxId: string; selectionId: string; commandId: string; command: string; startedAt: number; status: CommandStatus
  watch: PanelRemote['watchCommand']; stop: PanelRemote['stopCommand']; t: PanelTranslate
}) {
  const [expanded, setExpanded] = useState(false)
  const [frame, setFrame] = useState<CommandSnapshot>()
  const [message, setMessage] = useState<E2bSettingsKey>()
  const [stopping, setStopping] = useState(false)
  const currentStatus = frame?.status ?? status
  useEffect(() => {
    if (!expanded) { setFrame(undefined); return }
    setFrame(undefined)
    setMessage(undefined)
    const abort = new AbortController()
    void (async () => {
      try {
        for await (const value of watch(sessionId, sandboxId, selectionId, commandId, abort.signal)) {
          if (abort.signal.aborted) return
          setFrame(value)
        }
        if (!abort.signal.aborted) {
          setFrame(undefined)
          setMessage('panel.outputDisconnected')
        }
      } catch {
        if (!abort.signal.aborted) {
          setFrame(undefined)
          setMessage('panel.outputDisconnected')
        }
      }
    })()
    return () => abort.abort()
  }, [expanded, sessionId, sandboxId, selectionId, commandId, watch])
  async function stopCommand() {
    setStopping(true)
    setMessage(undefined)
    try {
      const result = await stop(sessionId, sandboxId, selectionId, commandId, AbortSignal.timeout(15_000))
      if (!result.ok || result.value === 'failed') setMessage('panel.manageFailed')
      else if (result.value === 'pending') setMessage('panel.stopPending')
      else if (result.value === 'finished') setMessage('panel.commandFinished')
      else if (result.value === 'stale') setMessage('panel.stale')
    } catch { setMessage('panel.manageFailed') }
    finally { setStopping(false) }
  }
  return <div style={{ marginLeft: 12, display: 'grid', gap: 4 }}>
    <code>$ {command}</code>
    <div style={{ display: 'flex', gap: 6 }}>
      <Button variant="outline" size="sm" onClick={() => setExpanded(value => !value)}>{t(expanded ? 'panel.hideOutput' : 'panel.showOutput')}</Button>
      {currentStatus === 'running' || currentStatus === 'stopping' ? <Button variant="outline" size="sm" disabled={stopping || currentStatus === 'stopping'} onClick={() => void stopCommand()}>{t(stopping || currentStatus === 'stopping' ? 'panel.stoppingCommand' : 'panel.stopCommand')}</Button> : null}
    </div>
    {expanded && <CommandOutput frame={frame} startedAt={startedAt} t={t} />}
    {message && <div role="status">{t(message)}</div>}
  </div>
}

export interface CommandOutputProps {
  frame?: CommandSnapshot
  startedAt: number
  t: PanelTranslate
}

export function CommandOutput({ frame, startedAt, t }: CommandOutputProps) {
  const output = frame?.chunks.map(chunk => '[' + chunk.stream + '] ' + chunk.text).join('') ?? ''
  // Coalescing may retain the first sequence number after part of its text is evicted.
  const hasMissingOutput = frame && (frame.historyTruncated || hasCommandOutputGap(frame))
  return <div style={{ maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'var(--dsw-font-mono)', fontSize: 12 }}>
    {!frame && <span>{t('panel.connectingOutput')}</span>}
    {frame?.historyTruncated && <div role="status">{t('panel.outputTruncated')}</div>}
    {hasMissingOutput && <div role="status">{t('panel.outputMissing')}</div>}
    {frame && <div>{output}</div>}
    {frame?.status === 'done' && <div>{t('panel.done')} · {t('panel.exitCode')} {frame.exitCode ?? 0}</div>}
    {frame?.status === 'failed' && <div>{t('panel.failed')} · {t('panel.exitCode')} {frame.exitCode ?? '—'}</div>}
    {(frame?.status === 'running' || frame?.status === 'stopping') && <div>{t(frame.status === 'stopping' ? 'panel.stoppingCommand' : 'panel.running')} · {duration(Date.now() - startedAt, t)}</div>}
    {frame?.status === 'canceled' && <div>{t('panel.canceled')}</div>}
  </div>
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
