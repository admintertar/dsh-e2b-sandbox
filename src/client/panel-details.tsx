import { useEffect, useState } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, StateDot, IconPauseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { BackgroundTaskView } from '../background-tasks.js'
import type { PanelRemote } from '../panel-wire.js'
import type { PanelSnapshot } from '../panel.js'
import { LifecycleControls } from './lifecycle-controls.tsx'
import { panelToolLabel, type PanelTranslate } from './session-panel.js'
import { CommandOutput } from './command-output.tsx'
import { FileBrowser } from './file-browser.tsx'
import type { FilesRemote } from '../files-wire.js'
import { CliConnection } from './cli-connection.tsx'
import { PtyTerminal } from './pty-terminal.tsx'
import type { PtyRemote } from '../pty-wire.js'
import type { SnapshotRemote } from './session-panel.js'

export interface PanelFace {
  keyedHooks: { panel: (id: string) => ObservableSnapshot<PanelSnapshot | undefined> | undefined }
  panelSessionId: string
  manage: PanelRemote['manage']
  commands: Pick<PanelRemote, 'output' | 'stop'>
  background: Pick<PanelRemote, 'tasks' | 'input' | 'stopTask'>
  files?: FilesRemote
  pty?: PtyRemote
  snapshots?: SnapshotRemote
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
  if (state === 'unknown' || state === 'expired') return <StateDot state="warning" />
  return <StateDot state={state === 'done' ? 'done' : state === 'failed' ? 'error' : 'idle'} />
}

type ContentProps = PropsRuntime<'conversation.session.panel.activity.item.content'> & PropsLocale<'settings.e2bSandbox'> & InjectFace<PanelFace>
export function SandboxDetails({ panelSessionId, usePanel, manage, commands, background, files, pty, snapshots: _snapshots, t }: ContentProps) {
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
    [t('cli.id'), sandbox.sandboxId],
    [t('provider'), t(sandbox.provider === 'aliyun' ? 'aliyun' : 'custom')],
    [t('apiUrl'), sandbox.apiUrl],
    [t('domain'), sandbox.domain],
    [t('panel.region'), sandbox.region],
    [t('template'), sandbox.templateId],
    [t('panel.status'), t(sandbox.state === 'running' ? 'panel.running' : sandbox.state === 'paused' ? 'panel.paused' : sandbox.state === 'expired' ? 'panel.expired' : 'panel.unknown')],
    [t('panel.remaining'), sandbox.state === 'running' ? duration(expiry - now, t) : '—'],
  ]
  if (sandbox.state === 'unknown') {
    if (sandbox.lastState) rows.push([t('panel.lastState'), t(sandbox.lastState === 'running' ? 'panel.running' : 'panel.paused')])
  }
  if (sandbox.state !== 'paused' && Number.isFinite(expiry)) {
    rows.push([t('panel.endAt'), new Date(expiry).toLocaleString()])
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
      {selectionId && sandbox.state === 'running' && files && <FileBrowser key={'files-' + selectionId}
        sessionId={frame.sessionId} sandboxId={sandbox.sandboxId} selectionId={selectionId} remote={files} t={t} />}
      <CliConnection key={selectionId ?? sandbox.sandboxId} sandbox={sandbox} t={t} />
      {selectionId && (
        <LifecycleControls key={selectionId} t={t} sandbox={sandbox} now={now}
          run={(action, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, signal)} />
      )}
      {selectionId && <BackgroundTasksPanel frame={frame} sandbox={sandbox} background={background} t={t} />}
      {selectionId && pty && <PtyTerminal remote={pty} sessionId={frame.sessionId} sandboxId={sandbox.sandboxId}
        selectionId={selectionId} sandboxState={sandbox.state} t={t} />}
    </div>
  )
}

function BackgroundTasksPanel({ frame, sandbox, background, t }: {
  frame: PanelSnapshot
  sandbox: NonNullable<PanelSnapshot['sandbox']>
  background: PanelFace['background']
  t: PanelTranslate
}) {
  const [open, setOpen] = useState(false)
  const [tasks, setTasks] = useState<BackgroundTaskView[]>([])
  const [disconnected, setDisconnected] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setDisconnected(false)
    void (async () => {
      try {
        for await (const next of background.tasks(frame.sessionId, sandbox.sandboxId, sandbox.selectionId!, controller.signal)) {
          if (controller.signal.aborted) return
          setTasks(next)
        }
      } catch { /* A revoked or lost stream is rendered as an explicit reconnect state. */ }
      if (!controller.signal.aborted) setDisconnected(true)
    })()
    return () => controller.abort()
  }, [open, attempt, frame.sessionId, sandbox.sandboxId, sandbox.selectionId, background])
  return <section style={{ display: 'grid', gap: 6 }}>
    <Button variant="outline" size="sm" onClick={() => setOpen(value => !value)}>
      {t('panel.moreBackground')}
    </Button>
    {open && <div style={{ display: 'grid', gap: 8, padding: '6px 0' }}>
      <strong>{t('panel.backgroundTasks')}</strong>
      {disconnected && <div role="status">{t('panel.backgroundDisconnected')} <Button size="sm" onClick={() => setAttempt(value => value + 1)}>{t('panel.backgroundReconnect')}</Button></div>}
      {!disconnected && tasks.length === 0 && <span>{t('panel.backgroundEmpty')}</span>}
      {tasks.map(task => <BackgroundTaskRow key={task.id} task={task} frame={frame} sandbox={sandbox} background={background} t={t} />)}
    </div>}
  </section>
}

function BackgroundTaskRow({ task, frame, sandbox, background, t }: {
  task: BackgroundTaskView
  frame: PanelSnapshot
  sandbox: NonNullable<PanelSnapshot['sandbox']>
  background: PanelFace['background']
  t: PanelTranslate
}) {
  const [value, setValue] = useState('')
  const [message, setMessage] = useState<string>()
  const active = task.status === 'running' || task.status === 'waiting' || task.status === 'starting'
  const elapsed = (task.endedAt ?? Date.now()) - task.startedAt
  async function send() {
    setMessage(undefined)
    try {
      const result = await background.input(frame.sessionId, sandbox.sandboxId, sandbox.selectionId!, task.id, value, AbortSignal.timeout(15_000))
      setMessage(result.ok && result.value === 'ok' ? t('panel.backgroundInputSent')
        : result.ok && result.value === 'unsupported' ? t('panel.backgroundNoInput')
          : result.ok && result.value === 'unverified' ? t('panel.backgroundUnknown') : t('panel.backgroundInputFailed'))
      if (result.ok && result.value === 'ok') setValue('')
    } catch { setMessage(t('panel.backgroundInputFailed')) }
  }
  async function stop() {
    setMessage(undefined)
    try {
      const result = await background.stopTask(frame.sessionId, sandbox.sandboxId, sandbox.selectionId!, task.id, AbortSignal.timeout(20_000))
      setMessage(result.ok && result.value === 'ok' ? t('panel.backgroundStopped')
        : result.ok && result.value === 'unverified' ? t('panel.backgroundUnknown') : t('panel.backgroundStopFailed'))
    } catch { setMessage(t('panel.backgroundStopFailed')) }
  }
  const status = task.status === 'waiting' ? t('panel.backgroundWaiting')
    : task.status === 'unknown' ? t('panel.backgroundUnknown')
      : task.status === 'timed-out' ? t('panel.backgroundTimedOut') : task.status
  return <article style={{ display: 'grid', gap: 4, padding: 8, borderRadius: 6, background: 'var(--dsw-alias-fill-secondary, rgba(127,127,127,.09))' }}>
    <div><strong>{task.commandPreview ?? task.callId}</strong> · {status} · {duration(elapsed, t)}</div>
    {task.exitCode !== undefined && <div>{t('panel.backgroundExit')} {task.exitCode}</div>}
    {task.historyGap && <div role="status">{t('panel.backgroundHistoryGap')}</div>}
    {task.chunks.length > 0 && <pre style={{ maxHeight: 120, overflow: 'auto', whiteSpace: 'pre-wrap', margin: 0 }}>{task.chunks.slice(-12).map(chunk => chunk.text).join('')}</pre>}
    {active && task.stdinOpen && <div style={{ display: 'flex', gap: 6 }}>
      <Input aria-label={t('panel.backgroundInput')} value={value} onChange={event => setValue(event.target.value)} />
      <Button size="sm" disabled={!value} onClick={() => void send()}>{t('panel.backgroundSend')}</Button>
    </div>}
    {active && !task.stdinOpen && <span>{t('panel.backgroundNoInput')}</span>}
    {active && <Button size="sm" variant="outline" onClick={() => void stop()}>{t('panel.backgroundStop')}</Button>}
    {message && <span role="status">{message}</span>}
  </article>
}
