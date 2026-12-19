/** E2B sandbox status and tool activity presentation for the DSH Session panel. */
import type { Context } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionPanelActivityItem } from '@deepseek-ai/dsh-client-ui-session-panel/client'
import { IconTerminalOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelActivity, PanelSnapshot } from '../panel.js'
import type { FilesRemote } from '../files-wire.js'
import type { E2bSettingsKey } from './locales.ts'
import { createElement } from 'react'
import { duration as formatDuration, SandboxDetails, SandboxStatus, type PanelFace } from './panel-details.tsx'
import { PLUGIN_ID } from '../plugin-id.js'
import type { PtyRemote } from '../pty-wire.js'

/** Optional snapshot service forwarded by the shared panel entry point. */
export type SnapshotRemote = object

export interface PanelServices {
  pty?: PtyRemote
  snapshots?: SnapshotRemote
}

/** Translation function used by the pure panel projection. */
export type PanelTranslate = (key: E2bSettingsKey) => string

const TOOL_LABELS: Record<string, E2bSettingsKey> = {
  e2b_create_sandbox: 'panel.create',
  e2b_connect_sandbox: 'panel.connect',
  e2b_list_sandboxes: 'panel.list',
  e2b_get_sandbox_info: 'panel.info',
  e2b_pause_sandbox: 'panel.pause',
  e2b_resume_sandbox: 'panel.resume',
  e2b_destroy_sandbox: 'panel.destroy',
  e2b_run_command: 'panel.run',
  e2b_read_file: 'panel.read',
  e2b_write_file: 'panel.write',
  e2b_upload_workspace: 'panel.upload',
}

const STATUS_LABELS: Record<PanelActivity['status'], E2bSettingsKey> = {
  running: 'panel.running',
  done: 'panel.done',
  failed: 'panel.failed',
  canceled: 'panel.canceled',
}

/** Translate a known E2B tool name without exposing command arguments or file contents. */
export function panelToolLabel(tool: string, t: PanelTranslate): string {
  const key = Object.hasOwn(TOOL_LABELS, tool) ? TOOL_LABELS[tool] : undefined
  return t(key ?? 'panel.other')
}

function shortId(id: string) {
  return id.length > 14 ? id.slice(0, 6) + '…' + id.slice(-5) : id
}

/** Only one row per Session. Host expires the transient result after four seconds. */
export function panelItems(snapshot: PanelSnapshot | undefined, t: PanelTranslate, locale?: string): readonly SessionPanelActivityItem[] {
  if (!snapshot) return []
  const { sandbox, activities } = snapshot
  const visible = activities.filter(item => !sandbox || !item.sandboxId || item.sandboxId === sandbox.sandboxId
    || item.tool === 'e2b_connect_sandbox' || item.tool === 'e2b_get_sandbox_info')
  const running = visible.filter(item => item.status === 'running')
  const active = running.find(item => item.sandboxId === sandbox?.sandboxId) ?? running[0]
  const activity = active ?? visible[0]
  if (!activity && !sandbox) return []

  const state = t(sandbox?.state === 'running' ? 'panel.running' : sandbox?.state === 'paused' ? 'panel.paused'
    : sandbox?.state === 'expired' ? 'panel.expired' : 'panel.unknown')
  const statusText = activity ? t(STATUS_LABELS[activity.status]) : state
  const description: string[] = []
  if (sandbox) {
    if (state !== statusText) description.push(state)
    description.push(t(sandbox.provider === 'aliyun' ? 'aliyun' : 'custom'))
    if (sandbox.apiUrl) description.push(t('apiUrl') + ': ' + sandbox.apiUrl)
    if (sandbox.domain) description.push(t('domain') + ': ' + sandbox.domain)
    if (sandbox.templateId) description.push(t('template') + ': ' + sandbox.templateId)
    if (sandbox.state !== 'paused' && Number.isFinite(Date.parse(sandbox.endAt))) {
      const expiry = new Date(sandbox.endAt)
      const local = expiry.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })
      description.push(t('panel.endAt') + ': ' + local)
    }
    if (sandbox.region) description.push(t('panel.region') + ': ' + sandbox.region)
  }
  let label = state
  if (activity) {
    label = panelToolLabel(activity.tool, t)
    if (activity.upload) {
      const { phase, confirmed, total } = activity.upload
      if (phase === 'transfer') {
        const percent = total ? Math.floor(100 * confirmed / total) : 0
        const size = total < 1024 ** 2 ? confirmed + ' / ' + total + ' B'
          : Number((confirmed / 1024 ** 2).toFixed(2)) + ' / ' + Number((total / 1024 ** 2).toFixed(2)) + ' MiB'
        label += ' · ' + size + ' · ' + percent + '%'
      } else label += ' · ' + t(`panel.${phase}`)
    }
    if (activity.outcome === 'duplicates') label = t('panel.duplicates')
    else if (running.length > 1) label += ' · ' + running.length + ' ' + t('panel.operations')
    else if (!active) label += ' · ' + statusText
    if (activity.sandboxId && activity.sandboxId !== sandbox?.sandboxId) {
      description.push(t('panel.target') + ': ' + activity.sandboxId)
    }
  }
  // A lookup or unsuccessful connection to B leaves A selected. Show B in details.
  const target = sandbox?.sandboxId ?? activity?.sandboxId
  if (sandbox && activity?.sandboxId && activity.sandboxId !== sandbox.sandboxId) {
    label += ' (' + shortId(activity.sandboxId) + ')'
  }
  const startedAt = Date.parse(sandbox?.startedAt ?? '')
  const stoppedAt = sandbox?.state === 'paused' ? Date.parse(sandbox.pausedAt ?? '') : NaN
  const elapsed = (sandbox?.state === 'running' ? Date.now() : stoppedAt) - startedAt
  const duration = activity?.endedAt === undefined ? undefined : Math.max(0, activity.endedAt - activity.startedAt)
  return [{
    id: 'current',
    status: activity?.status ?? 'inactive',
    text: target ? shortId(target) + ' · ' + label : label,
    time: sandbox ? formatDuration(elapsed, t) : null,
    action: sandbox ? { kind: 'expand' } : undefined,
    details: {
      title: sandbox?.sandboxId ?? target ?? label,
      statusText,
      description,
      usage: duration === undefined ? undefined : { durationMs: duration },
    },
  }]
}

function PanelActivityIcon() {
  return createElement(IconTerminalOutlineRegular, { size: 16 })
}

/** Register the E2B activity group and its Session Island icon. */
export function registerPanel(
  ctx: Context,
  observe: (sessionId: string) => ObservableSnapshot<PanelSnapshot | undefined>,
  services: PanelServices = {},
): void {
  const t = ctx.locale.bind('settings.e2bSandbox')
  const sources = new Map<string, ObservableSnapshot<PanelSnapshot | undefined>>()
  const commands: PanelFace['commands'] = {
    output: (...args) => ctx.remote.e2bSandboxPanel.output(...args),
    stop: (...args) => ctx.remote.e2bSandboxPanel.stop(...args),
  }
  const background: PanelFace['background'] = {
    tasks: (...args) => ctx.remote.e2bSandboxPanel.tasks(...args),
    input: (...args) => ctx.remote.e2bSandboxPanel.input(...args),
    stopTask: (...args) => ctx.remote.e2bSandboxPanel.stopTask(...args),
  }
  const files: PanelFace['files'] = ctx.remote?.e2bSandboxFiles
  const inject = (id: string): PanelFace => ({
    commands,
    background,
    files,
    keyedHooks: { panel: key => sources.get(key) },
    panelSessionId: id,
    manage: (...args) => ctx.remote.e2bSandboxPanel.manage(...args),
    ...services,
  })
  ctx.slots.inject('conversation.session.panel.activity.item.status', () => ctx.slots.register({
    name: 'conversation.session.panel.activity.item.status', key: 'e2b-sandbox', inject,
  }, SandboxStatus))
  ctx.slots.inject('conversation.session.panel.activity.item.content', () => ctx.slots.register({
    name: 'conversation.session.panel.activity.item.content', key: 'e2b-sandbox', locale: 'settings.e2bSandbox', inject,
  }, SandboxDetails))
  ctx.inject(['sessionPanelActivities'], scope => {
    scope.effect(() => scope.sessionPanelActivities.register({
      id: 'e2b-sandbox',
      order: 350,
      title: () => t('title'),
      showOnIsland: true,
      observe: sessionId => {
        const source = observe(String(sessionId))
        let cachedSource: PanelSnapshot | undefined
        let cachedLocale = -1
        let cached: readonly SessionPanelActivityItem[] = []
        const read = (): readonly SessionPanelActivityItem[] => {
          const next = source.getSnapshot()
          const { revision: localeRevision, active } = ctx.locale.getSnapshot()
          if (next !== cachedSource || localeRevision !== cachedLocale) {
            cachedSource = next
            cachedLocale = localeRevision
            cached = next?.sessionId === String(sessionId) ? panelItems(next, t, active) : []
          }
          return cached
        }
        return {
          getSnapshot: read,
          subscribe: listener => {
            sources.set(String(sessionId), source)
            let timer: ReturnType<typeof setInterval> | undefined
            function syncTimer() {
              const frame = source.getSnapshot()
              const ticking = frame?.sandbox?.state === 'running' && !!frame.sandbox.startedAt
              if (ticking && !timer) timer = setInterval(() => {
                cachedLocale = -1
                listener()
              }, 1000)
              if (!ticking) {
                clearInterval(timer)
                timer = undefined
              }
            }
            const offSource = source.subscribe(() => { syncTimer(); listener() })
            syncTimer()
            const offLocale = ctx.locale.subscribe(listener)
            return () => {
              clearInterval(timer)
              sources.delete(String(sessionId))
              offSource()
              offLocale()
            }
          },
        }
      },
    }), PLUGIN_ID + ': session panel activity')
  })
  ctx.slots.inject(
    'conversation.session.panel.activity.icon',
    () => ctx.slots.register({
      name: 'conversation.session.panel.activity.icon',
      key: 'e2b-sandbox',
    }, PanelActivityIcon),
  )
}
