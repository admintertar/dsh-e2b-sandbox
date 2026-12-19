import { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CommandView } from '../command-output.js'
import type { PanelRemote } from '../panel-wire.js'
import type { PanelTranslate } from './session-panel.js'
import type { E2bSettingsKey } from './locales.ts'
import { duration } from './panel-details.tsx'

const labels: Record<CommandView['status'], E2bSettingsKey> = {
  starting: 'command.starting', running: 'panel.running', stopping: 'command.stopping', stopped: 'command.stopped',
  done: 'panel.done', failed: 'panel.failed', canceled: 'panel.canceled', disconnected: 'command.interrupted',
}

type Props = {
  sessionId: string
  sandboxId: string
  selectionId: string
  remote: Pick<PanelRemote, 'output' | 'stop'>
  t: PanelTranslate
}

export function CommandOutput({ sessionId, sandboxId, selectionId, remote, t }: Props) {
  const [commands, setCommands] = useState<CommandView[]>([])
  const [disconnected, setDisconnected] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const owner = new AbortController()
    const { signal } = owner
    async function watch() {
      setDisconnected(false)
      try {
        for await (const frame of remote.output(sessionId, sandboxId, selectionId, signal)) {
          if (signal.aborted) return
          if (frame.sessionId !== sessionId || frame.sandboxId !== sandboxId || frame.selectionId !== selectionId) break
          setCommands(frame.commands)
        }
      } catch {
        // Ended and denied streams must both discard previously authorized output.
      }
      if (!signal.aborted) {
        setCommands([])
        setDisconnected(true)
      }
    }
    void watch()
    return () => owner.abort()
  }, [sessionId, sandboxId, selectionId, remote, attempt])
  if (disconnected) return <div role="status">
    {t('command.interrupted')} <Button size="sm" onClick={() => retry(value => value + 1)}>{t('command.reconnect')}</Button>
  </div>
  return <>{commands.map(command => (
    <CommandRow key={command.id} command={command} sandboxId={sandboxId} t={t}
      stop={() => remote.stop(sessionId, sandboxId, selectionId, command.id, AbortSignal.timeout(20_000))} />
  ))}</>
}

function CommandRow({ command, sandboxId, t, stop }: {
  command: CommandView
  sandboxId: string
  t: PanelTranslate
  stop: () => ReturnType<PanelRemote['stop']>
}) {
  const [open, setOpen] = useState(false)
  const [follow, setFollow] = useState(true)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const log = useRef<HTMLPreElement>(null)
  const preview = useRef<HTMLPreElement>(null)
  const { chunks, status, exitCode, endedAt, startedAt } = command
  useEffect(() => {
    if (follow && log.current) log.current.scrollTop = log.current.scrollHeight
    if (preview.current) preview.current.scrollTop = preview.current.scrollHeight
  }, [chunks, follow, open])
  async function submit() {
    setPending(true)
    setFailed(false)
    try {
      const result = await stop()
      setFailed(!result.ok || (result.value !== 'ok' && result.value !== 'busy'))
    } catch { setFailed(true) }
    finally { setPending(false) }
  }
  const stopping = pending || status === 'stopping'
  const control = (status === 'running' || status === 'stopping') && <>
    {failed && <span role="alert">{t('command.stopFailed')}</span>}
    <Button size="sm" variant="outline" disabled={stopping} onClick={() => void submit()}>
      {t(stopping ? 'command.stopping' : failed ? 'command.retry' : 'command.stop')}
    </Button>
  </>
  const summary = <div>
    {command.commandPreview && <code>$ {command.commandPreview} · </code>}
    {t(labels[status])} · {duration((endedAt ?? Date.now()) - startedAt, t)}
    {exitCode !== undefined && ' · ' + t('command.exit') + ' ' + exitCode}
  </div>
  const styles = {
    margin: '4px 0', padding: 8, borderRadius: 6, background: 'var(--dsw-alias-fill-secondary, rgba(127,127,127,.09))',
    overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.5,
  } as const
  const error = 'var(--dsw-alias-state-error-primary)'
  const truncated = command.truncated || (chunks[0]?.sequence ?? 1) > 1
  return <section style={{ minWidth: 0 }}>
    <strong>{t(endedAt === undefined ? 'command.current' : 'command.output')}</strong> · {command.callId}
    {summary}
    {chunks.length > 0 && <pre ref={preview} style={{ ...styles, maxHeight: 108 }}>
      {chunks.slice(-12).map(chunk => <span key={chunk.sequence} style={{ color: chunk.stream === 'stderr' ? error : undefined }}>{chunk.text}</span>)}
    </pre>}
    {truncated && <div>{t('command.truncated')}</div>}
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{t('command.full')}</Button>
      {control}
    </div>
    {open && <Modal open onClose={() => setOpen(false)} title={t('command.output') + ' · ' + sandboxId}
      closeLabel={t('command.close')} footer={<>
        <Checkbox checked={follow} onChange={setFollow} label={t('command.follow')} />
        {control}
      </>}>
      <div style={{ overflowWrap: 'anywhere' }}>{command.callId}</div>
      {summary}
      {truncated && <div>{t('command.truncated')}</div>}
      <pre style={{ ...styles, height: '40vh' }} ref={log}>
        {chunks.map(chunk => <span key={chunk.sequence} style={{ display: 'block', color: chunk.stream === 'stderr' ? error : undefined }}>
          <span style={{ opacity: 0.75 }}>{new Date(chunk.at).toLocaleTimeString()} {chunk.stream} </span>{chunk.text}
        </span>)}
      </pre>
      {command.stderrTail && <pre style={{ ...styles, maxHeight: '12vh', color: error }}>stderr · {command.stderrTail}</pre>}
    </Modal>}
  </section>
}
