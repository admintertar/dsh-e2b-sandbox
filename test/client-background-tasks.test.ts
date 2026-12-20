import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { BackgroundTasks, type BackgroundTasksProps } from '../src/client/background-tasks.tsx'
import type { TaskListResult, TaskResult, TaskSnapshot } from '../src/tasks/types.js'

// Use the same in-memory React hook approach as client-panel.test.ts.
const hooks = vi.hoisted(() => {
  type Effect = { dependencies: readonly unknown[]; cleanup?: () => void; run?: () => void | (() => void) }
  let cursor = 0
  const values: unknown[] = []
  const effects = new Map<number, Effect>()
  function useState<T>(initial: T) {
    const index = cursor++
    if (!(index in values)) values[index] = initial
    return [values[index] as T, (value: T | ((previous: T) => T)) => {
      values[index] = typeof value === 'function' ? (value as (previous: T) => T)(values[index] as T) : value
    }] as const
  }
  return {
    begin() { cursor = 0 },
    useState,
    useRef<T>(initial: T) { return useState({ current: initial })[0] },
    useEffect(run: () => void | (() => void), dependencies: readonly unknown[]) {
      const index = cursor++
      const previous = effects.get(index)
      if (!previous || dependencies.some((value, i) => !Object.is(value, previous.dependencies[i]))) {
        effects.set(index, { run, dependencies, cleanup: previous?.cleanup })
      }
    },
    commit() {
      for (const effect of effects.values()) {
        if (!effect.run) continue
        effect.cleanup?.()
        effect.cleanup = effect.run() || undefined
        effect.run = undefined
      }
    },
    dispose() {
      for (const effect of effects.values()) effect.cleanup?.()
      effects.clear()
      values.length = 0
    },
  }
})

vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(), useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect,
}))
vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => ({ Button: 'button' }))

const now = Date.parse('2026-12-20T02:00:00.000Z')
const first: TaskSnapshot = {
  taskRef: 'first', sandboxId: 'sbx', kind: 'command', command: 'read item', cwd: '/app', pid: 123,
  status: 'running', startedAt: now - 150_000, elapsedMs: 150_000, stdinEnabled: true,
  taskTimeoutMs: 600_000, sandboxEndAt: new Date(now + 1800_000).toISOString(), historyGap: false,
}
const second: TaskSnapshot = { ...first, taskRef: 'second', command: 'npm run dev', pid: 456, stdinEnabled: false, taskTimeoutMs: 0 }
const ok = <T>(value: T) => ({ ok: true as const, value })

function mount(tasks: TaskSnapshot[] = [first, second], locale: 'zh' | 'en' = 'zh') {
  type Element = ReactElement<Record<string, unknown>>
  const list = vi.fn().mockResolvedValue(ok<TaskListResult>({ tasks, issues: [] }))
  const manage = vi.fn().mockResolvedValue(ok<TaskResult>({ task: first }))
  const renderOutput = vi.fn((ref: string) => 'output-' + ref)
  const onClose = vi.fn()
  const props: BackgroundTasksProps = {
    sessionId: 'session', sandboxId: 'sbx', selectionId: 'selection', remote: { list, manage },
    endAt: first.sandboxEndAt, renderOutput, onClose, locale,
  }
  let currentKey: string | null | undefined
  let content = ''
  let elements: Element[] = []
  function read(node: ReactNode): string {
    if (Array.isArray(node)) return node.map(read).join('')
    if (!isValidElement(node)) return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
    const element = node as Element
    elements.push(element)
    return read(element.props.children as ReactNode)
  }
  const button = (label: string, index = 0) => elements.filter(element => element.type === 'button' && element.props.children === label)[index]
  const input = () => elements.find(element => element.type === 'input')
  const view = {
    list, manage, renderOutput, onClose, props, button, input,
    render() {
      const component = BackgroundTasks(props)
      if (component.key !== currentKey) hooks.dispose()
      currentKey = component.key
      hooks.begin()
      elements = []
      content = read((component.type as Function)(component.props))
      hooks.commit()
      return view
    },
    async settle() { await Promise.resolve(); return view.render() },
    text() { return content },
    click(label: string, index = 0) {
      const target = button(label, index)
      expect(target, label).toBeDefined()
      expect(target.props.disabled).not.toBe(true)
      ;(target.props.onClick as Function)()
      return view.render()
    },
    type(value: string) {
      const field = input()!
      ;(field.props.onChange as Function)({ target: { value } })
      return view.render()
    },
    enter(isComposing = false) {
      const field = input()!
      ;(field.props.onKeyDown as Function)({ key: 'Enter', nativeEvent: { isComposing }, preventDefault: vi.fn() })
      return view.render()
    },
  }
  return view.render()
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now) })
afterEach(() => { hooks.dispose(); vi.useRealTimers() })

describe('background task browser', () => {
  it('polls the authorized selection, shows independent limits and releases timers on close', async () => {
    const view = await mount().settle()
    expect(view.list).toHaveBeenCalledWith('session', 'sbx', 'selection', expect.any(AbortSignal))
    expect(view.text()).toContain('PID 123')
    expect(view.text()).toContain('PID 456')
    expect(view.renderOutput).not.toHaveBeenCalled()
    view.click('查看')
    expect(view.renderOutput).toHaveBeenLastCalledWith('first')
    expect(view.text()).toContain('任务时限 10分0秒')
    expect(view.text()).toContain('本次等待上限 20秒')
    expect(view.text()).toContain('沙箱剩余 30分0秒')
    expect(view.text()).toContain('已用 2分30秒')
    expect(view.text()).toContain('PTY')
    await vi.advanceTimersByTimeAsync(2000)
    view.render()
    expect(view.list).toHaveBeenCalledTimes(2)
    expect(view.text()).toContain('已用 2分32秒')
    view.click('查看', 1)
    expect(view.text()).toContain('任务时限 不限时')
    expect(view.text()).toContain('当前任务未开启标准输入')
    expect(view.input()).toBeUndefined()
    view.click('关闭')
    expect(view.onClose).toHaveBeenCalledOnce()
    hooks.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('sends one UTF-8 line, guards IME composition and enforces the newline-inclusive byte cap', async () => {
    const view = await mount().settle()
    view.click('查看').type('中'.repeat(5500))
    expect(view.button('发送一行').props.disabled).toBe(true)
    expect(view.text()).toContain('16 KiB')
    view.enter()
    expect(view.manage).not.toHaveBeenCalled()
    view.type('销售').enter(true)
    expect(view.manage).not.toHaveBeenCalled()
    view.enter()
    expect(view.manage).toHaveBeenCalledWith('session', 'sbx', 'selection', 'first', 'sendStdin', '销售\n', 0, expect.any(AbortSignal))
    await view.settle()
    expect(view.input()?.props.value).toBe('')
    expect(view.text()).toContain('输入已发送')
    view.manage.mockResolvedValueOnce(ok({ task: { ...first, status: 'invalid', historyGap: true } }))
    view.type('retry').click('发送一行')
    await view.settle()
    expect(view.text()).not.toContain('输入已发送')
    expect(view.text()).toContain('无法确认此进程身份')
    expect(view.input()).toBeUndefined()
    expect(view.button('停止任务')).toBeUndefined()
    expect(view.text()).toContain('较早输出存在缺口')
    expect(view.text()).toContain('output-first')
  })

  it('exposes reconnect but blocks input and stop until the task is verified again', async () => {
    const view = await mount([{ ...first, status: 'disconnected', historyGap: true }]).settle()
    view.click('查看')
    expect(view.input()).toBeUndefined()
    expect(view.button('停止任务')).toBeUndefined()
    view.manage.mockResolvedValueOnce(ok({ task: { ...first, historyGap: true } }))
    view.click('重新连接')
    await view.settle()
    expect(view.manage).toHaveBeenCalledWith('session', 'sbx', 'selection', 'first', 'connect', '', 0, expect.any(AbortSignal))
    expect(view.input()).toBeDefined()
    expect(view.text()).toContain('较早输出存在缺口')
    view.manage.mockResolvedValueOnce(ok({ task: first, waitTimedOut: true }))
    view.click('等待结果')
    expect(view.manage).toHaveBeenLastCalledWith('session', 'sbx', 'selection', 'first', 'wait', '', 20000, expect.any(AbortSignal))
    await view.settle()
    expect(view.text()).toContain('本次等待已超时')
    expect(view.button('停止任务')).toBeDefined()
  })

  it('discards a late list response and displays the target exit and post-stop checks', async () => {
    const view = await mount().settle()
    const stale = Promise.withResolvers<unknown>()
    view.list.mockReturnValueOnce(stale.promise)
    view.click('查看').click('刷新')
    const listSignal = view.list.mock.calls.at(-1)![3] as AbortSignal
    view.manage.mockResolvedValueOnce(ok({
      task: { ...first, status: 'stopped', exitCode: -15 },
      cleanup: {
        portsVerified: false, ports: [{ port: 8080, state: 'closed' }, { port: 9090, state: 'listening' }],
        others: [{ taskRef: 'second', status: 'running' }],
      },
    }))
    view.click('停止任务')
    expect(listSignal.aborted).toBe(true)
    expect(view.text()).toContain('正在停止')
    await view.settle()
    stale.resolve(ok({ tasks: [first], issues: [] }))
    await view.settle()
    expect(view.text()).toContain('退出码 -15')
    expect(view.text()).toContain('端口状态未核实')
    expect(view.text()).toContain('8080 · 已关闭')
    expect(view.text()).toContain('9090 · 仍在监听')
    expect(view.text()).toContain('second · 运行中')
    expect(view.input()).toBeUndefined()
  })

  it('cancels requests and clears drafts on task and selection changes', async () => {
    const view = await mount().settle()
    const wait = Promise.withResolvers<unknown>()
    view.manage.mockReturnValueOnce(wait.promise)
    view.click('查看').type('draft').click('等待结果')
    const signal = view.manage.mock.calls.at(-1)![7] as AbortSignal
    view.click('查看', 1)
    expect(signal.aborted).toBe(true)
    wait.resolve(ok({ task: { ...first, status: 'completed', exitCode: 9 } }))
    await view.settle()
    expect(view.text()).not.toContain('退出码 9')
    view.click('查看')
    expect(view.input()!.props.value).toBe('')
    const delayed = Promise.withResolvers<unknown>()
    view.list.mockReturnValueOnce(delayed.promise)
    view.click('刷新')
    const listSignal = view.list.mock.calls.at(-1)![3] as AbortSignal
    view.props.selectionId = 'fresh-selection'
    view.render()
    expect(listSignal.aborted).toBe(true)
    expect(view.text()).not.toContain('output-first')
    expect(view.list).toHaveBeenLastCalledWith('session', 'sbx', 'fresh-selection', expect.any(AbortSignal))
  })

  it('drops loaded tasks and pollers after authorization loss, then permits an explicit retry', async () => {
    const view = await mount([first], 'en').settle()
    view.click('View')
    expect(view.input()?.props['aria-label']).toBe('Standard input')
    view.list.mockResolvedValueOnce({ ok: false, error: { code: 'remote-access/denied' } })
    view.click('Refresh')
    await view.settle()
    expect(view.text()).toContain('This session cannot access these tasks')
    expect(view.text()).not.toContain('output-first')
    expect(vi.getTimerCount()).toBe(0)
    view.click('Refresh')
    await view.settle()
    expect(view.button('View')).toBeDefined()
  })
})
