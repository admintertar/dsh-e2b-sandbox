import { describe, expect, it, vi } from 'vitest'
import { codeSource } from '../src/client/code-source.js'
import type { CodeSnapshot } from '../src/code-interpreter/types.js'

function frame(version: number, selectionId: string | null, sessionId = 'one'): CodeSnapshot {
  return {
    version, sessionId, contexts: [], languages: [], executions: [],
    target: selectionId ? { sandboxId: selectionId, selectionId, templateId: 'template' } : null,
  }
}

function untilAborted(signal: AbortSignal): Promise<void> {
  return new Promise(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
}

describe('code execution subscriptions', () => {
  it('accepts a changed or cleared selection at the same Host version', async () => {
    const seen: (string | null | undefined)[] = []
    const watch = vi.fn(async function* (_id: string, signal: AbortSignal) {
      yield frame(5, 'first')
      yield frame(5, 'second')
      yield frame(4, 'old')
      yield frame(8, 'foreign', 'other-session')
      yield frame(5, null)
      await untilAborted(signal)
    })
    const source = codeSource({ watch }, 'one')
    const off = source.subscribe(() => seen.push(source.getSnapshot()?.target?.selectionId ?? null))
    await vi.waitFor(() => expect(seen).toEqual(['first', 'second', null]))
    off()
    expect(watch.mock.calls[0][1].aborted).toBe(true)
  })

  it('clears disconnected output and accepts a restarted Host version', async () => {
    vi.useFakeTimers()
    try {
      const seen: (number | undefined)[] = []
      let opens = 0
      const source = codeSource({ async *watch(_id, signal) {
        if (++opens === 1) { yield frame(10, 'first'); throw new Error('disconnected') }
        yield frame(0, 'new-host')
        await untilAborted(signal)
      } }, 'one')
      const off = source.subscribe(() => seen.push(source.getSnapshot()?.version))
      await vi.advanceTimersByTimeAsync(500)
      expect(seen).toEqual([10, undefined, 0])
      off()
      expect(vi.getTimerCount()).toBe(0)
    } finally { vi.useRealTimers() }
  })

  it('clears retained execution output and stops retrying after access is revoked', async () => {
    vi.useFakeTimers()
    try {
      const watch = vi.fn(async function* () {
        yield frame(1, 'first')
        throw Object.assign(new Error('denied'), { code: 'remote-access/denied' })
      })
      const source = codeSource({ watch }, 'one')
      const off = source.subscribe(() => {})
      await vi.advanceTimersByTimeAsync(30_000)
      expect(source.getSnapshot()).toBeUndefined()
      expect(watch).toHaveBeenCalledTimes(1)
      off()
    } finally { vi.useRealTimers() }
  })
})
