/** Browser half for the E2B settings page shipped by the same npm package. */

import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-store'
import type { Context } from '@deepseek-ai/cordis'
import { E2bSettingsCard } from './settings-card.tsx'
import type { E2bSettingsKey } from './locales.ts'
import { en, zh } from './locales.ts'
import { E2bSettingsController } from './settings-controller.ts'
import type { E2bConfigView } from './settings-controller.ts'
import { panelDescriptors } from '../panel-wire.js'
import { filesDescriptors } from '../files-wire.js'
import { ptyDescriptors } from '../pty-wire.js'
import { registerPanel, type SnapshotRemote } from './session-panel.js'
import { panelSource } from './panel-source.js'
import { PLUGIN_ID } from '../plugin-id.js'

export const NS = 'settings.e2bSandbox'
export const inject = ['slots', 'locale', 'remote', 'remote.credentials', 'configForms']

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Copy for the E2B settings page. */
    'settings.e2bSandbox': E2bSettingsKey
  }
}

/** Register the E2B settings card after Agent presets for an active Host configuration. */
export function apply(ctx: Context): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), `${PLUGIN_ID}: dictionaries`)
  // Let the panel own its Remote mount and subscriptions in Web profiles.
  ctx.inject(['sessionPanelActivities'], async scope => {
    await scope.remote.$mount({ package: PLUGIN_ID, descriptors: [...panelDescriptors, ...filesDescriptors, ...ptyDescriptors] })
    scope.inject(['remote.e2bSandboxPanel', 'remote.e2bSandboxFiles', 'remote.e2bSandboxPty'], client => {
      registerPanel(client, id => panelSource(client.remote.e2bSandboxPanel, id), {
        pty: client.remote.e2bSandboxPty,
        snapshots: client.get('remote.e2bSandboxSnapshots') as SnapshotRemote | undefined,
      })
    })
  })
  const config = ctx.configForms.get<E2bConfigView>(PLUGIN_ID)
  const controller = new E2bSettingsController(ctx, config)
  ctx.effect(() => () => { controller.dispose() }, `${PLUGIN_ID}: form subscriptions`)
  ctx.effect(() => ctx.configForms.whileServed([PLUGIN_ID], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: PLUGIN_ID, order: 21, label: () => t('title'), locale: NS, inject: () => controller.inject(),
  }, E2bSettingsCard))), `${PLUGIN_ID}: settings page`)
}
