/** Compact interactive PTY tabs for the sandbox details drawer. */
import { useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PtyControlLease, PtySnapshot } from '../pty-runtime.js'
import { decodeFrame, encodeBytes, type PtyRemote } from '../pty-wire.js'
import type { E2bSettingsKey } from './locales.ts'
import type { PanelTranslate } from './session-panel.js'

interface Props {
  remote: PtyRemote
  sessionId: string
  sandboxId: string
  selectionId: string
  t: PanelTranslate
}

function resultValue<T>(value: { ok?: boolean; value?: T } | undefined): T | undefined {
  return value?.ok ? value.value : undefined
}

function tabLabel(snapshot: PtySnapshot, index: number): string {
  return 'PTY ' + (index + 1) + ' · ' + (snapshot.pid || '—')
}

export function PtyTerminal({ remote, sessionId, sandboxId, selectionId, t }: Props) {
  const [tabs, setTabs] = useState<PtySnapshot[]>([])
  const [active, setActive] = useState<string>()
  const [output, setOutput] = useState('')
  const [lease, setLease] = useState<PtyControlLease>()
  const [notice, setNotice] = useState<E2bSettingsKey>()
  const watchOwner = useRef<AbortController | undefined>(undefined)
  const current = tabs.find(item => item.ptyId === active)

  async function refresh() {
    const response = await remote.list(sessionId, sandboxId, selectionId, AbortSignal.timeout(10_000)).catch(() => undefined)
    const next = resultValue(response) ?? []
    setTabs(next)
    setActive(value => value && next.some(item => item.ptyId === value) ? value : next[0]?.ptyId)
  }

  useEffect(() => {
    void refresh()
    return () => watchOwner.current?.abort()
  }, [sessionId, sandboxId, selectionId])

  useEffect(() => {
    watchOwner.current?.abort()
    setOutput('')
    setLease(undefined)
    if (!current) return
    const owner = new AbortController()
    watchOwner.current = owner
    void (async () => {
      try {
        for await (const frame of remote.watch(sessionId, sandboxId, selectionId, current.ptyId, owner.signal)) {
          if (owner.signal.aborted) return
          const decoded = decodeFrame(frame)
          if (decoded.type === 'data') setOutput(value => value + new TextDecoder().decode(decoded.data))
          else setTabs(value => value.map(item => item.ptyId === decoded.snapshot.ptyId ? decoded.snapshot : item))
        }
      } catch {
        if (!owner.signal.aborted) setNotice('panel.ptyDisconnected')
      }
    })()
    return () => owner.abort()
  }, [current?.ptyId, remote, sandboxId, selectionId, sessionId])

  async function open() {
    const response = await remote.open(sessionId, sandboxId, selectionId, { cols: 120, rows: 32, cwd: '/workspace' }, AbortSignal.timeout(15_000)).catch(() => undefined)
    const next = resultValue(response)
    if (!next) return setNotice('panel.ptyOpenFailed')
    setTabs(value => [...value.filter(item => item.ptyId !== next.ptyId), next])
    setActive(next.ptyId)
    setNotice(undefined)
  }

  async function takeControl() {
    if (!current) return
    const response = await remote.requestControl(sessionId, sandboxId, selectionId, current.ptyId, 'user', AbortSignal.timeout(10_000)).catch(() => undefined)
    const next = resultValue(response)
    if (next) setLease(next)
    else setNotice('panel.ptyControlDenied')
  }

  async function release() {
    if (!current || !lease) return
    await remote.releaseControl(sessionId, sandboxId, selectionId, current.ptyId, lease, AbortSignal.timeout(10_000)).catch(() => undefined)
    setLease(undefined)
  }

  async function send(data: Uint8Array) {
    if (!current || !lease) return
    const response = await remote.input(sessionId, sandboxId, selectionId, current.ptyId, lease, encodeBytes(data), AbortSignal.timeout(10_000)).catch(() => undefined)
    if (!response?.ok || response.value !== 'ok') {
      setLease(undefined)
      setNotice('panel.ptyControlStale')
    }
  }

  async function close() {
    if (!current) return
    await remote.close(sessionId, sandboxId, selectionId, current.ptyId, AbortSignal.timeout(10_000)).catch(() => undefined)
    setTabs(value => value.filter(item => item.ptyId !== current.ptyId))
    setActive(undefined)
    setLease(undefined)
  }

  function keyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.ctrlKey && event.key.toLowerCase() === 'c') {
      event.preventDefault()
      void send(new Uint8Array([3]))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      void send(new TextEncoder().encode('\r'))
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      void send(new TextEncoder().encode(event.key))
    }
  }

  function paste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    event.preventDefault()
    void send(new TextEncoder().encode(event.clipboardData.getData('text')))
  }

  return <section style={{ display: 'grid', gap: 6, marginTop: 8, fontFamily: 'var(--dsw-font-mono, monospace)' }}>
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      {tabs.map((item, index) => <Button key={item.ptyId} size="sm" variant={item.ptyId === active ? 'primary' : 'outline'} onClick={() => setActive(item.ptyId)}>{tabLabel(item, index)} ×</Button>)}
      <Button size="sm" variant="outline" onClick={() => void open()}>+</Button>
    </div>
    {current ? <>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}>
        <span>{current.connected ? '● ' + t('panel.ptyConnected') : t('panel.ptyDisconnected')}</span>
        <span>PID {current.pid}</span><span>{current.cwd ?? '/workspace'}</span>
        {lease ? <Button size="sm" variant="outline" onClick={() => void release()}>{t('panel.ptyRelease')}</Button>
          : <Button size="sm" variant="outline" onClick={() => void takeControl()}>{t('panel.ptyTakeControl')}</Button>}
        <Button size="sm" variant="outline" onClick={() => void close()}>{t('panel.ptyClose')}</Button>
      </div>
      <pre style={{ margin: 0, minHeight: 120, maxHeight: 260, overflow: 'auto', padding: 8, whiteSpace: 'pre-wrap', background: 'var(--dsw-alias-fill-tertiary)' }}>{output}</pre>
      <textarea aria-label={t('panel.ptyInput')} disabled={!lease || current.state !== 'running'} onKeyDown={keyDown} onPaste={paste}
        placeholder={lease ? t('panel.ptyInputHint') : t('panel.ptyReadOnly')} rows={2} style={{ fontFamily: 'inherit', resize: 'vertical' }} />
      <span style={{ fontSize: 12 }}>{t(lease ? 'panel.ptyUserControl' : 'panel.ptyAgentControl')} · {current.cols}×{current.rows} · seq {current.sequence}</span>
    </> : <span style={{ fontSize: 12 }}>{t('panel.ptyEmpty')}</span>}
    {notice && <span role="status">{t(notice)}</span>}
  </section>
}
