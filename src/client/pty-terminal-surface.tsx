/** xterm view that maps terminal input and cell dimensions to one PTY source. */
import { useEffect, useRef } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import xtermStyles from '@xterm/xterm/css/xterm.css?inline'
import type { PtySource, PtyTerminalSnapshot } from './pty-source.js'

export function PtyTerminalSurface({ snapshot, source, disabled, send, onError, label }: {
  readonly snapshot: PtyTerminalSnapshot
  readonly source: PtySource
  readonly disabled: boolean
  readonly send: (bytes: Uint8Array) => Promise<void>
  readonly onError: () => void
  readonly label: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal | undefined>(undefined)
  const fit = useRef<FitAddon | undefined>(undefined)
  const latest = useRef(snapshot)
  const lastRemoteSize = useRef('')
  const pendingRemoteSize = useRef<{ size: string, generation: number } | undefined>(undefined)
  const resizeGeneration = useRef(0)
  const resizeRemoteRef = useRef<(cols: number, rows: number) => void>(() => {})
  const sendRef = useRef(send)
  const errorRef = useRef(onError)
  const disabledRef = useRef(disabled)
  latest.current = snapshot
  sendRef.current = send
  errorRef.current = onError
  disabledRef.current = disabled
  resizeRemoteRef.current = (cols, rows) => {
    const current = latest.current
    const size = cols + 'x' + rows
    if (disabled || !current.lease || current.connection !== 'connected' || current.state !== 'connected') {
      resizeGeneration.current += 1
      pendingRemoteSize.current = undefined
      lastRemoteSize.current = ''
      return
    }
    if (lastRemoteSize.current === size || pendingRemoteSize.current?.size === size) return
    const generation = ++resizeGeneration.current
    pendingRemoteSize.current = { size, generation }
    void source.resize(cols, rows, AbortSignal.timeout(15_000)).then(result => {
      if (pendingRemoteSize.current?.generation !== generation) return
      pendingRemoteSize.current = undefined
      if (result === 'ok') lastRemoteSize.current = size
      else errorRef.current()
    }).catch(() => {
      if (pendingRemoteSize.current?.generation !== generation) return
      pendingRemoteSize.current = undefined
      errorRef.current()
    })
  }

  useEffect(() => {
    const element = host.current
    if (!element) return
    ensureStyles()
    const instance = new Terminal({
      cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 13,
      scrollback: 3000,
      disableStdin: true,
      theme: { background: '#111827', foreground: '#f9fafb' },
    })
    const fitAddon = new FitAddon()
    instance.loadAddon(fitAddon)
    instance.open(element)
    terminal.current = instance
    fit.current = fitAddon
    const data = instance.onData(value => {
      const current = latest.current
      if (!disabledRef.current && current.connection === 'connected' && current.state === 'connected' && current.lease) {
        void sendRef.current(new TextEncoder().encode(value)).catch(() => errorRef.current())
      }
    })
    const resize = instance.onResize(({ cols, rows }) => {
      resizeRemoteRef.current(cols, rows)
    })
    const resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => {
      try { fitAddon.fit() } catch { errorRef.current() }
    })
    resizeObserver?.observe(element)
    const windowResize = () => {
      try { fitAddon.fit() } catch { errorRef.current() }
    }
    if (!resizeObserver) window.addEventListener('resize', windowResize)
    try { fitAddon.fit() } catch { errorRef.current() }
    const offOutput = source.onOutput(bytes => instance.write(bytes))
    return () => {
      resizeObserver?.disconnect()
      if (!resizeObserver) window.removeEventListener('resize', windowResize)
      offOutput()
      data.dispose()
      resize.dispose()
      fitAddon.dispose()
      instance.dispose()
      terminal.current = undefined
      fit.current = undefined
      pendingRemoteSize.current = undefined
      lastRemoteSize.current = ''
    }
  }, [source])

  useEffect(() => {
    if (snapshot.connection !== 'connected' || snapshot.state !== 'connected') {
      resizeGeneration.current += 1
      pendingRemoteSize.current = undefined
      lastRemoteSize.current = ''
      return
    }
    try { fit.current?.fit() } catch { errorRef.current() }
    if (terminal.current) resizeRemoteRef.current(terminal.current.cols, terminal.current.rows)
  }, [disabled, snapshot.connection, snapshot.lease?.token, snapshot.state])

  useEffect(() => {
    const instance = terminal.current
    if (!instance) return
    instance.options.disableStdin = !snapshot.lease
      || disabled || snapshot.connection !== 'connected' || snapshot.state !== 'connected'
    if (!instance.options.disableStdin) instance.focus()
    else {
      resizeGeneration.current += 1
      pendingRemoteSize.current = undefined
      lastRemoteSize.current = ''
    }
  }, [disabled, snapshot.connection, snapshot.lease?.token, snapshot.state])

  return <div ref={host} aria-label={label} role="region" style={{ minHeight: 200, height: 260, maxHeight: 360, overflow: 'hidden' }} />
}

function ensureStyles(): void {
  if (document.getElementById('dsh-e2b-sandbox-pty-style')) return
  const style = document.createElement('style')
  style.id = 'dsh-e2b-sandbox-pty-style'
  style.textContent = xtermStyles
  document.head.append(style)
}
