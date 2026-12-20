import { describe, expect, it, vi } from 'vitest'
import type { PanelSnapshot, PanelActivity } from '../src/panel.js'
import { zh, en, type E2bSettingsKey } from '../src/client/locales.ts'
import { panelItems, panelToolLabel, registerPanel } from '../src/client/session-panel.ts'
import { renewalEstimate } from '../src/client/panel-projection.ts'
import { SandboxDetails } from '../src/client/panel-details.tsx'
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import type { SessionPanelActivity } from '@deepseek-ai/dsh-client-ui-session-panel/client'

const componentHooks = vi.hoisted(() => {
  type Effect = { dependencies?: readonly unknown[], cleanup?: () => void, run?: () => unknown }
  type Frame = { values: unknown[], effects: Map<number, Effect> }
  let active: Frame
  let cursor = 0
  function useState<T>(initial: T | (() => T)) {
    const frame = active
    const index = cursor++
    if (!(index in frame.values)) frame.values[index] = typeof initial === 'function' ? (initial as () => T)() : initial
    return [frame.values[index] as T, (next: T | ((value: T) => T)) => {
      frame.values[index] = typeof next === 'function' ? (next as (value: T) => T)(frame.values[index] as T) : next
    }] as const
  }
  return {
    begin(frame: Frame) { active = frame; cursor = 0 },
    useState,
    useRef<T>(initial: T) { return useState({ current: initial })[0] },
    useEffect(run: () => unknown, dependencies?: readonly unknown[]) {
      const index = cursor++
      const previous = active.effects.get(index)
      if (!previous || !dependencies || dependencies.some((value, i) => !Object.is(value, previous.dependencies?.[i]))) {
        active.effects.set(index, { dependencies, cleanup: previous?.cleanup, run })
      }
    },
  }
})

vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useState: componentHooks.useState, useRef: componentHooks.useRef, useEffect: componentHooks.useEffect,
}))
vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => ({
  Button: 'button', StateDot: 'span', IconPauseOutlineRegular: 'span', IconTerminalOutlineRegular: () => null,
}))

/** Execute the actual component event handlers while keeping hook state without a browser renderer. */
function renderDetails(read: () => PanelSnapshot, manage: Function, actions: Record<string, Function> = {}) {
  type Element = ReactElement<Record<string, unknown>>
  type Frame = Parameters<typeof componentHooks.begin>[0] & { type: unknown, key: unknown }
  const frames = new Map<string, Frame>()
  let elements: Element[] = []
  function text(node: ReactNode): string {
    if (Array.isArray(node)) return node.map(text).join('')
    if (isValidElement(node)) return text((node as Element).props.children as ReactNode)
    return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
  }
  function visit(node: ReactNode, path: string): void {
    if (Array.isArray(node)) return node.forEach((child, index) => visit(child, path + '.' + index))
    if (!isValidElement(node)) return
    const element = node as Element
    if (typeof element.type === 'function') {
      let frame = frames.get(path)
      if (!frame || frame.type !== element.type || frame.key !== element.key) {
        frame?.effects.forEach(effect => effect.cleanup?.())
        frame = { type: element.type, key: element.key, values: [], effects: new Map() }
        frames.set(path, frame)
      }
      componentHooks.begin(frame)
      visit((element.type as Function)(element.props), path + '.render')
      return
    }
    elements.push(element)
    visit(element.props.children as ReactNode, path + '.children')
  }
  const view = {
    render() {
      elements = []
      const list = actions.list ?? vi.fn(async () => ({ ok: true, value: { items: [], nextToken: undefined } }))
      const connect = actions.connect ?? vi.fn(async () => ({ ok: true, value: {} }))
      const create = actions.create ?? vi.fn(async () => ({ ok: true, value: {} }))
      visit(createElement(SandboxDetails, {
        panelSessionId: 's1', usePanel: read, manage, list, connect, create, t,
      } as never), 'root')
      frames.forEach(frame => frame.effects.forEach(effect => {
        if (!effect.run) return
        effect.cleanup?.()
        const cleanup = effect.run()
        effect.cleanup = typeof cleanup === 'function' ? cleanup as () => void : undefined
        effect.run = undefined
      }))
      return view
    },
    click(label: string) {
      const button = elements.find(element => element.type === 'button' && text(element.props.children as ReactNode) === label)
      expect(button, label).toBeDefined()
      expect(button!.props.disabled).not.toBe(true)
      const onClick = button!.props.onClick as () => unknown
      onClick()
      view.render()
    },
    change(id: string, value: string) {
      const field = elements.find(element => element.props.id === id)
      expect(field, id).toBeDefined()
      const onChange = field!.props.onChange as (event: { target: { value: string } }) => unknown
      onChange({ target: { value }, currentTarget: { value } })
      view.render()
    },
    value(id: string) { return elements.find(element => element.props.id === id)?.props.value },
    disabled(label: string) { return elements.find(element => element.type === 'button' && text(element.props.children as ReactNode) === label)?.props.disabled === true },
    hasGroup() { return elements.some(element => element.props.role === 'group') },
    hasButton(label: string) { return elements.some(element => element.type === 'button' && text(element.props.children as ReactNode) === label) },
    text() { return elements.filter(element => element.props.role === 'status').map(element => text(element.props.children as ReactNode)).join(' ') },
    content() { return elements.map(element => text(element.props.children as ReactNode)).join(' ') },
    dispose() { frames.forEach(frame => frame.effects.forEach(effect => effect.cleanup?.())) },
  }
  return view.render()
}

const t = (key: E2bSettingsKey) => zh[key]
const snapshot: PanelSnapshot = {
  version: 1, sessionId: 's1', activities: [],
  sandbox: { sandboxId: 'sbx-A', provider: 'aliyun', state: 'running', region: 'cn-shenzhen', templateId: 'base', endAt: '2026-12-19T00:00:00Z' },
}
const run: PanelActivity = { id: 'cmd', tool: 'e2b_run_command', startedAt: 123, status: 'running', sandboxId: 'sbx-A' }

describe('E2B session activity', () => {
  it('filters sandbox pages and manually connects a selected result', async () => {
    const item = { sandboxId: 'sbx-B', templateId: 'base', state: 'running', endAt: '', cpuCount: 2, memoryMB: 4096 }
    const list = vi.fn(async () => ({ ok: true, value: { items: [item], nextToken: undefined } }))
    const connect = vi.fn(async () => ({ ok: true, value: item }))
    const view = renderDetails(() => snapshot, vi.fn(), { list, connect })
    try {
      view.click(t('panel.selectSandbox'))
      await Promise.resolve()
      view.render()
      expect(view.content()).toContain('sbx-B')
      view.change('e2b-project-filter', 'project-a')
      view.click(t('panel.search'))
      await Promise.resolve()
      view.render()
      expect(list).toHaveBeenCalledTimes(2)
      expect(list).toHaveBeenLastCalledWith('s1', { projectId: 'project-a' }, expect.any(AbortSignal))
      view.click(t('panel.connect'))
      await Promise.resolve()
      expect(connect).toHaveBeenCalledWith('s1', 'sbx-B', expect.any(AbortSignal))
    } finally { view.dispose() }
  })

  it('allows creating from the saved preset before a session has a selected sandbox', async () => {
    const create = vi.fn(async () => ({ ok: true, value: { sandboxId: 'sbx-new' } }))
    const empty = { ...snapshot, sandbox: null }
    const view = renderDetails(() => empty, vi.fn(), { create })
    try {
      view.click(t('panel.selectSandbox'))
      await Promise.resolve()
      view.render()
      view.click(t('panel.createFromPreset'))
      await Promise.resolve()
      expect(create).toHaveBeenCalledWith('s1', expect.any(AbortSignal))
    } finally { view.dispose() }
  })

  it('requires confirmation when renewal shortens or the current expiry is unknown', () => {
    const now = Date.parse('2026-12-19T12:00:00Z')
    const expiry = new Date(now + 45 * 60_000).toISOString()
    expect(renewalEstimate('30', expiry, now)).toMatchObject({
      timeoutMs: 30 * 60_000, shortening: true, confirmationRequired: true, expiryUnknown: false,
    })
    expect(renewalEstimate('60', expiry, now)).toMatchObject({ shortening: false, confirmationRequired: false })
    expect(renewalEstimate('30', '', now)).toMatchObject({ valid: true, expiryUnknown: true, confirmationRequired: true })
    expect(renewalEstimate('0', expiry, now).valid).toBe(false)
    expect(renewalEstimate('1441', expiry, now).valid).toBe(true)
    for (const value of ['Infinity', String(Number.MAX_SAFE_INTEGER), '150000000000']) {
      expect(renewalEstimate(value, expiry, now).valid).toBe(false)
    }
  })

  it('requires the shortening confirmation click and cancels without sending a lifecycle write', async () => {
    vi.useFakeTimers()
    const now = Date.parse('2026-12-19T12:00:00Z')
    vi.setSystemTime(now)
    const frame = { ...snapshot, sandbox: { ...snapshot.sandbox!, selectionId: 'selection', endAt: new Date(now + 45 * 60_000).toISOString() } }
    const manage = vi.fn().mockResolvedValue({ ok: true, value: 'ok' })
    const view = renderDetails(() => frame, manage)
    try {
      view.click(t('panel.renewButton'))
      expect(view.content()).toContain(t('panel.endAt'))
      expect(view.content()).toContain(new Date(frame.sandbox.endAt).toLocaleString())
      view.click(t('panel.renewConfirm'))
      expect(manage).not.toHaveBeenCalled()
      expect(view.hasButton(t('panel.confirmShorten'))).toBe(true)
      view.click(t('panel.cancel'))
      expect(view.hasGroup()).toBe(false)
      expect(manage).not.toHaveBeenCalled()
      view.click(t('panel.renewButton'))
      view.click(t('panel.renewConfirm'))
      view.click(t('panel.keepCurrent'))
      expect(view.hasGroup()).toBe(false)
      expect(manage).not.toHaveBeenCalled()
      view.click(t('panel.renewButton'))
      view.click(t('panel.renewConfirm'))
      view.click(t('panel.confirmShorten'))
      expect(manage).toHaveBeenCalledOnce()
      expect(manage).toHaveBeenCalledWith('s1', 'sbx-A', 'selection', 'renew', 30 * 60_000, expect.any(AbortSignal))
      await Promise.resolve()
    } finally { view.dispose(); vi.useRealTimers() }
  })

  it('shows the confirmed server deadline in the renewal success feedback as time passes', async () => {
    vi.useFakeTimers()
    const now = Date.parse('2026-12-19T12:00:00Z')
    vi.setSystemTime(now)
    let frame = { ...snapshot, sandbox: { ...snapshot.sandbox!, selectionId: 'selection', endAt: new Date(now + 10 * 60_000).toISOString() } }
    const response = Promise.withResolvers<{ ok: true, value: 'ok' }>()
    const manage = vi.fn().mockReturnValue(response.promise)
    const view = renderDetails(() => frame, manage)
    try {
      view.click(t('panel.renewButton'))
      view.click(t('panel.renewConfirm'))
      frame = { ...frame, sandbox: { ...frame.sandbox, endAt: new Date(now + 45 * 60_000).toISOString() } }
      response.resolve({ ok: true, value: 'ok' })
      await Promise.resolve()
      view.render()
      expect(view.hasGroup()).toBe(false)
      expect(view.text()).toContain(t('panel.renewed'))
      expect(view.content()).toContain(t('panel.endAt'))
      expect(view.content()).toContain(new Date(frame.sandbox.endAt).toLocaleString())
      expect(view.content()).toContain('45分0秒')
      vi.setSystemTime(now + 1000)
      view.render()
      expect(view.content()).toContain('44分59秒')
    } finally { view.dispose(); vi.useRealTimers() }
  })

  it.each([
    ['denied', 'panel.manageDenied'], ['rejected', 'panel.manageRejected'], ['offline', 'panel.manageOffline'],
  ] as const)('keeps the renewal dialog and shortening confirmation after %s', async (result, key) => {
    vi.useFakeTimers()
    const now = Date.parse('2026-12-19T12:00:00Z')
    vi.setSystemTime(now)
    let frame = { ...snapshot, sandbox: { ...snapshot.sandbox!, selectionId: 'selection', endAt: new Date(now + 45 * 60_000).toISOString() } }
    const manage = vi.fn().mockResolvedValue({ ok: true, value: result })
    const view = renderDetails(() => frame, manage)
    try {
      view.click(t('panel.renewButton'))
      view.change('e2b-renew-minutes', 'custom')
      view.change('e2b-renew-custom', '20')
      view.click(t('panel.renewConfirm'))
      view.click(t('panel.confirmShorten'))
      await Promise.resolve()
      if (result === 'offline') frame = { ...frame, sandbox: { ...frame.sandbox, state: 'unknown' } }
      view.render()
      expect(view.hasGroup()).toBe(true)
      expect(view.hasButton(t('panel.confirmShorten'))).toBe(true)
      expect(view.value('e2b-renew-minutes')).toBe('custom')
      expect(view.value('e2b-renew-custom')).toBe('20')
      expect(view.text()).toContain(t(key))
      expect(manage).toHaveBeenCalledOnce()
      if (result === 'offline') {
        expect(view.disabled(t('panel.confirmShorten'))).toBe(true)
        expect(view.hasButton(t('panel.destroyButton'))).toBe(false)
        expect(view.content()).toContain(t('panel.retrying'))
        expect(view.content()).toContain(new Date(frame.sandbox.endAt).toLocaleString())
        frame = { ...frame, sandbox: { ...frame.sandbox, state: 'running' } }
        view.render()
        expect(view.disabled(t('panel.confirmShorten'))).toBe(false)
        view.click(t('panel.confirmShorten'))
        expect(manage).toHaveBeenCalledTimes(2)
        await Promise.resolve()
      }
    } finally { view.dispose(); vi.useRealTimers() }
  })

  it.each([
    ['remote permission loss', { code: 'remote-access/denied' }, 'panel.manageDenied'],
    ['remote disconnect', { code: 'remote/unavailable' }, 'panel.manageOffline'],
  ] as const)('classifies %s while retaining the renewal dialog', async (_case, error, key) => {
    vi.useFakeTimers()
    const now = Date.parse('2026-12-19T12:00:00Z')
    vi.setSystemTime(now)
    const frame = { ...snapshot, sandbox: { ...snapshot.sandbox!, selectionId: 'selection', endAt: new Date(now + 45 * 60_000).toISOString() } }
    const manage = vi.fn().mockResolvedValue({ ok: false, error })
    const view = renderDetails(() => frame, manage)
    try {
      view.click(t('panel.renewButton'))
      view.click(t('panel.renewConfirm'))
      view.click(t('panel.confirmShorten'))
      await Promise.resolve()
      view.render()
      expect(view.hasGroup()).toBe(true)
      expect(view.text()).toContain(t(key))
    } finally { view.dispose(); vi.useRealTimers() }
  })

  it('uses the panel resume action and shows paused storage and request-wake guidance', async () => {
    let frame = { ...snapshot, sandbox: { ...snapshot.sandbox!, selectionId: 'selection', state: 'paused' } }
    const manage = vi.fn().mockResolvedValue({ ok: true, value: 'ok' })
    const view = renderDetails(() => frame, manage)
    try {
      expect(view.content()).toContain(t('panel.pausedStorage'))
      expect(view.content()).toContain(t('panel.autoResumeHint'))
      expect(view.hasButton(t('panel.resumeButton'))).toBe(true)
      expect(view.hasButton(t('panel.renewButton'))).toBe(true)
      view.click(t('panel.resumeButton'))
      expect(manage).toHaveBeenCalledWith('s1', 'sbx-A', 'selection', 'resume', 0, expect.any(AbortSignal))
      await Promise.resolve()
      frame = { ...frame, sandbox: { ...frame.sandbox, state: 'unknown' } }
      view.render()
      frame = { ...frame, sandbox: { ...frame.sandbox, state: 'running' } }
      view.render().render()
      expect(view.text()).toContain(t('panel.resumed'))
      expect(view.hasButton(t('panel.resumeButton'))).toBe(false)
      frame = { ...frame, sandbox: { ...frame.sandbox, selectionId: 'new-selection' } }
      view.render()
      expect(view.text()).not.toContain(t('panel.resumed'))
    } finally { view.dispose() }
  })

  it('hides empty sessions and shows selected sandbox details without an active timer', () => {
    expect(panelItems(undefined, t)).toEqual([])
    expect(panelItems({ ...snapshot, sandbox: null }, t)).toEqual([])
    const [row] = panelItems(snapshot, t)
    expect(row).toMatchObject({ text: 'sbx-A · 运行中', status: 'inactive', time: '—', action: { kind: 'expand' } })
    expect(row.details?.description?.join(' ')).toContain('cn-shenzhen')
    const id = 'sbx-00000000000000000999999'
    const [paused] = panelItems({ ...snapshot, sandbox: { ...snapshot.sandbox!, state: 'paused', sandboxId: id } }, t)
    expect(paused.text).toBe('sbx-00…99999 · 已暂停')
    expect(paused.details?.title).toBe(id)
    expect(paused.details?.statusText).toBe('已暂停')
    expect(paused.details?.description).not.toContain('已暂停')
    expect(paused.details?.description).toContain(t('panel.pausedStorage'))
    expect(paused.details?.description).toContain(t('panel.autoResumeHint'))
  })

  it('renders a local expiry and preserves sandbox status during a failed operation', () => {
    const failed: PanelActivity = { ...run, status: 'failed' }
    const [row] = panelItems({ ...snapshot, activities: [failed] }, t, 'zh-CN')
    const expiry = new Date(snapshot.sandbox!.endAt).toLocaleString('zh-CN', {
      dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
    })
    expect(row.details?.description).toContain('到期时间: ' + expiry)
    expect(row.details?.description).toContain('运行中')
    expect(row.details?.statusText).toBe('失败')
  })

  it('combines concurrent work in one timed row and ignores previous target results', () => {
    const read = { ...run, id: 'read', tool: 'e2b_read_file' }
    const rows = panelItems({ ...snapshot, activities: [run, read] }, t)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ text: 'sbx-A · 执行命令 · 2 项操作', time: '—', status: 'running' })
    expect(panelItems({ ...snapshot, activities: [{ ...run, status: 'canceled' }, read] }, t)[0].text).toBe('sbx-A · 读取文件')
    const stale: PanelActivity = { ...run, sandboxId: 'old', status: 'failed' }
    expect(panelItems({ ...snapshot, activities: [stale] }, t)).toEqual(panelItems(snapshot, t))
  })

  it('shows server runtime independently of command activity and freezes at a confirmed pause', () => {
    vi.useFakeTimers()
    try {
      const sandbox = { ...snapshot.sandbox!, startedAt: '2026-12-18T23:50:00Z' }
      vi.setSystemTime(new Date('2026-12-18T23:53:12Z'))
      for (const activities of [[], [run], [{ ...run, status: 'failed' as const }]]) {
        expect(panelItems({ ...snapshot, sandbox, activities }, t)[0].time).toBe('3分12秒')
      }
      const paused = { ...sandbox, state: 'paused', pausedAt: new Date().toISOString() }
      vi.advanceTimersByTime(2000)
      expect(panelItems({ ...snapshot, sandbox }, t)[0].time).toBe('3分14秒')
      expect(panelItems({ ...snapshot, sandbox: paused }, t)[0].time).toBe('3分12秒')
      expect(panelItems({ ...snapshot, sandbox: { ...paused, state: 'unknown' } }, t)[0].time).toBe('—')
    } finally { vi.useRealTimers() }
  })

  it('keeps the selected ID first when checking or failing to connect to another sandbox', () => {
    for (const tool of ['e2b_get_sandbox_info', 'e2b_connect_sandbox']) {
      const activity: PanelActivity = { ...run, tool, sandboxId: 'sbx-B', status: 'failed' }
      const [row] = panelItems({ ...snapshot, activities: [activity] }, t)
      expect(row.text).toMatch(/^sbx-A · .*sbx-B/)
      expect(row.details?.title).toBe('sbx-A')
    }
  })

  it('distinguishes duplicate uploads, failed commands, and canceled creation before a selection', () => {
    const upload: PanelActivity = { ...run, tool: 'e2b_upload_workspace', status: 'done', outcome: 'duplicates', endedAt: 500 }
    const [row] = panelItems({ ...snapshot, activities: [upload] }, t)
    expect(row.text).toContain('发现重复文件')
    expect(row.details?.usage?.durationMs).toBe(377)
    expect(panelItems({ ...snapshot, activities: [{ ...run, status: 'failed' }] }, t)[0].text).toContain('失败')
    expect(panelToolLabel('e2b_renew_sandbox', t)).toBe('续期沙箱')
    const create: PanelActivity = { ...run, tool: 'e2b_create_sandbox', sandboxId: undefined, status: 'canceled' }
    expect(panelItems({ ...snapshot, sandbox: null, activities: [create] }, t)[0].text).toBe('创建沙箱 · 已取消')
    expect(panelToolLabel('unrecognized secret', t)).toBe('E2B 操作')
  })

  it('shows live upload byte and stage details without changing other activity rows', () => {
    const upload: PanelActivity = {
      id: 'upload', tool: 'e2b_upload_workspace', startedAt: 100, status: 'running', sandboxId: 'sbx-A',
      upload: { stage: 'chunks', confirmedBytes: 8 * 1024 * 1024, uploaded: 0, failed: 0, canceled: 0, cleanupFailed: 0,
        cancelRequested: true, fileIndex: 1, fileCount: 2, fileBytes: 40 * 1024 * 1024, fileConfirmedBytes: 8 * 1024 * 1024 },
    }
    const view = renderDetails(() => ({ ...snapshot, activities: [upload] }), vi.fn())
    expect(view.content()).toContain('正在传输文件分块')
    expect(view.content()).toContain('文件 1 / 2 · 已确认 8 MiB / 40 MiB')
    expect(view.content()).toContain('累计已确认: 8 MiB')
    expect(view.content()).toContain('已完成文件: 0 / 2')
    expect(view.content()).toContain('已收到停止请求')
    expect(panelItems({ ...snapshot, activities: [upload] }, t)[0].text).toContain('上传工作区')
    view.dispose()
  })

  it('shows upload terminal status and counts, including a stop request that arrived after completion', () => {
    const stoppedLate: PanelActivity = {
      id: 'upload-done', tool: 'e2b_upload_workspace', startedAt: 100, endedAt: 400, status: 'done', sandboxId: 'sbx-A',
      upload: { stage: 'replace', confirmedBytes: 40 * 1024 * 1024, uploaded: 1, failed: 0, canceled: 0, cleanupFailed: 0,
        cancelRequested: true, fileIndex: 1, fileCount: 1, fileBytes: 40 * 1024 * 1024, fileConfirmedBytes: 40 * 1024 * 1024 },
    }
    const [doneRow] = panelItems({ ...snapshot, activities: [stoppedLate] }, t)
    expect(doneRow.text).toContain('停止请求生效前上传已完成')
    expect(doneRow.status).toBe('done')
    const doneView = renderDetails(() => ({ ...snapshot, activities: [stoppedLate] }), vi.fn())
    expect(doneView.content()).toContain('上传结果')
    expect(doneView.content()).toContain('停止请求生效前上传已完成')
    expect(doneView.content()).toContain('累计已确认: 40 MiB')
    doneView.dispose()

    const completed: PanelActivity = { ...stoppedLate, id: 'upload-completed', upload: { ...stoppedLate.upload!, cancelRequested: false } }
    const completedView = renderDetails(() => ({ ...snapshot, activities: [completed] }), vi.fn())
    expect(completedView.content()).toContain('已完成')
    completedView.dispose()

    const duplicate: PanelActivity = { ...completed, id: 'upload-duplicate', outcome: 'duplicates', upload: { ...completed.upload!, cancelRequested: true } }
    const duplicateView = renderDetails(() => ({ ...snapshot, activities: [duplicate] }), vi.fn())
    expect(duplicateView.content()).toContain('发现重复文件')
    expect(duplicateView.content()).toContain('已收到停止请求')
    expect(panelItems({ ...snapshot, activities: [duplicate] }, t)[0].text).toContain('发现重复文件')
    duplicateView.dispose()

    const failed: PanelActivity = { ...stoppedLate, id: 'upload-failed', status: 'failed', upload: { ...stoppedLate.upload!,
      stage: 'cleanup', failed: 1, canceled: 1, cleanupFailed: 1, failureStage: 'verify', cancelRequested: false, fileConfirmedBytes: 8 * 1024 * 1024 } }
    const [failedRow] = panelItems({ ...snapshot, activities: [failed] }, t)
    expect(failedRow.text).toContain('上传未完成')
    expect(failedRow.status).toBe('failed')
    const failedView = renderDetails(() => ({ ...snapshot, activities: [failed] }), vi.fn())
    expect(failedView.content()).toContain('上传未完成')
    expect(failedView.content()).toContain('失败文件: 1')
    expect(failedView.content()).toContain('已取消文件: 1')
    expect(failedView.content()).toContain('清理失败项: 1')
    expect(failedView.content()).toContain('中止阶段: 正在校验文件大小和校验和')
    failedView.dispose()

    const canceled: PanelActivity = { ...failed, id: 'upload-canceled', status: 'canceled', upload: { ...failed.upload!, stage: 'chunks', failureStage: undefined } }
    expect(panelItems({ ...snapshot, activities: [canceled] }, t)[0].text).toContain('上传已取消')
    const canceledView = renderDetails(() => ({ ...snapshot, activities: [canceled] }), vi.fn())
    expect(canceledView.content()).toContain('上传已取消')
    expect(canceledView.content()).toContain('中止阶段: 正在传输文件分块')
    canceledView.dispose()

    const scanFailed: PanelActivity = { ...failed, id: 'upload-scan-failed', upload: { ...failed.upload!,
      stage: 'scan', failureStage: undefined, failed: 1, canceled: 0, cleanupFailed: 0 } }
    const scanFailedView = renderDetails(() => ({ ...snapshot, activities: [scanFailed] }), vi.fn())
    expect(scanFailedView.content()).toContain('中止阶段: 正在扫描工作区')
    scanFailedView.dispose()
  })

  it('registers a native group and matching island glyph, updates locale and detaches observers', () => {
    let activity!: SessionPanelActivity
    const unsubscribe = vi.fn()
    const subscribe = () => unsubscribe
    const icon = vi.fn()
    let revision = 0
    const ctx = {
      inject: (_keys: string[], load: Function) => load(ctx),
      effect: (start: Function) => start(),
      locale: { getSnapshot: () => ({ revision }), bind: () => (key: E2bSettingsKey) => (revision ? en : zh)[key], subscribe },
      slots: { inject: (_key: string, start: Function) => start(), register: icon },
      sessionPanelActivities: { register: (item: SessionPanelActivity) => { activity = item } },
    }
    registerPanel(ctx as never, () => ({ getSnapshot: () => snapshot, subscribe }))
    expect(activity.showOnIsland).toBe(true)
    expect(activity.title()).toBe('E2B 沙箱')
    expect(icon).toHaveBeenCalledWith({ name: 'conversation.session.panel.activity.icon', key: activity.id }, expect.any(Function))
    expect(activity.observe('s2' as never).getSnapshot()).toEqual([])
    const source = activity.observe('s1' as never)
    const off = source.subscribe(vi.fn())
    const first = source.getSnapshot()
    expect(source.getSnapshot()).toBe(first)
    revision++
    expect(source.getSnapshot()[0].text).toContain('Running')
    off()
    expect(unsubscribe).toHaveBeenCalledTimes(2)
  })
})
