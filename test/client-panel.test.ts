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
function renderDetails(read: () => PanelSnapshot, manage: Function, files = {}) {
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
      visit(createElement(SandboxDetails, {
        panelSessionId: 's1', usePanel: read, manage, t, ...files,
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
    selectPath(path: string) {
      const field = elements.find(element => element.props['aria-label'] === path)
      expect(field, path).toBeDefined()
      const change = field!.props.onChange as (event: { target: { checked: boolean } }) => void
      change({ target: { checked: true } })
      view.render()
    },
    change(id: string, value: string) {
      const field = elements.find(element => element.props.id === id)
      expect(field, id).toBeDefined()
      const onChange = field!.props.onChange as (event: { target: { value: string } }) => unknown
      onChange({ target: { value } })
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


describe('file operations from sandbox activity details', () => {
  const frame = { ...snapshot, sandbox: { ...snapshot.sandbox!, selectionId: 'selection' } }
  function panel() {
    const entries = ['a', 'b', 'c'].map(name => ({ name, path: name, size: 1, permissions: 'rw', kind: 'file' }))
    const api = {
      browseFiles: vi.fn().mockResolvedValue({ ok: true, value: { status: 'ok', path: '', entries } }),
      watchFiles: vi.fn(async function* () { yield 'disconnected' }),
      changeFile: vi.fn().mockResolvedValue({ ok: true, value: { status: 'ok', message: 'a' } }),
      previewFile: vi.fn().mockResolvedValue({ ok: true, value: { kind: 'text', content: 'report sample' } }),
      compareFiles: vi.fn().mockResolvedValue({ ok: true, value: {
        workspace: '/my-project', scanId: 'scan', items: entries.map(entry => ({ path: entry.path, status: 'new' })),
      } }),
      downloadFile: vi.fn().mockResolvedValueOnce({ ok: true, value: { status: 'downloaded', targetPath: 'a', bytes: 1 } }),
    }
    const view = renderDetails(() => frame, vi.fn(), api)
    view.click(t('panel.files'))
    return { view, api }
  }

  it('recovers from watch loss and confirms the full path before deleting', async () => {
    const { view, api } = panel()
    try {
      await vi.waitFor(() => expect(view.render().content()).toContain(t('file.disconnected')))
      view.click(t('panel.fileRefresh'))
      await vi.waitFor(() => expect(view.render().hasButton('a')).toBe(true))
      expect(api.browseFiles).toHaveBeenCalledTimes(2)
      view.click('a')
      view.click(t('file.preview'))
      await vi.waitFor(() => expect(view.render().content()).toContain('report sample'))
      view.click(t('file.delete'))
      expect(view.content()).toContain('/home/user/workspace/a')
      expect(api.changeFile).not.toHaveBeenCalled()
      view.click(t('file.confirmDelete'))
      expect(api.changeFile).toHaveBeenCalledWith('s1', 'sbx-A', 'selection', {
        action: 'delete', path: 'a', value: '/home/user/workspace/a',
      }, expect.any(AbortSignal))
    } finally { view.dispose() }
  })

  it.each(['failure', 'cancel'])('shows completed and unfinished selections on %s', async reason => {
    const { view, api } = panel()
    try {
      await vi.waitFor(() => expect(view.render().hasButton('a')).toBe(true))
      for (const path of ['a', 'b', 'c']) view.selectPath(path)
      expect(view.disabled(t('file.rename'))).toBe(true)
      view.click(t('file.return'))
      await vi.waitFor(() => expect(view.render().content()).toContain('/my-project'))
      expect(api.downloadFile).not.toHaveBeenCalled()
      if (reason === 'cancel') {
        api.downloadFile.mockImplementationOnce((...args) => new Promise((_resolve, reject) => {
          args.at(-1).addEventListener('abort', () => reject(new Error('cancelled')))
        }))
      } else api.downloadFile.mockResolvedValueOnce({ ok: true, value: { status: 'failed', message: 'compare again' } })
      view.click(t('file.confirm') + ' (3)')
      await vi.waitFor(() => expect(api.downloadFile).toHaveBeenCalledTimes(2))
      if (reason === 'cancel') view.render().click(t('panel.cancel'))
      await vi.waitFor(() => expect(view.render().content()).toContain(t('file.unfinished') + ' · b'))
      expect(view.content()).toContain(t('panel.done') + ' · a')
      expect(view.content()).toContain(t('file.unfinished') + ' · c')
      expect(api.downloadFile).toHaveBeenCalledWith('s1', 'sbx-A', 'selection', 'a', 'a', 'scan', expect.any(AbortSignal))
      expect(api.downloadFile).toHaveBeenCalledTimes(2)
    } finally { view.dispose() }
  })
})
