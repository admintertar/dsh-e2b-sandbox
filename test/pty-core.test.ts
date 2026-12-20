import { describe, expect, it, vi } from 'vitest'
import { PtyCore, samePtyIdentity, type PtyIdentity } from '../src/runtime/pty-core.ts'

const identity: PtyIdentity = {
  sessionId: 'session', connection: 'custom:credential', sandboxId: 'sandbox', selectionId: 'selection', pid: 42,
  cwd: '/workspace',
}

function connected() {
  const core = new PtyCore(identity)
  expect(core.markConnected().ok).toBe(true)
  return core
}

describe('PTY core state and input lease', () => {
  it('keeps raw bytes and monotonically orders data, heartbeat, and status frames', () => {
    const core = connected()
    const frames: number[] = []
    const data = new Uint8Array([0xe4, 0xbd, 0xa0, 0x1b, 0x5b, 0x33, 0x31, 0x6d])
    core.subscribe(frame => frames.push(frame.sequence))
    const output = core.emitData(data)
    const heartbeat = core.emitHeartbeat()
    expect(output).toMatchObject({ ok: true, value: { kind: 'data', data } })
    expect(heartbeat).toMatchObject({ kind: 'heartbeat', sequence: 3 })
    expect(frames).toEqual([2, 3])
    data[0] = 0
    expect((output as { ok: true; value: { data: Uint8Array } }).value.data[0]).toBe(0xe4)
  })

  it('allows one input owner and rejects a second owner and a late token', () => {
    const core = connected()
    const first = core.acquireInput('agent')
    expect(first.ok).toBe(true)
    expect(core.acquireInput('user')).toMatchObject({ ok: false, code: 'lease-held' })
    const token = (first as { ok: true; value: { token: string } }).value.token
    expect(core.validateInput(token).ok).toBe(true)
    expect(core.releaseInput(token)).toMatchObject({ ok: true })
    expect(core.validateInput(token)).toMatchObject({ ok: false, code: 'lease-invalid' })
    const second = core.acquireInput('user')
    expect(second.ok).toBe(true)
    expect(core.validateInput(token)).toMatchObject({ ok: false, code: 'lease-invalid' })
  })

  it('supports explicit takeover and expires leases without changing output state', () => {
    const core = connected()
    const first = core.acquireInput('agent', 100, 10)
    expect(first.ok).toBe(true)
    const takeover = core.acquireInput('user', 105, 20, true)
    expect(takeover).toMatchObject({ ok: true, value: { owner: 'user', generation: 2 } })
    const firstToken = (first as { ok: true; value: { token: string } }).value.token
    expect(core.validateInput(firstToken, identity, 106)).toMatchObject({ ok: false, code: 'lease-invalid' })
    const token = (takeover as { ok: true; value: { token: string } }).value.token
    expect(core.validateInput(token, identity, 124).ok).toBe(true)
    expect(core.validateInput(token, identity, 125)).toMatchObject({ ok: false, code: 'lease-invalid' })
    expect(core.state).toBe('connected')
  })

  it('rejects stale identity and all input after pause, expiry, revoke, or exit', () => {
    const core = connected()
    const lease = core.acquireInput('agent')
    const token = (lease as { ok: true; value: { token: string } }).value.token
    expect(core.validateIdentity({ ...identity, selectionId: 'new-selection' })).toMatchObject({ ok: false, code: 'invalid-selection' })
    expect(core.markPaused().ok).toBe(true)
    expect(core.validateInput(token)).toMatchObject({ ok: false, code: 'sandbox-paused' })
    expect(core.markConnected()).toBeTruthy()
    expect(core.acquireInput('agent').ok).toBe(true)
    expect(core.markExpired().ok).toBe(true)
    expect(core.acquireInput('user')).toMatchObject({ ok: false, code: 'sandbox-expired' })
    expect(core.markConnected()).toMatchObject({ ok: false, code: 'invalid-state' })
    expect(core.markExited()).toMatchObject({ ok: false, code: 'invalid-state' })
  })

  it('does not let a subscriber or a duplicate unsubscribe affect the core', () => {
    const core = connected()
    const listener = vi.fn(() => { throw new Error('subscriber failure') })
    const off = core.subscribe(listener)
    core.subscribe(listener)
    expect(core.emitData(new Uint8Array([1])).ok).toBe(true)
    off()
    off()
    expect(core.emitData(new Uint8Array([2])).ok).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

it('compares every PTY identity component', () => {
  expect(samePtyIdentity(identity, { ...identity })).toBe(true)
  for (const key of ['sessionId', 'connection', 'sandboxId', 'selectionId', 'pid', 'cwd'] as const) {
    const changed = { ...identity, [key]: key === 'pid' ? 43 : String(identity[key]) + '-changed' }
    expect(samePtyIdentity(identity, changed)).toBe(false)
  }
})
