import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PtyTerminalSnapshot, PtySource } from '../src/client/pty-source.js'
import { PtyTerminalSurface } from '../src/client/pty-terminal-surface.tsx'

const harness = vi.hoisted(() => {
  type Effect = { dependencies?: readonly unknown[], cleanup?: () => void, run?: () => unknown }
  type Frame = { refs: { current: unknown }[], effects: Map<number, Effect>, cursor: number }
  let active: Frame
  const terminals: MockTerminal[] = []
  const fits: MockFitAddon[] = []
  const observers: MockResizeObserver[] = []

  class MockTerminal {
    readonly options: { disableStdin: boolean }
    readonly writes: (string | Uint8Array)[] = []
    readonly disposeCalls = { terminal: 0, data: 0, resize: 0 }
    dataListener?: (value: string) => void
    resizeListener?: (value: { cols: number, rows: number }) => void
    cols = 80
    rows = 24
    focusCalls = 0
    constructor(options: { disableStdin: boolean }) { this.options = options; terminals.push(this) }
    loadAddon(addon: MockFitAddon) { addon.terminal = this }
    open(_element: Element) {}
    onData(listener: (value: string) => void) {
      this.dataListener = listener
      return { dispose: () => { this.disposeCalls.data += 1 } }
    }
    onResize(listener: (value: { cols: number, rows: number }) => void) {
      this.resizeListener = listener
      return { dispose: () => { this.disposeCalls.resize += 1 } }
    }
    write(value: string | Uint8Array) { this.writes.push(value instanceof Uint8Array ? new Uint8Array(value) : value) }
    focus() { this.focusCalls += 1 }
    dispose() { this.disposeCalls.terminal += 1 }
    type(value: string) { this.dataListener?.(value) }
    resize(cols: number, rows: number) { this.cols = cols; this.rows = rows; this.resizeListener?.({ cols, rows }) }
  }

  class MockFitAddon {
    terminal?: MockTerminal
    fitCalls = 0
    disposeCalls = 0
    failFit = false
    constructor() { fits.push(this) }
    fit() {
      this.fitCalls += 1
      if (this.failFit) throw new Error('fit failed')
    }
    dispose() { this.disposeCalls += 1 }
  }

  class MockResizeObserver {
    callback: ResizeObserverCallback
    disconnected = false
    constructor(callback: ResizeObserverCallback) { this.callback = callback; observers.push(this) }
    observe(_target: Element) {}
    disconnect() { this.disconnected = true }
    trigger() { this.callback([], this as unknown as ResizeObserver) }
  }

  const componentHooks = {
    begin(frame: Frame) { active = frame; frame.cursor = 0 },
    useRef<T>(initial: T) {
      const index = active.cursor++
      if (!active.refs[index]) active.refs[index] = { current: initial }
      return active.refs[index] as { current: T }
    },
    useEffect(run: () => unknown, dependencies?: readonly unknown[]) {
      const index = active.cursor++
      const previous = active.effects.get(index)
      if (!previous || !dependencies || dependencies.some((value, i) => !Object.is(value, previous.dependencies?.[i]))) {
        active.effects.set(index, { dependencies, cleanup: previous?.cleanup, run })
      }
    },
  }
  function reset() { terminals.length = 0; fits.length = 0; observers.length = 0 }
  return { componentHooks, MockTerminal, MockFitAddon, MockResizeObserver, terminals, fits, observers, reset }
})

vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useRef: harness.componentHooks.useRef,
  useEffect: harness.componentHooks.useEffect,
}))
vi.mock('@xterm/xterm', () => ({ Terminal: harness.MockTerminal }))
vi.mock('@xterm/addon-fit', () => ({ FitAddon: harness.MockFitAddon }))

function renderSurface(snapshot: PtyTerminalSnapshot, source: PtySource, send: (bytes: Uint8Array) => Promise<void>, onError = vi.fn()) {
  const frame = { refs: [], effects: new Map<number, { dependencies?: readonly unknown[], cleanup?: () => void, run?: () => unknown }>(), cursor: 0 }
  const props = { snapshot, source, disabled: false, send, onError, label: 'Terminal output' }
  function render(next = props) {
    harness.componentHooks.begin(frame)
    PtyTerminalSurface(next)
    frame.refs[0].current ??= {}
    for (const effect of frame.effects.values()) {
      if (!effect.run) continue
      effect.cleanup?.()
      const cleanup = effect.run()
      effect.cleanup = typeof cleanup === 'function' ? cleanup as () => void : undefined
      effect.run = undefined
    }
  }
  render()
  return { render, frame, dispose: () => frame.effects.forEach(effect => effect.cleanup?.()) }
}

function terminalSnapshot(lease?: PtyTerminalSnapshot['lease']): PtyTerminalSnapshot {
  return {
    descriptor: { sessionId: 'session', ptyId: 'pty', sandboxId: 'sandbox', selectionId: 'selection', pid: 42, cwd: '/workspace',
      state: 'connected', sequence: 0, leaseGeneration: lease?.generation ?? 0, ...(lease ? { leaseOwner: lease.owner } : {}), createdAt: 1 },
    state: 'connected', connection: 'connected', leaseGeneration: lease?.generation ?? 0, ...(lease ? { lease } : {}),
  }
}

function outputSource(resize = vi.fn(async () => 'ok' as const), onOutput: (listener: (bytes: Uint8Array) => void) => () => void = listener => {
  outputSource.listener = listener
  return () => { outputSource.unsubscribeCalls += 1 }
}) {
  const source = {
    subscribe: () => () => {}, getSnapshot: () => terminalSnapshot(), acquire: vi.fn(), release: vi.fn(), send: vi.fn(),
    resize, onOutput: vi.fn(onOutput), reconnect: vi.fn(),
  } as unknown as PtySource
  return source
}
outputSource.listener = undefined as ((bytes: Uint8Array) => void) | undefined
outputSource.unsubscribeCalls = 0

let previousDocument: PropertyDescriptor | undefined
let previousResizeObserver: PropertyDescriptor | undefined
beforeEach(() => {
  harness.reset()
  outputSource.listener = undefined
  outputSource.unsubscribeCalls = 0
  previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  previousResizeObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    getElementById: () => ({}), head: { append() {} }, createElement: () => ({ id: '', textContent: '' }),
  } })
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: harness.MockResizeObserver })
})
afterEach(() => {
  if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument)
  else Reflect.deleteProperty(globalThis, 'document')
  if (previousResizeObserver) Object.defineProperty(globalThis, 'ResizeObserver', previousResizeObserver)
  else Reflect.deleteProperty(globalThis, 'ResizeObserver')
})

it('writes raw output bytes into xterm and detaches output and resize subscriptions', () => {
  const source = outputSource()
  const view = renderSurface(terminalSnapshot(), source, vi.fn(async () => {}))
  const terminal = harness.terminals[0]
  const observer = harness.observers[0]
  expect(source.onOutput).toHaveBeenCalledTimes(1)
  expect(outputSource.listener).toBeDefined()
  const bytes = Uint8Array.from([0xe4, 0xbd, 0xa0, 0x1b, 0x5b, 0x33, 0x31, 0x6d, 0xff])
  outputSource.listener!(bytes)
  expect(terminal.writes).toHaveLength(1)
  expect(Array.from(terminal.writes[0] as Uint8Array)).toEqual(Array.from(bytes))
  view.dispose()
  expect(outputSource.unsubscribeCalls).toBe(1)
  expect(observer.disconnected).toBe(true)
  expect(terminal.disposeCalls).toEqual({ terminal: 1, data: 1, resize: 1 })
  expect(harness.fits[0].disposeCalls).toBe(1)
})

it('keeps read-only observers from resizing, then enables input, focuses, and sends UTF-8', () => {
  const resize = vi.fn(async () => 'ok' as const)
  const source = outputSource(resize)
  const send = vi.fn(async () => {})
  const view = renderSurface(terminalSnapshot(), source, send)
  const terminal = harness.terminals[0]
  expect(terminal.options.disableStdin).toBe(true)
  terminal.resize(91, 28)
  expect(resize).not.toHaveBeenCalled()

  const lease = { token: 'lease', owner: 'user' as const, generation: 1 }
  view.render({ snapshot: terminalSnapshot(lease), source, disabled: false, send, onError: vi.fn(), label: 'Terminal output' })
  expect(terminal.options.disableStdin).toBe(false)
  expect(terminal.focusCalls).toBe(1)
  expect(resize).toHaveBeenCalledWith(91, 28, expect.any(AbortSignal))
  terminal.type('你🙂')
  expect(send).toHaveBeenCalledTimes(1)
  expect(Array.from(send.mock.calls[0][0] as Uint8Array)).toEqual(Array.from(new TextEncoder().encode('你🙂')))

  view.render({ snapshot: terminalSnapshot(lease), source, disabled: true, send, onError: vi.fn(), label: 'Terminal output' })
  expect(terminal.options.disableStdin).toBe(true)
  terminal.type('ignored')
  expect(send).toHaveBeenCalledTimes(1)
  view.dispose()
})

it('surfaces failed resize operations and rebinds output when the PTY source changes', async () => {
  const failure = vi.fn()
  const first = outputSource(vi.fn(async () => { throw new Error('resize failed') }))
  const send = vi.fn(async () => {})
  const view = renderSurface(terminalSnapshot({ token: 'first', owner: 'user', generation: 1 }), first, send, failure)
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(failure).toHaveBeenCalled()

  const secondListener: ((bytes: Uint8Array) => void)[] = []
  const second = outputSource(vi.fn(async () => 'ok' as const), listener => {
    secondListener.push(listener)
    return () => { outputSource.unsubscribeCalls += 1 }
  })
  view.render({ snapshot: terminalSnapshot(), source: second, disabled: false, send, onError: failure, label: 'Terminal output' })
  expect(outputSource.unsubscribeCalls).toBe(1)
  const bytes = Uint8Array.from([0x1b, 0x5b, 0x32, 0x4a])
  secondListener[0](bytes)
  expect(Array.from(harness.terminals[1].writes[0] as Uint8Array)).toEqual(Array.from(bytes))
  view.dispose()
})

it('reports fit failures and disconnects the observer on cleanup', () => {
  const failure = vi.fn()
  const view = renderSurface(terminalSnapshot(), outputSource(), vi.fn(async () => {}), failure)
  harness.fits[0].failFit = true
  harness.observers[0].trigger()
  expect(failure).toHaveBeenCalled()
  view.dispose()
  expect(harness.observers[0].disconnected).toBe(true)
})
