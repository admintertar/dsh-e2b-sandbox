/** PTY tabs and input lease controls for the sandbox details panel. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { PtyDescriptor, PtyRemote } from '../pty-wire.js'
import type { PanelTranslate } from './panel-projection.js'
import { ptySource, type PtySource } from './pty-source.js'
import { PtyTerminalSurface } from './pty-terminal-surface.js'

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
  const previousSandboxState = useRef(sandboxState)
  useEffect(() => {
    setTabs([])
    setActiveId(undefined)
    setMessage(undefined)
    if (!selectionId) return
    const controller = new AbortController()
    void remote.list(sessionId, controller.signal).then(result => {
      if (controller.signal.aborted) return
      if (!result.ok) { setMessage(t('pty.listFailed')); return }
      const next = result.value.filter(item => item.sessionId === sessionId
        && item.sandboxId === sandboxId && item.selectionId === selectionId)
      setTabs(next)
      if (next[0]) setActiveId(next[0].ptyId)
    }).catch(() => {
      if (!controller.signal.aborted) setMessage(t('pty.listFailed'))
    })
    return () => controller.abort()
  }, [remote, sessionId, sandboxId, selectionId])
  const active = tabs.find(item => item.ptyId === activeId)
  const activeMatches = active?.sessionId === sessionId && active.sandboxId === sandboxId && active.selectionId === selectionId
  const source = active && activeMatches ? getSource(sources, remote, sessionId, active) : undefined
  const snapshot = useSyncExternalStore(source?.subscribe ?? noopSubscribe, source?.getSnapshot ?? undefinedSnapshot, undefinedSnapshot)
  useEffect(() => {
    const previous = previousSandboxState.current
    if (sandboxState === 'running' && (previous === 'paused' || previous === 'unknown')) source?.reconnect()
    previousSandboxState.current = sandboxState
  }, [sandboxState, source])
  async function create() {
    if (!selectionId || sandboxState !== 'running') return
    try {
      const result = await remote.create(sessionId, sandboxId, selectionId, '/home/user', 80, 24, AbortSignal.timeout(30_000))
      if (!result.ok) { setMessage(t('pty.createFailed')); return }
      setTabs(current => [...current, result.value])
      setActiveId(result.value.ptyId)
      setMessage(undefined)
    } catch { setMessage(t('pty.createFailed')) }
  }
  async function acquire() {
    if (!source) return
    try {
      const lease = await source.acquire('user', AbortSignal.timeout(15_000), true)
      setMessage(lease ? t('pty.takenOver') : snapshot?.leaseOwner ? t('pty.leaseHeld') : t('pty.inputRejected'))
    } catch { setMessage(t('pty.inputRejected')) }
  }
  async function release() {
    if (!source) return
    try {
      const result = await source.release(AbortSignal.timeout(15_000))
      setMessage(result === 'ok' ? t('pty.returned') : t('pty.inputRejected'))
    } catch { setMessage(t('pty.inputRejected')) }
  }
  async function send(bytes: Uint8Array) {
    if (!source) return
    try {
      const result = await source.send(bytes, AbortSignal.timeout(15_000))
      if (result && result !== 'ok') setMessage(result === 'lease-missing' || result === 'stale' ? t('pty.readOnly') : t('pty.inputRejected'))
      else if (!result) setMessage(t('pty.inputRejected'))
    } catch { setMessage(t('pty.inputRejected')) }
  }
  async function detachObservation() {
    if (!source) return
    let leaseReleased = true
    if (snapshot?.lease) {
      try { leaseReleased = (await source.release(AbortSignal.timeout(15_000))) === 'ok' }
      catch { leaseReleased = false }
    }
    source.disconnect()
    setMessage(leaseReleased ? undefined : t('pty.inputRejected'))
  }
  async function terminate() {
    if (!active) return
    try {
      const result = await remote.kill(sessionId, active.ptyId, AbortSignal.timeout(15_000))
      setMessage(result.ok && result.value === 'ok' ? t('pty.terminated') : t('pty.terminateFailed'))
    } catch { setMessage(t('pty.terminateFailed')) }
  }
  async function closeObservation() {
    if (!activeId) return
    let leaseReleased = true
    if (source && snapshot?.lease) {
      try { leaseReleased = (await source.release(AbortSignal.timeout(15_000))) === 'ok' }
      catch { leaseReleased = false }
    }
    source?.disconnect()
    sources.delete(activeId)
    const remaining = tabs.filter(item => item.ptyId !== activeId)
    setTabs(remaining)
    setActiveId(remaining[0]?.ptyId)
    setMessage(leaseReleased ? t('pty.closed') : t('pty.inputRejected'))
  }
  const disabled = sandboxState !== 'running' || snapshot?.connection !== 'connected'
    || snapshot?.state === 'paused' || snapshot?.state === 'expired' || snapshot?.state === 'invalid' || snapshot?.state === 'exited'
  const terminalEnded = snapshot?.state === 'exited' || snapshot?.state === 'expired' || snapshot?.state === 'invalid'
  return <section aria-label={t('pty.title')} style={{ display: 'grid', gap: 6 }}>
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      <strong>{t('pty.title')}</strong>
      {tabs.map(tab => <button type="button" key={tab.ptyId} disabled={tab.sessionId !== sessionId || tab.sandboxId !== sandboxId || tab.selectionId !== selectionId}
        aria-pressed={tab.ptyId === activeId} onClick={() => setActiveId(tab.ptyId)}>
        {t('pty.tab')} {tab.pid}
      </button>)}
      <button type="button" onClick={() => void create()} disabled={!selectionId || sandboxState !== 'running'}>{t('pty.new')}</button>
    </div>
    {!active && <span role={sandboxState === 'running' ? undefined : 'status'}>{emptyStatus(sandboxState, t)}</span>}
    {active && !activeMatches && <span role="status">{t('pty.invalid')}</span>}
    {active && snapshot && source && <>
      <div><code>{t('pty.tab')} {snapshot.descriptor.pid} · {snapshot.descriptor.cwd}</code> · {statusText(snapshot, sandboxState, t)}
        {(snapshot.descriptor.exitCode ?? active.exitCode) !== undefined && <> · {t('pty.exitCode')}: {snapshot.descriptor.exitCode ?? active.exitCode}</>}</div>
      <PtyTerminalSurface snapshot={snapshot} source={source} disabled={disabled} send={send}
        onError={() => setMessage(t('pty.inputRejected'))} label={t('pty.output')} />
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {!snapshot.lease && <button type="button" disabled={disabled} onClick={() => void acquire()}>{t('pty.takeover')}</button>}
        {snapshot.lease && <button type="button" onClick={() => void release()}>{t('pty.return')}</button>}
        {snapshot.leaseOwner && !snapshot.lease && <span>{snapshot.leaseOwner === 'agent' ? t('pty.agentInput') : t('pty.otherInput')}</span>}
        {snapshot.connection === 'connected' && <button type="button" onClick={() => void detachObservation()}>{t('pty.detach')}</button>}
        {snapshot.connection === 'disconnected' && <button type="button" disabled={sandboxState !== 'running' || terminalEnded}
          onClick={() => source.reconnect()}>{t('pty.reconnect')}</button>}
        {!terminalEnded && <button type="button" disabled={sandboxState !== 'running' || snapshot.state === 'paused'}
          onClick={() => void terminate()}>{t('pty.kill')}</button>}
        <button type="button" onClick={() => void closeObservation()}>{t('pty.close')}</button>
      </div>
    </>}
    {message && <span role="status">{message}</span>}
  </section>
}

function emptyStatus(state: string, t: PanelTranslate): string {
  if (state === 'paused') return t('pty.paused')
  if (state === 'done' || state === 'expired' || state === 'deleted') return t('pty.expired')
  if (state === 'unknown') return t('pty.invalid')
  return t('pty.empty')
}

function statusText(snapshot: NonNullable<ReturnType<PtySource['getSnapshot']>>, sandboxState: string, t: PanelTranslate): string {
  if (sandboxState === 'paused' || snapshot.state === 'paused') return t('pty.paused')
  if (sandboxState === 'done' || sandboxState === 'expired' || sandboxState === 'deleted' || snapshot.state === 'expired') return t('pty.expired')
  if (snapshot.reason === 'detached') return t('pty.detached')
  if (snapshot.reason === 'output-history-truncated') return t('pty.outputGap')
  if (snapshot.reason === 'credential-revoked') return t('pty.credentialRevoked')
  if (snapshot.reason === 'identity-unverified') return t('pty.identityUnverified')
  if (snapshot.reason === 'connection-lost') return t('pty.connectionLost')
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
