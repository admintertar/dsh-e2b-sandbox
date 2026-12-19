import { useEffect, useRef, useState } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, StateDot, IconPauseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelAction, PanelRemote } from '../panel-wire.js'
import type { PanelSnapshot } from '../panel.js'
import { hasCommandOutputGap, type CommandSnapshot, type CommandStatus } from '../commands/types.js'
import type { E2bSettingsKey } from './locales.ts'
import { duration, panelToolLabel, type PanelTranslate } from './panel-projection.js'

export { duration } from './panel-projection.js'

export interface PanelFace {
  keyedHooks: { panel: (id: string) => ObservableSnapshot<PanelSnapshot | undefined> | undefined }
  panelSessionId: string
  manage: PanelRemote['manage']
  commands: PanelRemote['watchCommand']
  stopCommand: PanelRemote['stopCommand']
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
export function SandboxDetails({ panelSessionId, usePanel, manage, commands, stopCommand, t }: ContentProps) {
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
      {(current.length > 0 || frame.commands.length > 0) && (
        <div>
          {t('panel.current')}
          {current.map(item => item.tool === 'e2b_run_command' && selectionId
            ? <div key={item.id}><CommandDetails key={selectionId + ':' + item.id} sessionId={frame.sessionId} sandboxId={sandbox.sandboxId} selectionId={selectionId}
                commandId={item.id} command={item.commandPreview ?? t('panel.run')} startedAt={item.startedAt} status={item.status === 'running' ? 'running' : 'done'}
                watch={commands} stop={stopCommand} t={t} /></div>
            : <div key={item.id}>{panelToolLabel(item.tool, t)} · {duration(now - item.startedAt, t)}</div>)}
          {frame.commands.filter(item => item.status !== 'running' && item.status !== 'stopping' && !current.some(activity => activity.id === item.commandId))
            .map(item => selectionId ? <div key={item.commandId}><CommandDetails key={selectionId + ':' + item.commandId} sessionId={frame.sessionId} sandboxId={sandbox.sandboxId} selectionId={selectionId}
              commandId={item.commandId} command={t('panel.run')} startedAt={item.startedAt} status={item.status}
              watch={commands} stop={stopCommand} t={t} /></div> : null)}
        </div>
      )}
      {selectionId && sandbox.state !== 'unknown' && (
        <Controls key={selectionId} t={t} canPause={sandbox.state === 'running'} id={sandbox.sandboxId}
          run={(action, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, signal)} />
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

function CommandOutput({ frame, startedAt, t }: { frame?: CommandSnapshot; startedAt: number; t: PanelTranslate }) {
  const output = frame?.chunks.map(chunk => '[' + chunk.stream + '] ' + chunk.text).join('') ?? ''
  const hasMissingOutput = frame && hasCommandOutputGap(frame)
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
