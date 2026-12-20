/** Register sandbox status and tool activity in the DSH Session panel. */
import type { Context } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionPanelActivityItem } from '@deepseek-ai/dsh-client-ui-session-panel/client'
import { IconTerminalOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelSnapshot } from '../panel-types.js'
import { createElement } from 'react'
import { SandboxDetails, SandboxStatus, type PanelFace } from './panel-details.tsx'
import { panelItems } from './panel-projection.js'
import { PLUGIN_ID } from '../plugin-id.js'

export { panelItems, panelToolLabel, type PanelTranslate } from './panel-projection.js'

function PanelActivityIcon() {
  return createElement(IconTerminalOutlineRegular, { size: 16 })
}

/** Register the E2B activity group and its Session Island icon. */
export function registerPanel(
  ctx: Context,
  observe: (sessionId: string) => ObservableSnapshot<PanelSnapshot | undefined>,
): void {
  const t = ctx.locale.bind('settings.e2bSandbox')
  const sources = new Map<string, ObservableSnapshot<PanelSnapshot | undefined>>()
  const inject = (id: string): PanelFace => ({
    keyedHooks: { panel: key => sources.get(key) },
    panelSessionId: id,
    manage: (...args) => ctx.remote.e2bSandboxPanel.manage(...args),
    list: (...args) => ctx.remote.e2bSandboxPanel.list(...args),
    connect: (...args) => ctx.remote.e2bSandboxPanel.connect(...args),
    create: (...args) => ctx.remote.e2bSandboxPanel.create(...args),
    taskRemote: {
      list: (...args) => ctx.remote.e2bSandboxTasks.list(...args),
      manage: (...args) => ctx.remote.e2bSandboxTasks.manage(...args),
      watch: (...args) => ctx.remote.e2bSandboxTasks.watch(...args),
    },
    taskLocale: () => ctx.locale.getSnapshot().active.startsWith('zh') ? 'zh' : 'en',
    snapshots: {
      snapshots: (...args) => ctx.remote.e2bSandboxPanel.snapshots(...args),
      createSnapshot: (...args) => ctx.remote.e2bSandboxPanel.createSnapshot(...args),
      createSnapshotCopies: (...args) => ctx.remote.e2bSandboxPanel.createSnapshotCopies(...args),
      deleteSnapshot: (...args) => ctx.remote.e2bSandboxPanel.deleteSnapshot(...args),
      selectSnapshotCopy: (...args) => ctx.remote.e2bSandboxPanel.selectSnapshotCopy(...args),
    },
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
