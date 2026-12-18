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
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'e2b-sandbox: dictionaries')
  const config = ctx.configForms.get<E2bConfigView>('e2b-sandbox')
  const controller = new E2bSettingsController(ctx, config)
  ctx.effect(() => () => { controller.dispose() }, 'e2b-sandbox: form subscriptions')
  ctx.effect(() => ctx.configForms.whileServed(['e2b-sandbox'], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'e2b-sandbox', order: 21, label: () => t('title'), locale: NS, inject: () => controller.inject(),
  }, E2bSettingsCard))), 'e2b-sandbox: settings page')
}
