import { expect, it, vi } from 'vitest'
import type { SettingsFormScope } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { E2bSettingsController, type E2bConfigView } from '../src/client/settings-controller.ts'

// Use DSH's revision-fenced form model without loading browser-only controls.
vi.mock('@deepseek-ai/dsh-client-store', () => ({
  createSnapshotStore: (value: unknown) => ({ getSnapshot: () => value, set: (next: unknown) => { value = next } }),
}))
vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () =>
  import('../node_modules/@deepseek-ai/dsh-client-ui-primitives/src/client/settings-form/form-model.ts'))

function settingsFixture() {
  const keys = new Map([['custom_e2b_api_key', 'custom'], ['DSH_E2B_CUSTOM_API_KEY', 'older']])
  const credentials = {
    describe: async (refs: string[]) => ({
      ok: true, value: Object.fromEntries(refs.map(ref => [ref, { configured: keys.has(ref), writable: true }])),
    }),
    set: async (ref: string, secret: string) => { keys.set(ref, secret); return { ok: true } },
    unset: async (ref: string) => { keys.delete(ref); return { ok: true } },
  }
  let revision = 0
  const value: E2bConfigView = {
    provider: 'custom', apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com', domain: 'cn-shenzhen.sandbox.aliyuncs.com',
  }
  const scope: SettingsFormScope<E2bConfigView> = {
    getSnapshot: () => ({ status: 'ready', revision, writable: true, value, user: value, base: {} }),
    subscribe: () => () => {},
    mutate: async (ops, expected) => {
      if (expected !== revision) return false
      for (const op of ops) if (op.op === 'set') Object.assign(value, { [op.path[0]]: op.value })
      revision++
      return true
    },
  }
  const controller = new E2bSettingsController({ remote: { credentials }, effect: vi.fn() } as never, scope)
  const form = controller.inject()
  const state = () => form.hooks.e2bSettings.getSnapshot()
  return { controller, form, state, keys, value }
}

it('can clear and replace an implicit key while switching presets, without reviving an older key', async () => {
  const { controller, form, state, keys, value } = settingsFixture()
  try {
    await vi.waitFor(() => expect(state().credentialConfigured).toBe(true))
    form.select('aliyun')
    form.edit('apiKey', 'aliyun-secret')
    form.save()
    await vi.waitFor(() => expect(state()).toMatchObject({ dirty: false, credentialConfigured: true }))
    form.select('custom')
    form.clearKey()
    await vi.waitFor(() => expect(state()).toMatchObject({ saving: false, credentialConfigured: false }))
    form.edit('apiKey', 'replacement')
    form.save()
    await vi.waitFor(() => expect(state()).toMatchObject({ dirty: false, failed: false, apiKey: '' }))
    expect(value).toMatchObject({ provider: 'custom', apiKeyRef: 'ali_e2b_api_key', customApiKeyRef: 'custom_e2b_api_key' })
    expect(keys.get('custom_e2b_api_key')).toBe('replacement')
    expect(keys.get('ali_e2b_api_key')).toBe('aliyun-secret')
    expect(keys.get('DSH_E2B_CUSTOM_API_KEY')).toBe('older')
    expect(value).not.toHaveProperty('customApiKey')
  } finally { controller.dispose() }
})

it('stages lifecycle policies per service and clears automatic resume when switching to kill', async () => {
  const { controller, form, state, value } = settingsFixture()
  try {
    expect(state()).toMatchObject({ onTimeout: { text: 'kill' }, autoResume: { text: 'false' }, dirty: false })
    form.edit('autoResume', 'true')
    expect(state().dirty).toBe(false)
    form.edit('onTimeout', 'pause')
    form.edit('autoResume', 'true')
    form.select('aliyun')
    expect(state()).toMatchObject({ onTimeout: { text: 'kill' }, autoResume: { text: 'false' } })
    form.edit('onTimeout', 'pause')
    form.save()
    await vi.waitFor(() => expect(state().dirty).toBe(false))
    expect(value).toMatchObject({ onTimeout: 'pause', customOnTimeout: 'pause', customAutoResume: true })
    expect(value.autoResume).toBeUndefined()
    form.select('custom')
    form.edit('onTimeout', 'kill')
    expect(state().autoResume.text).toBe('false')
    form.save()
    await vi.waitFor(() => expect(state().dirty).toBe(false))
    expect(value).toMatchObject({ onTimeout: 'pause', customOnTimeout: 'kill', customAutoResume: false })
  } finally { controller.dispose() }
})
