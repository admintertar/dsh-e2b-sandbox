import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ConnectionConfig, Sandbox } from 'e2b'
import {
  CommandOutputStore, MAX_COMMAND_CHUNKS, MAX_COMMAND_ENTRIES, MAX_COMMAND_HISTORY_CHARS,
  MAX_COMMAND_SESSIONS, MAX_COMMAND_STDERR_CHARS, MAX_COMMAND_STDOUT_CHARS, MAX_COMMAND_WATCHERS_PER_ENTRY,
} from '../src/commands/output-store.js'
import { CommandResultBuffer, MAX_COMMAND_RESULT_CHARS } from '../src/commands/result-buffer.js'
import type { CommandSnapshot, CommandTarget } from '../src/commands/types.js'
import { CommandManager } from '../src/runtime/commands.js'

type Stream = 'stdout' | 'stderr'
type ProtocolEvent = { event: { event: { case: string; value: unknown } } }
type ToolResult = ReturnType<CommandResultBuffer['result']>
interface SdkResult { exitCode: number; stdout: string; stderr: string }
interface SdkHandle {
  pid: number
  _stdout: string
  _stderr: string
  result?: SdkResult
  wait(): Promise<SdkResult>
  kill(): Promise<boolean>
}
interface StartOptions { onStdout(text: string): void; onStderr(text: string): void }
interface StreamingCommands { start(command: string, options: StartOptions): Promise<SdkHandle> }
interface Fixture {
  sandbox: Sandbox
  store: CommandOutputStore
  manager: CommandManager
  target: CommandTarget
  handle?: SdkHandle
  ready: Promise<void>
  releaseOutput(): void
  run(): Promise<ToolResult>
}

const encoder = new TextEncoder()
const sdkVersion = JSON.parse(readFileSync(new URL('../node_modules/e2b/package.json', import.meta.url), 'utf8')).version
const target: CommandTarget = { sessionId: 'sdk-session', sandboxId: 'controlled', selectionId: 'sdk-selection', commandId: 'sdk-command' }
const dataEvent = (stream: Stream, value: Uint8Array): ProtocolEvent => ({ event: { event: { case: 'data', value: { output: { case: stream, value } } } } })
const endEvent = (exitCode: number): ProtocolEvent => ({ event: { event: { case: 'end', value: { exitCode, error: 'controlled exit' } } } })

/** Only the Connect transport is controlled. Commands.start and CommandHandle come from the installed SDK. */
function createFixture(source: (fixture: Fixture) => AsyncGenerator<ProtocolEvent>): Fixture {
  expect(sdkVersion).toBe('2.51.0')
  const seed = new Sandbox({ sandboxId: target.sandboxId, envdVersion: '0.5.7', apiKey: 'controlled', domain: 'invalid' })
  const Commands = seed.commands.constructor as unknown as new (transport: unknown, envdApi: unknown, config: ConnectionConfig) => StreamingCommands
  const outputGate = Promise.withResolvers<void>()
  const ready = Promise.withResolvers<void>()
  let fixture: Fixture
  const transport = {
    async stream(method: { name: string }) {
      expect(method.name.toLowerCase()).toBe('start')
      return {
        stream: true, method, header: new Headers(), trailer: new Headers(),
        message: (async function* () {
          yield { event: { event: { case: 'start', value: { pid: 123 } } } }
          await outputGate.promise
          yield* source(fixture)
        })(),
      }
    },
    async unary() { throw new Error('Unexpected unary request in controlled SDK output test') },
  }
  const commands = new Commands(transport, { version: '0.5.7' }, new ConnectionConfig({ apiKey: 'controlled', domain: 'invalid' }))
  const start = commands.start.bind(commands)
  commands.start = async (command, options) => {
    const handle = await start(command, options)
    expect(handle.constructor.name).toBe('CommandHandle')
    fixture.handle = handle
    ready.resolve()
    const wait = handle.wait.bind(handle)
    handle.wait = () => wait()
    return handle
  }
  const store = new CommandOutputStore()
  const manager = new CommandManager(store)
  fixture = {
    sandbox: Object.assign(seed, { commands }), store, manager, target: { ...target },
    ready: ready.promise, releaseOutput: outputGate.resolve,
    run: () => manager.run(fixture.sandbox, fixture.target, 'controlled output', undefined, new AbortController().signal,
      () => true, error => error instanceof Error ? error : new Error(String(error))),
  }
  return fixture
}

const memoryKeys = ['rss', 'heapTotal', 'heapUsed', 'external', 'arrayBuffers'] as const
type MemoryValues = Record<(typeof memoryKeys)[number], number>
interface RetainedEntry {
  chunks: { text: string }[]
  listeners: Set<unknown>
  retainedStdoutChars: number
  retainedStderrChars: number
}

function inspectStore(store: CommandOutputStore) {
  const entries = (store as unknown as { entries: Map<string, RetainedEntry> }).entries
  let chars = 0
  let maxEntryChars = 0
  let maxChunks = 0
  let maxWatchers = 0
  for (const entry of entries.values()) {
    const entryChars = entry.retainedStdoutChars + entry.retainedStderrChars
    chars += entryChars
    maxEntryChars = Math.max(maxEntryChars, entryChars)
    maxChunks = Math.max(maxChunks, entry.chunks.length)
    maxWatchers = Math.max(maxWatchers, entry.listeners.size)
  }
  return { entries: entries.size, chars, maxEntryChars, maxChunks, maxWatchers }
}

/** Numeric observations avoid retaining callback arguments or historical output in spies. */
function observe(fixture: Fixture) {
  const original = CommandResultBuffer.prototype.truncateSdkOutput
  let buffer: CommandResultBuffer | undefined
  const peakMemory: MemoryValues = { rss: 0, heapTotal: 0, heapUsed: 0, external: 0, arrayBuffers: 0 }
  const maxima = { sdkBeforeChars: 0, sdkAfterChars: 0, sdkResultChars: 0, toolChars: 0, hostChars: 0, hostChunks: 0, entries: 0, watchers: 0, callbackChars: 0 }
  let previousCallbackCount = 0
  let callbackCount = 0
  let inputBytes = 0
  let maximumInputBytes = 0
  const stages: Record<string, unknown>[] = []
  function memory() {
    const current = process.memoryUsage()
    for (const key of memoryKeys) peakMemory[key] = Math.max(peakMemory[key], current[key])
    return current
  }
  CommandResultBuffer.prototype.truncateSdkOutput = function (handle) {
    buffer = this
    maxima.sdkBeforeChars = Math.max(maxima.sdkBeforeChars, (handle._stdout?.length ?? 0) + (handle._stderr?.length ?? 0))
    memory()
    original.call(this, handle)
    maxima.sdkAfterChars = Math.max(maxima.sdkAfterChars, (handle._stdout?.length ?? 0) + (handle._stderr?.length ?? 0))
    memory()
  }
  const originalStdout = CommandResultBuffer.prototype.appendStdout
  const originalStderr = CommandResultBuffer.prototype.appendStderr
  CommandResultBuffer.prototype.appendStdout = function (text) {
    callbackCount++
    maxima.callbackChars = Math.max(maxima.callbackChars, text.length)
    originalStdout.call(this, text)
  }
  CommandResultBuffer.prototype.appendStderr = function (text) {
    callbackCount++
    maxima.callbackChars = Math.max(maxima.callbackChars, text.length)
    originalStderr.call(this, text)
  }
  function sample() {
    const handle = fixture.handle
    const tool = buffer?.result(0)
    const host = inspectStore(fixture.store)
    maxima.sdkAfterChars = Math.max(maxima.sdkAfterChars, (handle?._stdout.length ?? 0) + (handle?._stderr.length ?? 0))
    maxima.sdkResultChars = Math.max(maxima.sdkResultChars, (handle?.result?.stdout.length ?? 0) + (handle?.result?.stderr.length ?? 0))
    maxima.toolChars = Math.max(maxima.toolChars, (tool?.stdout.length ?? 0) + (tool?.stderr.length ?? 0))
    maxima.hostChars = Math.max(maxima.hostChars, host.maxEntryChars)
    maxima.hostChunks = Math.max(maxima.hostChunks, host.maxChunks)
    maxima.entries = Math.max(maxima.entries, host.entries)
    maxima.watchers = Math.max(maxima.watchers, host.maxWatchers)
    return { sdkChars: (handle?._stdout.length ?? 0) + (handle?._stderr.length ?? 0), toolChars: (tool?.stdout.length ?? 0) + (tool?.stderr.length ?? 0), ...host, ...memory() }
  }
  return {
    maxima, peakMemory, stages,
    input(bytes: Uint8Array) { inputBytes += bytes.byteLength; maximumInputBytes = Math.max(maximumInputBytes, bytes.byteLength) },
    sample,
    stage(name: string, heldSnapshots: readonly CommandSnapshot[] = []) {
      globalThis.gc?.()
      const state = sample()
      const heldSnapshotChars = heldSnapshots.reduce((sum, snapshot) => sum + snapshot.chunks.reduce((size, chunk) => size + chunk.text.length, 0), 0)
      stages.push({ name, inputBytes, callbackCount, callbacksSinceStage: callbackCount - previousCallbackCount, heldSnapshots: heldSnapshots.length, heldSnapshotChars, ...state })
      previousCallbackCount = callbackCount
    },
    report(conclusion: string) {
      sample()
      console.log(JSON.stringify({ conclusion, sdkVersion, transport: 'controlled Connect transport', inputBytes, maximumInputBytes,
        gcAvailable: typeof globalThis.gc === 'function', memoryUnits: 'bytes', maxRssUnits: 'KiB', maxRss: process.resourceUsage().maxRSS,
        logicalPerCommandTextChars: MAX_COMMAND_RESULT_CHARS * 2 + MAX_COMMAND_HISTORY_CHARS * (1 + MAX_COMMAND_WATCHERS_PER_ENTRY),
        logicalGlobalTextChars: MAX_COMMAND_ENTRIES * (MAX_COMMAND_RESULT_CHARS * 2 + MAX_COMMAND_HISTORY_CHARS * (1 + MAX_COMMAND_WATCHERS_PER_ENTRY)),
        maxima, sampledPeakMemory: peakMemory, stages }))
    },
    restore() {
      CommandResultBuffer.prototype.truncateSdkOutput = original
      CommandResultBuffer.prototype.appendStdout = originalStdout
      CommandResultBuffer.prototype.appendStderr = originalStderr
    },
  }
}

/** Fresh bytes include a unique frame number and complete multibyte characters. */
function numberedBytes(frame: number, byteLength: number): Uint8Array {
  const prefix = frame.toString().padStart(8, '0') + ' 中文 '
  const available = byteLength - encoder.encode(prefix).byteLength
  return encoder.encode(prefix + '中文'.repeat(Math.floor(available / 6)) + ' '.repeat(available % 6))
}

it('streams real SDK split UTF-8 and half-lines before exit and flushes incomplete tails', async () => {
  const halfLine = Promise.withResolvers<void>()
  const finish = Promise.withResolvers<void>()
  const fixture = createFixture(async function* (current) {
    const bytes = encoder.encode('你好，半行')
    yield dataEvent('stdout', bytes.slice(0, 1))
    yield dataEvent('stdout', bytes.slice(1, 4))
    yield dataEvent('stdout', bytes.slice(4))
    expect(current.store.snapshot(current.target)?.chunks.map(chunk => chunk.text).join('')).toBe('你好，半行')
    halfLine.resolve()
    await finish.promise
    yield dataEvent('stdout', encoder.encode('续行\n'))
    yield dataEvent('stderr', encoder.encode('错误尾部'))
    yield dataEvent('stdout', new Uint8Array([0xe4, 0xb8]))
    yield dataEvent('stderr', new Uint8Array([0xe4]))
    yield endEvent(7)
  })
  const pending = fixture.run()
  try {
    await fixture.ready
    fixture.releaseOutput()
    await halfLine.promise
    expect(fixture.handle?.result).toBeUndefined()
    expect(fixture.store.snapshot(fixture.target)?.status).toBe('running')
    finish.resolve()
    await expect(pending).resolves.toEqual({ exitCode: 7, stdout: '你好，半行续行\n�', stderr: '错误尾部�', truncated: false })
    expect(fixture.store.snapshot(fixture.target)).toMatchObject({ status: 'failed', exitCode: 7, historyTruncated: false })
  } finally {
    finish.resolve()
    fixture.releaseOutput()
    fixture.store.clearSession(fixture.target.sessionId)
  }
})

it('measures bounded real SDK and plugin retention over staged high output', async () => {
  const outputMiB = Number(process.env.ISSUE2_SDK_OUTPUT_MIB ?? 32)
  expect(Number.isSafeInteger(outputMiB) && outputMiB > 0).toBe(true)
  const totalBytes = outputMiB * 1024 * 1024
  const checkpointBytes = totalBytes / 4
  const controllers = Array.from({ length: MAX_COMMAND_WATCHERS_PER_ENTRY }, () => new AbortController())
  const watchers: AsyncGenerator<CommandSnapshot>[] = []
  const held: CommandSnapshot[] = []
  let probe: ReturnType<typeof observe>
  const fixture = createFixture(async function* (current) {
    let produced = 0
    let frame = 0
    while (produced < totalBytes) {
      const bytes = numberedBytes(frame, Math.min(16_384, totalBytes - produced))
      probe.input(bytes)
      yield dataEvent(frame % 2 ? 'stderr' : 'stdout', bytes)
      produced += bytes.byteLength
      frame++
      probe.sample()
      if (produced % checkpointBytes === 0) {
        if (!held.length) {
          for (const watcher of watchers) held.push((await watcher.next()).value!)
        }
        await new Promise<void>(resolve => setImmediate(resolve))
        probe.stage(produced / 1024 / 1024 + ' MiB', held)
      }
    }
    const tail = encoder.encode('SDK-真实错误尾部')
    probe.input(tail)
    yield dataEvent('stderr', tail)
    probe.sample()
    expect(current.store.snapshot(current.target)?.status).toBe('running')
    yield endEvent(7)
  })
  probe = observe(fixture)
  const pending = fixture.run()
  try {
    await fixture.ready
    for (const controller of controllers) {
      const watcher = fixture.store.watch(fixture.target, controller.signal)
      watchers.push(watcher)
      await watcher.next()
    }
    await expect(fixture.store.watch(fixture.target, new AbortController().signal).next()).rejects.toThrow(/subscribers/)
    probe.stage('baseline')
    fixture.releaseOutput()
    const result = await pending
    probe.stage('completed', held)
    expect(result.exitCode).toBe(7)
    expect(result.truncated).toBe(true)
    expect(result.stderr.endsWith('SDK-真实错误尾部')).toBe(true)
    expect(result.stdout.length + result.stderr.length).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
    expect(fixture.store.snapshot(fixture.target)?.historyTruncated).toBe(true)
    expect(probe.maxima.sdkAfterChars).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
    expect(probe.maxima.sdkResultChars).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
    expect(probe.maxima.sdkBeforeChars).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS + probe.maxima.callbackChars)
    expect(probe.maxima.toolChars).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
    expect(probe.maxima.hostChars).toBeLessThanOrEqual(MAX_COMMAND_HISTORY_CHARS)
    expect(probe.maxima.hostChunks).toBeLessThanOrEqual(MAX_COMMAND_CHUNKS)
    expect(probe.maxima.watchers).toBe(MAX_COMMAND_WATCHERS_PER_ENTRY)
    expect(held).toHaveLength(MAX_COMMAND_WATCHERS_PER_ENTRY)
    for (const snapshot of held) expect(snapshot.chunks.reduce((sum, chunk) => sum + chunk.text.length, 0)).toBeLessThanOrEqual(MAX_COMMAND_HISTORY_CHARS)
    for (const controller of controllers) controller.abort()
    await Promise.all(watchers.map(watcher => watcher.return(undefined)))
    held.length = 0

    // Populate the actual Host cache with independent strings, including its eviction boundary.
    for (let index = 0; index < MAX_COMMAND_ENTRIES; index++) {
      const entry = { ...fixture.target, sessionId: 'cache-' + Math.floor(index / MAX_COMMAND_SESSIONS), commandId: 'cache-' + index }
      fixture.store.begin(entry)
      for (const [stream, count] of [['stdout', MAX_COMMAND_STDOUT_CHARS], ['stderr', MAX_COMMAND_STDERR_CHARS]] as const) {
        const prefix = index + '-' + stream + '-'
        const text = new TextDecoder().decode(encoder.encode(prefix + '中'.repeat(count - prefix.length)))
        fixture.store.append(entry, stream, text)
      }
      fixture.store.status(entry, 'done', 0)
    }
    const saturated = inspectStore(fixture.store)
    expect(saturated.entries).toBe(MAX_COMMAND_ENTRIES)
    expect(saturated.chars).toBe(MAX_COMMAND_ENTRIES * MAX_COMMAND_HISTORY_CHARS)
    expect(fixture.store.snapshot(fixture.target)).toBeUndefined()
    probe.stage('Host cache saturated')
    probe.report('length and subscription bounds passed; memory values are observed samples')
  } finally {
    fixture.releaseOutput()
    for (const controller of controllers) controller.abort()
    await Promise.all(watchers.map(watcher => watcher.return(undefined)))
    held.length = 0
    fixture.store.clearSession(fixture.target.sessionId)
    for (let index = 0; index < MAX_COMMAND_ENTRIES / MAX_COMMAND_SESSIONS; index++) fixture.store.clearSession('cache-' + index)
    probe.restore()
  }
}, 120_000)

it('quantifies a large SDK input frame and the decoder-flush result copy', async () => {
  let probe: ReturnType<typeof observe>
  const fixture = createFixture(async function* () {
    const large = numberedBytes(1, 1024 * 1024)
    probe.input(large)
    yield dataEvent('stdout', large)
    probe.sample()
    const errorTail = encoder.encode('大分片错误尾部')
    probe.input(errorTail)
    yield dataEvent('stderr', errorTail)
    yield dataEvent('stdout', new Uint8Array([0xe4, 0xb8]))
    yield dataEvent('stderr', new Uint8Array([0xe4]))
    yield endEvent(9)
  })
  probe = observe(fixture)
  const pending = fixture.run()
  try {
    await fixture.ready
    probe.stage('baseline')
    fixture.releaseOutput()
    const result = await pending
    probe.stage('large frame and decoder flush completed')
    expect(result.exitCode).toBe(9)
    expect(result.truncated).toBe(true)
    expect(result.stdout.length + result.stderr.length).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
    expect(result.stderr.endsWith('大分片错误尾部�')).toBe(true)
    expect(probe.maxima.sdkBeforeChars).toBeGreaterThan(MAX_COMMAND_RESULT_CHARS)
    expect(probe.maxima.sdkAfterChars).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
    expect(probe.maxima.sdkResultChars).toBeLessThanOrEqual(MAX_COMMAND_RESULT_CHARS)
    expect(probe.maxima.hostChars).toBeLessThanOrEqual(MAX_COMMAND_HISTORY_CHARS)
    probe.report('large-frame transient and two-character SDK flush copy measured; plugin output bounds passed')
  } finally {
    fixture.releaseOutput()
    fixture.store.clearSession(fixture.target.sessionId)
    probe.restore()
  }
})
