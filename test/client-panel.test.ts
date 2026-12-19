import { describe, expect, it, vi } from 'vitest'
import type { PanelSnapshot, PanelActivity } from '../src/panel.js'
import { zh, en, type E2bSettingsKey } from '../src/client/locales.ts'
import { panelItems, panelToolLabel, registerPanel } from '../src/client/session-panel.ts'
import type { SessionPanelActivity } from '@deepseek-ai/dsh-client-ui-session-panel/client'

vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => ({ IconTerminalOutlineRegular: () => null }))

const t = (key: E2bSettingsKey) => zh[key]
const snapshot: PanelSnapshot = {
  version: 1, sessionId: 's1', activities: [],
  sandbox: { sandboxId: 'sbx-A', provider: 'aliyun', state: 'running', region: 'cn-shenzhen', templateId: 'base', endAt: '2026-12-19T00:00:00Z' },
}
const run: PanelActivity = { id: 'cmd', tool: 'e2b_run_command', startedAt: 123, status: 'running', sandboxId: 'sbx-A' }

describe('E2B session activity', () => {
  it('shows acknowledged bytes and distinguishes upload phases', () => {
    const upload = { confirmed: 24 * 1024 ** 2, total: 40 * 1024 ** 2, chunk: 3 }
    for (const phase of ['transfer', 'merge', 'verify', 'commit'] as const) {
      const activity = { ...run, tool: 'e2b_upload_workspace', upload: { ...upload, phase } }
      const [row] = panelItems({ ...snapshot, activities: [activity] }, t)
      expect(row.text).toContain(phase === 'transfer' ? '24 / 40 MiB · 60%' : zh[`panel.${phase}`])
    }
  })

  it('hides empty sessions and shows selected sandbox details without an active timer', () => {
    expect(panelItems(undefined, t)).toEqual([])
    expect(panelItems({ ...snapshot, sandbox: null }, t)).toEqual([])
    const [row] = panelItems(snapshot, t)
    expect(row).toMatchObject({ text: 'sbx-A · 运行中', status: 'inactive', time: '—', action: { kind: 'expand' } })
    expect(row.details?.description?.join(' ')).toContain('cn-shenzhen')
    expect(row.details?.description?.join(' ')).not.toContain('secret-key')
    const id = 'sbx-00000000000000000999999'
    const [paused] = panelItems({ ...snapshot, sandbox: { ...snapshot.sandbox!, state: 'paused', sandboxId: id } }, t)
    expect(paused.text).toBe('sbx-00…99999 · 已暂停')
    expect(paused.details?.title).toBe(id)
    expect(paused.details?.statusText).toBe('已暂停')
    expect(paused.details?.description).not.toContain('已暂停')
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

  it('projects the selected public endpoint values and expired status', () => {
    const endpoint = {
      ...snapshot,
      sandbox: { ...snapshot.sandbox!, apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com', domain: 'cn-shenzhen.sandbox.aliyuncs.com' },
    }
    const [aliyun] = panelItems(endpoint, t)
    expect(aliyun.details?.description).toContain('API URL: https://api.cn-shenzhen.sandbox.aliyuncs.com')
    expect(aliyun.details?.description).toContain('Sandbox 域名: cn-shenzhen.sandbox.aliyuncs.com')
    const custom = {
      ...endpoint,
      sandbox: { ...endpoint.sandbox!, apiUrl: 'https://gateway.custom.example/e2b', domain: 'custom.example', provider: 'custom', state: 'expired' },
    }
    const [expired] = panelItems(custom, t)
    expect(expired.text).toContain('已过期')
    expect(expired.details?.description).toContain('API URL: https://gateway.custom.example/e2b')
    expect(expired.details?.description).toContain('Sandbox 域名: custom.example')
    const [fullExpired] = panelItems({ ...custom, sandbox: { ...custom.sandbox!, state: 'expired', endAt: '2025-01-01T00:00:00Z' } }, t)
    expect(fullExpired.text).toContain('已过期')
    expect(fullExpired.details?.description).toContain('到期时间: ' + new Date('2025-01-01T00:00:00Z').toLocaleString(undefined, {
      dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
    }))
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
    const create: PanelActivity = { ...run, tool: 'e2b_create_sandbox', sandboxId: undefined, status: 'canceled' }
    expect(panelItems({ ...snapshot, sandbox: null, activities: [create] }, t)[0].text).toBe('创建沙箱 · 已取消')
    expect(panelToolLabel('unrecognized secret', t)).toBe('E2B 操作')
  })

  it('registers a native group and matching island glyph, updates locale and detaches observers', () => {
    let activity!: SessionPanelActivity
    const unsubscribe = vi.fn()
    const subscribe = () => unsubscribe
    const icon = vi.fn()
    const serviceFaces: unknown[] = []
    const commands = { output: vi.fn(), stop: vi.fn() }
    const pty = { list: vi.fn() }
    const snapshots = { observe: vi.fn() }
    const panelRemote = { manage: vi.fn(), ...commands }
    let revision = 0
    const ctx = {
      inject: (_keys: string[], load: Function) => load(ctx),
      effect: (start: Function) => start(),
      locale: { getSnapshot: () => ({ revision }), bind: () => (key: E2bSettingsKey) => (revision ? en : zh)[key], subscribe },
      remote: { e2bSandboxPanel: panelRemote },
      get: (name: string) => name === 'remote.e2bSandboxSnapshots' ? snapshots : undefined,
      slots: { inject: (_key: string, start: Function) => start(), register: (slot: unknown, component: unknown) => {
        icon(slot, component)
        if ((slot as { name?: string }).name === 'conversation.session.panel.activity.item.content') {
          const descriptor = slot as { inject: (id: string) => unknown }
          serviceFaces.push(descriptor.inject('s1'))
        }
      } },
      sessionPanelActivities: { register: (item: SessionPanelActivity) => { activity = item } },
    }
    registerPanel(ctx as never, () => ({ getSnapshot: () => snapshot, subscribe }), { pty: pty as never, snapshots })
    expect(serviceFaces[0]).toMatchObject({ pty, snapshots })
    const face = serviceFaces[0] as { commands: typeof commands; manage: typeof panelRemote.manage }
    expect(face.commands.output).toBeTypeOf('function')
    expect(face.commands.stop).toBeTypeOf('function')
    const signal = AbortSignal.timeout(100)
    face.manage('s1', 'sbx-A', 'selection', 'pause', signal)
    face.commands.output('s1', 'sbx-A', 'selection', signal)
    face.commands.stop('s1', 'sbx-A', 'selection', 'command', signal)
    expect(panelRemote.manage).toHaveBeenCalledWith('s1', 'sbx-A', 'selection', 'pause', signal)
    expect(commands.output).toHaveBeenCalledWith('s1', 'sbx-A', 'selection', signal)
    expect(commands.stop).toHaveBeenCalledWith('s1', 'sbx-A', 'selection', 'command', signal)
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
