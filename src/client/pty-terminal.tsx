/** Small dependency-free PTY view used inside the sandbox details drawer. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { PtyDescriptor, PtyRemote } from '../pty-wire.js'
import type { PanelTranslate } from './panel-projection.js'
import { ptySource, type PtySource } from './pty-source.js'

export interface PtyTerminalProps {
  readonly sessionId: string
  readonly sandboxId: string
  readonly selectionId: string
  readonly sandboxState: string
  readonly remote: PtyRemote
  readonly t: PanelTranslate
}

const noopSubscribe = () => () => {}
const undefinedSnapshot = () => undefined

export function PtyTerminal({ sessionId, sandboxId, selectionId, sandboxState, remote, t }: PtyTerminalProps) {
  const [tabs, setTabs] = useState<readonly PtyDescriptor[]>([])
  const [activeId, setActiveId] = useState<string>()
  const [message, setMessage] = useState<string>()
  const sources = useMemo(() => new Map<string, PtySource>(), [])
  const [input, setInput] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void remote.list(sessionId, controller.signal).then(result => {
      if (controller.signal.aborted || !result.ok) return
      const next = result.value.filter(item => item.sandboxId === sandboxId && item.selectionId === selectionId)
      setTabs(next)
      if (next[0]) setActiveId(next[0].ptyId)
    })
    return () => controller.abort()
  }, [remote, sessionId, sandboxId, selectionId])
  const active = tabs.find(item => item.ptyId === activeId)
  const source = active ? getSource(sources, remote, sessionId, active) : undefined
  const snapshot = useSyncExternalStore(source?.subscribe ?? noopSubscribe, source?.getSnapshot ?? undefinedSnapshot, undefinedSnapshot)
  useEffect(() => {
    if (!source || !active) return
    const off = source.subscribe(() => {
      const next = source.getSnapshot()?.descriptor
      if (next) setTabs(current => current.map(item => item.ptyId === next.ptyId ? next : item))
    })
    return off
  }, [source, active])
  async function create() {
    const result = await remote.create(sessionId, sandboxId, selectionId, undefined, 80, 24, AbortSignal.timeout(30_000))
    if (!result.ok) { setMessage(t('pty.createFailed')); return }
    setTabs(current => [...current, result.value])
    setActiveId(result.value.ptyId)
    setMessage(undefined)
  }
  async function acquire() {
    if (!source) return
    const lease = await source.acquire('user', AbortSignal.timeout(15_000), true)
    setMessage(lease ? t('pty.takenOver') : t('pty.leaseHeld'))
  }
  async function release() {
    if (!source) return
    await source.release(AbortSignal.timeout(15_000))
    setMessage(t('pty.returned'))
  }
  async function send(bytes: Uint8Array) {
    if (!source) return
    const result = await source.send(bytes, AbortSignal.timeout(15_000))
    if (result !== 'ok') setMessage(result === 'lease-missing' ? t('pty.readOnly') : t('pty.inputRejected'))
  }
  async function resize(cols: number, rows: number) {
    if (!source) return
    const result = await source.resize(cols, rows, AbortSignal.timeout(15_000))
    if (result && result !== 'ok') setMessage(t('pty.inputRejected'))
  }
  async function kill() {
    if (!active) return
    const result = await remote.kill(sessionId, active.ptyId, AbortSignal.timeout(15_000))
    if (result.ok && result.value === 'ok') setMessage(t('pty.closed'))
    else setMessage(t('pty.inputRejected'))
  }
  const disabled = sandboxState !== 'running' || snapshot?.state === 'paused' || snapshot?.state === 'expired' || snapshot?.state === 'invalid'
  return <section aria-label={t('pty.title')} style={{ display: 'grid', gap: 6 }}>
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      <strong>{t('pty.title')}</strong>
      {tabs.map(tab => <button type="button" key={tab.ptyId} aria-pressed={tab.ptyId === activeId} onClick={() => setActiveId(tab.ptyId)}>
        {t('pty.tab')} {tab.pid}
      </button>)}
      <button type="button" onClick={() => void create()} disabled={sandboxState !== 'running'}>{t('pty.new')}</button>
    </div>
    {!active && <span>{t('pty.empty')}</span>}
    {active && snapshot && source && <TerminalBody snapshot={snapshot} input={input} disabled={disabled} t={t}
      setInput={setInput} send={send} resize={resize} reconnect={source.reconnect} acquire={acquire} release={release} kill={kill} />}
    {message && <span role="status">{message}</span>}
  </section>
}

function TerminalBody({ snapshot, input, disabled, t, setInput, send, resize, reconnect, acquire, release, kill }: {
  snapshot: NonNullable<ReturnType<PtySource['getSnapshot']>>
  input: string
  disabled: boolean
  t: PanelTranslate
  setInput(value: string): void
  send(bytes: Uint8Array): Promise<void>
  resize(cols: number, rows: number): Promise<void>
  reconnect(): void
  acquire(): Promise<void>
  release(): Promise<void>
  kill(): Promise<void>
}) {
  const outputRef = useRef<HTMLPreElement>(null)
  const terminalRef = useRef<HTMLDivElement>(null)
  useEffect(() => { outputRef.current?.scrollTo({ top: outputRef.current.scrollHeight }) }, [snapshot.output])
  useEffect(() => {
    const element = terminalRef.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect
      if (!box) return
      void resize(Math.max(20, Math.floor(box.width / 8)), Math.max(4, Math.floor(box.height / 16)))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [resize])
  return <div ref={terminalRef} style={{ display: 'grid', gap: 4 }}>
    <div><code>{t('pty.tab')} {snapshot.descriptor.pid} · {snapshot.descriptor.cwd}</code> · {statusText(snapshot, t)}</div>
    <pre ref={outputRef} aria-label={t('pty.output')} style={{ minHeight: 100, maxHeight: 260, overflow: 'auto', whiteSpace: 'pre-wrap', margin: 0 }}>{snapshot.output}</pre>
    <textarea aria-label={t('pty.input')} value={input} disabled={disabled || !snapshot.lease} placeholder={t('pty.inputPlaceholder')}
      onChange={event => setInput(event.target.value)}
      onKeyDown={event => {
        if (event.ctrlKey && event.key.toLowerCase() === 'c') { event.preventDefault(); void send(Uint8Array.of(3)); return }
        if (event.key === 'Enter') { event.preventDefault(); const value = input + '\n'; setInput(''); void send(new TextEncoder().encode(value)) }
      }}
      onPaste={event => { event.preventDefault(); const value = event.clipboardData.getData('text'); setInput(''); void send(new TextEncoder().encode(value)) }} />
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {!snapshot.lease && <button type="button" disabled={disabled} onClick={() => void acquire()}>{t('pty.takeover')}</button>}
      {snapshot.lease && <button type="button" onClick={() => void release()}>{t('pty.return')}</button>}
      <button type="button" onClick={() => void kill()}>{t('pty.close')}</button>
      {snapshot.connection === 'disconnected' && <><button type="button" onClick={reconnect}>{t('pty.reconnect')}</button><span role="status">{t('pty.reconnecting')}</span></>}
    </div>
  </div>
}

function statusText(snapshot: NonNullable<ReturnType<PtySource['getSnapshot']>>, t: PanelTranslate): string {
  if (snapshot.state === 'paused') return t('pty.paused')
  if (snapshot.state === 'expired') return t('pty.expired')
  if (snapshot.state === 'invalid') return t('pty.invalid')
  if (snapshot.state === 'exited') return t('pty.exited')
  if (snapshot.connection === 'connecting') return t('pty.connecting')
  if (snapshot.connection === 'disconnected') return t('pty.disconnected')
  return snapshot.lease ? t('pty.userInput') : t('pty.readOnly')
}

function getSource(cache: Map<string, PtySource>, remote: PtyRemote, sessionId: string, descriptor: PtyDescriptor): PtySource {
  let source = cache.get(descriptor.ptyId)
  if (!source) { source = ptySource(remote, sessionId, descriptor); cache.set(descriptor.ptyId, source) }
  return source
}
