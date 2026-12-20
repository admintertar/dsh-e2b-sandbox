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
import type { CodeRemote } from '../code-interpreter/wire.js'
import type { CodeSnapshot } from '../code-interpreter/types.js'
import { codeSource } from './code-source.js'

export { panelItems, panelToolLabel, type PanelTranslate } from './panel-projection.js'

function PanelActivityIcon() {
  return createElement(IconTerminalOutlineRegular, { size: 16 })
}

/** Register the E2B activity group and its Session Island icon. */
export function registerPanel(
  ctx: Context,
  observe: (sessionId: string) => ObservableSnapshot<PanelSnapshot | undefined>,
  code: CodeRemote,
): void {
  const t = ctx.locale.bind('settings.e2bSandbox')
  const sources = new Map<string, ObservableSnapshot<PanelSnapshot | undefined>>()
  const codeSources = new Map<string, ObservableSnapshot<CodeSnapshot | undefined>>()
  const inject = (id: string): PanelFace => ({
    keyedHooks: { panel: key => sources.get(key) },
    keyedCode: { panel: key => codeSources.get(key) },
    code,
    panelSessionId: id,
    manage: (...args) => ctx.remote.e2bSandboxPanel.manage(...args),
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
            const codeSnapshot = codeSource(code, String(sessionId))
            codeSources.set(String(sessionId), codeSnapshot)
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
            const offCode = codeSnapshot.subscribe(listener)
            syncTimer()
            const offLocale = ctx.locale.subscribe(listener)
            return () => {
              clearInterval(timer)
              sources.delete(String(sessionId))
              codeSources.delete(String(sessionId))
              offSource()
              offCode()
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
