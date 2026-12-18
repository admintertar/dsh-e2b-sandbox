import { expect, it, vi } from 'vitest'
import { PanelState } from '../src/panel.js'
import { registerTools } from '../src/tools.js'

it('tracks concurrent DSH calls independently and hides results after four seconds', async () => {
  vi.useFakeTimers()
  const panel = new PanelState()
  const a = { sandboxId: 'A', templateId: 'base', endAt: '2029-01-01T00:00:00Z', state: 'running', provider: 'custom' }
  const agent = { session: { id: 'first' } }
  const register = vi.fn(() => () => {})
  const first = Promise.withResolvers()
  const other = Promise.withResolvers()
  const run = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(other.promise)
  const abort = new AbortController()
  const view = () => panel.snapshot('first')
  try {
    registerTools({ tools: { register }, effect: vi.fn() } as never, { run, panel } as never)
    const [tool] = register.mock.calls.find(([tool]) => tool.name === 'e2b_run_command')!
    panel.select('first', a)
    const left = tool.execute({ command: 'private command' }, { agent, callId: 'left', signal: abort.signal })
    const right = tool.execute({ command: 'other' }, { agent, callId: 'right', signal: new AbortController().signal })
    expect(view().activities.map(item => item.id)).toEqual(['left', 'right'])
    expect(JSON.stringify(view())).not.toContain('private command')
    const old = view()
    abort.abort()
    expect(view().activities).toMatchObject([{ status: 'running', id: 'right' }, { status: 'canceled', id: 'left' }])
    expect(old.activities.every(item => item.status === 'running')).toBe(true)
    panel.select('first', { ...a, sandboxId: 'B' })
    first.resolve({ exitCode: 0, stdout: '', stderr: '' })
    other.resolve({ exitCode: 1, stdout: '', stderr: 'private error' })
    await Promise.all([left, right])
    expect(view().activities).toMatchObject([{ id: 'right', sandboxId: 'A', status: 'failed' }])
    expect(JSON.stringify(view())).not.toContain('private error')
    vi.advanceTimersByTime(4000)
    expect(view()).toMatchObject({ sandbox: { sandboxId: 'B' }, activities: [] })
    expect(panel.snapshot('other')).toMatchObject({ sandbox: null, activities: [] })
  } finally {
    panel.dispose()
    vi.useRealTimers()
  }
})

it('publishes updates only to live session subscribers and ignores late work after disposal', () => {
  const panel = new PanelState()
  const listen = vi.fn()
  const unsubscribe = panel.subscribe('first', listen)
  const finish = panel.start('first', { id: 'call', tool: 'e2b_create_sandbox' })
  panel.start('second', { id: 'call', tool: 'e2b_create_sandbox' })
  expect(listen).toHaveBeenCalledTimes(1)
  panel.clear('first')
  finish('failed')
  expect(panel.snapshot('first').activities).toEqual([])
  expect(listen).toHaveBeenCalledTimes(2)
  unsubscribe()
  panel.start('first', { id: 'call', tool: 'e2b_create_sandbox' })
  expect(listen).toHaveBeenCalledTimes(2)
  panel.dispose()
})
