/** Interactive xterm.js tabs for the sandbox details drawer. */
import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PtySnapshotWire } from '../pty-wire.js'
import { decodeFrame, encodeBytes, type PtyRemote, type PtyRemoteLease } from '../pty-wire.js'
import type { E2bSettingsKey } from './locales.ts'
import type { PanelTranslate } from './session-panel.js'
import { terminalStyles } from './terminal-styles.js'
import { binaryInputBytes } from './pty-input.js'

interface Props {
  remote: PtyRemote
  sessionId: string
  sandboxId: string
  selectionId: string
  sandboxState: string
  t: PanelTranslate
}

type Control = PtyRemoteLease
interface ViewScope {
  key: string
  abort: AbortController
  controls: Map<string, Control>
}

const stateLabels: Record<PtySnapshotWire['state'], E2bSettingsKey> = {
  connecting: 'command.starting', running: 'panel.running', disconnected: 'panel.ptyDisconnected',
  exited: 'command.stopped', closed: 'command.stopped', invalid: 'panel.failed',
}

function resultValue<T>(value: { ok?: boolean; value?: T } | undefined): T | undefined {
  return value?.ok ? value.value : undefined
}

function requestSignal(scope: ViewScope, timeout = 10_000): AbortSignal {
  return AbortSignal.any([scope.abort.signal, AbortSignal.timeout(timeout)])
}

function tabLabel(_snapshot: PtySnapshotWire, index: number): string {
  return 'PTY ' + (index + 1)
}

export function PtyTerminal({ remote, sessionId, sandboxId, selectionId, sandboxState, t }: Props) {
  const [tabs, setTabs] = useState<PtySnapshotWire[]>([])
  const [active, setActive] = useState<string>()
  const [leases, setLeases] = useState<Record<string, Control>>({})
  const [notice, setNotice] = useState<E2bSettingsKey>()
  const [streamRevision, setStreamRevision] = useState(0)
  const [reloadRevision, setReloadRevision] = useState(0)
  const mountRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | undefined>(undefined)
  const fitRef = useRef<FitAddon | undefined>(undefined)
  const scopeRef = useRef<ViewScope | undefined>(undefined)
  const watchRef = useRef<{ ptyId: string; controller: AbortController } | undefined>(undefined)
  const current = tabs.find(item => item.ptyId === active) ?? tabs[0]
  const lease = current ? leases[current.ptyId] : undefined
  const enabled = sandboxState === 'running'
  const scopeKey = JSON.stringify([sessionId, sandboxId, selectionId])
  const interaction = useRef({ key: scopeKey, current, lease, enabled })
  interaction.current = { key: scopeKey, current, lease, enabled }

  useEffect(() => {
    if (active && !tabs.some(item => item.ptyId === active)) setActive(tabs[0]?.ptyId)
  }, [active, tabs])

  function forgetControl(ptyId: string, expectedToken?: string) {
    const control = scopeRef.current?.controls.get(ptyId)
    if (expectedToken && control?.token !== expectedToken) return
    scopeRef.current?.controls.delete(ptyId)
    if (interaction.current.current?.ptyId === ptyId) interaction.current.lease = undefined
    setLeases(value => {
      if (expectedToken && value[ptyId]?.token !== expectedToken) return value
      const next = { ...value }
      delete next[ptyId]
      return next
    })
  }

  function updateSnapshot(snapshot: PtySnapshotWire, preserveLease = false) {
    if (interaction.current.current?.ptyId === snapshot.ptyId) interaction.current.current = snapshot
    setTabs(value => value.map(item => item.ptyId === snapshot.ptyId ? snapshot : item))
    if (!preserveLease && (snapshot.controller !== 'user' || snapshot.state !== 'running' || !snapshot.connected)) forgetControl(snapshot.ptyId)
  }

  useEffect(() => {
    const scope: ViewScope = { key: scopeKey, abort: new AbortController(), controls: new Map() }
    scopeRef.current = scope
    setTabs([])
    setActive(undefined)
    setLeases({})
    setNotice(undefined)
    return () => {
      scope.abort.abort()
      for (const control of scope.controls.values()) {
        void remote.returnControl(sessionId, sandboxId, selectionId, control.ptyId, control, AbortSignal.timeout(5_000)).catch(() => undefined)
      }
      scope.controls.clear()
      if (scopeRef.current === scope) scopeRef.current = undefined
    }
  }, [scopeKey, remote, sessionId, sandboxId, selectionId])

  useEffect(() => {
    if (!enabled) return
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey) return
    void remote.list(sessionId, sandboxId, selectionId, requestSignal(scope, 10_000)).then(response => {
      if (scope.abort.signal.aborted) return
      const next = resultValue(response)
      if (!next) return setNotice('panel.network')
      setTabs(value => {
        const merged = new Map(value.map(item => [item.ptyId, item]))
        for (const snapshot of next) merged.set(snapshot.ptyId, snapshot)
        return Array.from(merged.values())
      })
      setActive(value => value ?? next[0]?.ptyId)
    }).catch(() => { if (!scope.abort.signal.aborted) setNotice('panel.network') })
  }, [scopeKey, reloadRevision, enabled, remote, sessionId, sandboxId, selectionId])

  useEffect(() => {
    if (enabled) return
    const scope = scopeRef.current
    if (scope) {
      for (const control of scope.controls.values()) {
        void remote.returnControl(sessionId, sandboxId, selectionId, control.ptyId, control, AbortSignal.timeout(5_000)).catch(() => undefined)
      }
      scope.controls.clear()
    }
    interaction.current.lease = undefined
    setLeases({})
  }, [enabled, remote, sessionId, sandboxId, selectionId])

  useEffect(() => {
    if (enabled) setReloadRevision(value => value + 1)
  }, [enabled])

  async function send(ptyId: string, control: Control, data: Uint8Array) {
    const scope = scopeRef.current
    const view = interaction.current
    if (!scope || scope.key !== scopeKey || view.key !== scopeKey || !view.enabled
      || view.current?.ptyId !== ptyId || view.current.state !== 'running' || !view.current.connected
      || view.lease?.token !== control.token) return
    const response = await remote.input(sessionId, sandboxId, selectionId, ptyId, control, encodeBytes(data), requestSignal(scope)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    if (!response?.ok || response.value !== 'ok') {
      forgetControl(ptyId, control.token)
      setNotice('panel.ptyControlStale')
    }
  }

  async function resize(ptyId: string, control: Control, cols: number, rows: number) {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey) return
    const response = await remote.resize(sessionId, sandboxId, selectionId, ptyId, control, cols, rows, requestSignal(scope)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    const next = resultValue(response)
    if (next) updateSnapshot(next)
    else setNotice('panel.ptyResizeFailed')
  }

  // xterm keeps UTF-8 decoder state across arbitrary provider frame boundaries.
  useEffect(() => {
    if (!current) return
    const terminal = new Terminal({
      allowProposedApi: false,
      convertEol: false,
      cursorBlink: true,
      fontFamily: 'var(--dsw-font-mono, ui-monospace, monospace)',
      fontSize: 13,
      scrollback: 5000,
      theme: { background: '#101318', foreground: '#e7eaf0', cursor: '#e7eaf0' },
      disableStdin: true,
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    const style = document.createElement('style')
    style.dataset.dshPtyTerminal = 'true'
    style.textContent = terminalStyles
    document.head.append(style)
    const mount = mountRef.current
    if (!mount) { terminal.dispose(); style.remove(); return }
    terminal.open(mount)
    fit.fit()
    terminalRef.current = terminal
    fitRef.current = fit
    let inputTail = Promise.resolve()
    const sendBytes = (bytes: Uint8Array) => {
      const view = interaction.current
      const control = view.lease
      if (view.key === scopeKey && control && view.enabled && view.current?.ptyId === current.ptyId
        && view.current.state === 'running' && view.current.connected) {
        inputTail = inputTail.then(() => send(current.ptyId, control, new Uint8Array(bytes)))
      }
    }
    const input = terminal.onData(data => sendBytes(new TextEncoder().encode(data)))
    const binaryInput = terminal.onBinary(data => {
      sendBytes(binaryInputBytes(data))
    })
    const observer = new ResizeObserver(() => {
      fit.fit()
      const view = interaction.current
      const control = view.lease
      if (view.key === scopeKey && control && view.enabled && view.current?.ptyId === current.ptyId
        && view.current.state === 'running' && view.current.connected) {
        void resize(current.ptyId, control, terminal.cols, terminal.rows)
      }
    })
    observer.observe(mount)
    terminal.focus()
    return () => {
      observer.disconnect()
      input.dispose()
      binaryInput.dispose()
      terminal.dispose()
      terminalRef.current = undefined
      fitRef.current = undefined
      style.remove()
    }
  }, [current?.ptyId, scopeKey, remote])

  useEffect(() => {
    if (!current || !enabled) return
    const subscription = new AbortController()
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey) return
    const signal = AbortSignal.any([scope.abort.signal, subscription.signal])
    watchRef.current = { ptyId: current.ptyId, controller: subscription }
    // Every generation replays retained output, including same-ID reconnects.
    terminalRef.current?.reset()
    let lastSnapshot = current
    void (async () => {
      try {
        for await (const frame of remote.watch(sessionId, sandboxId, selectionId, current.ptyId, signal)) {
          if (signal.aborted || scopeRef.current !== scope || interaction.current.key !== scopeKey) return
          const decoded = decodeFrame(frame)
          if (decoded.type === 'data') {
            terminalRef.current?.write(decoded.data)
          } else {
            const snapshot = decoded.snapshot
            if (snapshot.sessionId !== sessionId || snapshot.sandboxId !== sandboxId || snapshot.ptyId !== current.ptyId) break
            lastSnapshot = snapshot
            updateSnapshot(snapshot)
          }
        }
      } catch {
        // A failed carrier and an unexpectedly ended generation share recovery.
      }
      if (signal.aborted) return
      const latest = scopeRef.current
      if (latest !== scope || latest.key !== scopeKey || watchRef.current?.controller !== subscription) return
      watchRef.current = undefined
      if (lastSnapshot.state === 'exited' || lastSnapshot.state === 'invalid' || lastSnapshot.state === 'closed') return
      updateSnapshot({ ...lastSnapshot, connected: false, state: 'disconnected' }, true)
      setNotice('panel.ptyDisconnected')
    })()
    return () => {
      subscription.abort()
      if (watchRef.current?.controller === subscription) watchRef.current = undefined
    }
  }, [current?.ptyId, streamRevision, enabled, scopeKey, remote, sessionId, sandboxId, selectionId])

  useEffect(() => {
    const terminal = terminalRef.current
    if (!terminal) return
    const writable = !!lease && enabled && current?.state === 'running' && current.connected
    terminal.options.disableStdin = !writable
    if (writable && current && lease) {
      fitRef.current?.fit()
      void resize(current.ptyId, lease, terminal.cols, terminal.rows)
    }
  }, [current?.ptyId, current?.state, current?.connected, enabled, lease, remote, scopeKey])

  async function open() {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey) return
    if (!enabled) return setNotice('panel.ptySandboxUnavailable')
    const response = await remote.open(sessionId, sandboxId, selectionId, { cols: 120, rows: 32 }, requestSignal(scope, 15_000)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    const next = resultValue(response)
    if (!next) return setNotice('panel.ptyOpenFailed')
    setTabs(value => [...value.filter(item => item.ptyId !== next.ptyId), next])
    setActive(next.ptyId)
    setNotice(undefined)
  }

  async function reconnect() {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey || !current) return
    if (!enabled) return setNotice('panel.ptySandboxUnavailable')
    const response = await remote.reconnect(sessionId, sandboxId, selectionId, current.ptyId, requestSignal(scope, 15_000)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    const next = resultValue(response)
    if (!next) return setNotice('panel.ptyReconnectFailed')
    forgetControl(current.ptyId)
    setTabs(value => value.map(item => item.ptyId === next.ptyId ? next : item))
    updateSnapshot(next)
    setStreamRevision(value => value + 1)
    setNotice(undefined)
  }

  async function disconnect() {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey || !current) return
    const response = await remote.disconnect(sessionId, sandboxId, selectionId, current.ptyId, requestSignal(scope)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    const next = resultValue(response)
    if (!next) return setNotice('panel.network')
    if (watchRef.current?.ptyId === current.ptyId) watchRef.current.controller.abort()
    updateSnapshot(next)
    forgetControl(current.ptyId)
    setNotice(undefined)
  }

  async function takeControl() {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey || !current || !enabled || !current.connected || current.state !== 'running') return
    const response = await remote.requestControl(sessionId, sandboxId, selectionId, current.ptyId, 'user', requestSignal(scope)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    const next = resultValue(response)
    if (!next) return setNotice('panel.ptyControlDenied')
    scope.controls.set(current.ptyId, next)
    setLeases(value => ({ ...value, [current.ptyId]: next }))
    setNotice(undefined)
  }

  async function release() {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey || !current || !lease) return
    const response = await remote.returnControl(sessionId, sandboxId, selectionId, current.ptyId, lease, requestSignal(scope)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    if (interaction.current.lease?.token !== lease.token) return
    if (!response?.ok) return setNotice('panel.network')
    forgetControl(current.ptyId, lease.token)
    setNotice(response.value === 'ok' ? undefined : 'panel.ptyControlStale')
  }

  async function close() {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey || !current) return
    const closing = current
    const closingLease = lease
    const response = await remote.close(sessionId, sandboxId, selectionId, current.ptyId, requestSignal(scope)).catch(() => undefined)
    if (scope.abort.signal.aborted) return
    if (!response?.ok || response.value !== 'ok') return setNotice('panel.manageFailed')
    forgetControl(closing.ptyId, closingLease?.token)
    setTabs(value => {
      const next = value.filter(item => item.ptyId !== closing.ptyId)
      return next
    })
    setNotice(undefined)
  }

  const canReconnect = current?.state === 'running' || current?.state === 'disconnected'
  const writable = !!lease && enabled && current?.state === 'running' && current.connected
  return <section style={{ display: 'grid', gap: 6, marginTop: 8, fontFamily: 'var(--dsw-font-mono, monospace)' }}>
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      {tabs.map((item, index) => <Button key={item.ptyId} size="sm" variant={item.ptyId === active ? 'primary' : 'outline'} onClick={() => setActive(item.ptyId)}>{tabLabel(item, index)}</Button>)}
      <Button size="sm" variant="outline" disabled={!enabled} aria-label={t('panel.ptyInput')} onClick={() => void open()}>+</Button>
    </div>
    {current ? <>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }} data-pty-state={current.state}>
        <span>{sandboxId} · {current.connected ? '● ' + t('panel.ptyConnected') : t('panel.ptyDisconnected')}</span>
        {current.outputTruncated && <span>{t('panel.ptyOutputTruncated')}</span>}
        <span>{t(sandboxState === 'paused' ? 'panel.paused' : stateLabels[current.state])}</span>
        {current.cwd && <span>{current.cwd}</span>}
        {current.exitCode !== undefined && <span>{t('command.exit')} {current.exitCode}</span>}
        {current.connected
          ? <Button size="sm" variant="outline" disabled={!enabled} onClick={() => void disconnect()}>{t('panel.ptyDisconnect')}</Button>
          : <Button size="sm" variant="outline" disabled={!enabled || !canReconnect} onClick={() => void reconnect()}>{t('panel.ptyReconnect')}</Button>}
        {lease ? <Button size="sm" variant="outline" disabled={!enabled} onClick={() => void release()}>{t('panel.ptyRelease')}</Button>
          : <Button size="sm" variant="outline" disabled={!enabled || !current.connected || current.state !== 'running'} onClick={() => void takeControl()}>{t('panel.ptyTakeControl')}</Button>}
        <Button size="sm" variant="outline" disabled={!enabled} onClick={() => void close()}>{t('panel.ptyClose')}</Button>
      </div>
      <div ref={mountRef} className="dsh-pty-terminal" data-pty-terminal-mount aria-label={t('panel.ptyInput')}
        style={{ minHeight: 190, height: 260, padding: 8, overflow: 'hidden', background: '#101318' }} />
      <span style={{ fontSize: 12 }}>{writable ? t('panel.ptyUserControl') : enabled && current.controller === 'agent' ? t('panel.ptyAgentControl') : t('panel.ptyReadOnly')} · {current.cols}×{current.rows}</span>
    </> : <span style={{ fontSize: 12 }}>{t('panel.ptyEmpty')}</span>}
    {!enabled && <span role="status">{t('panel.ptySandboxUnavailable')}</span>}
    {notice && <span role="status">{t(notice)}</span>}
  </section>
}
