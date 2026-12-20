import { expect, it, vi } from 'vitest'
import type { SettingsFormScope } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { E2bSettingsController, type E2bConfigView } from '../src/client/settings-controller.ts'
import { aliyunManagementRefs } from '../src/observability/refs.js'
import { resolvePresetEnvironment } from '../src/runtime/environment.js'
import { Config, readConfig, validateConfig } from '../src/config.ts'

// Use DSH's revision-fenced form model without loading browser-only controls.
vi.mock('@deepseek-ai/dsh-client-store', () => ({
  createSnapshotStore: (value: unknown) => ({ getSnapshot: () => value, set: (next: unknown) => { value = next } }),
}))
vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () =>
  import('../node_modules/@deepseek-ai/dsh-client-ui-primitives/src/client/settings-form/form-model.ts'))

it('keeps lifecycle policy defaults and rejects auto-resume with destroy-on-timeout', () => {
  const base = { apiUrl: 'https://api.example.test', domain: 'sandbox.example.test', template: 'base', timeoutMs: 300_000, apiKeyRef: 'key' }
  expect(validateConfig(base)).toMatchObject({ timeoutAction: 'kill', autoResume: false })
  expect(validateConfig({ ...base, timeoutAction: 'kill', autoResume: false })).toMatchObject({ timeoutAction: 'kill', autoResume: false })
  expect(validateConfig({ ...base, timeoutAction: 'pause', autoResume: true })).toMatchObject({ timeoutAction: 'pause', autoResume: true })
  expect(() => validateConfig({ ...base, timeoutAction: 'kill', autoResume: true })).toThrow(/autoResume requires timeoutAction pause/)
})

it('resolves old settings defaults and keeps custom lifecycle policy separate', () => {
  expect(readConfig(Config({}))).toMatchObject({ timeoutAction: 'kill', autoResume: false })
  const profiles = Config({ customTimeoutAction: 'pause', customAutoResume: true })
  expect(readConfig(profiles)).toMatchObject({ provider: 'aliyun', timeoutAction: 'kill', autoResume: false })
  expect(readConfig(Config({ provider: 'custom', customTimeoutAction: 'pause', customAutoResume: true })))
    .toMatchObject({ provider: 'custom', timeoutAction: 'pause', autoResume: true })
  expect(() => Config({ timeoutAction: 'invalid' as never })).toThrow()
})

it('saves the Aliyun project, size and egress preset while keeping secret settings separate', async () => {
  let revision = 0
  const value: E2bConfigView = {
    provider: 'aliyun', apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com',
    domain: 'cn-shenzhen.sandbox.aliyuncs.com', template: 'code-interpreter-v1', timeoutMs: 300_000,
    apiKeyRef: 'ali_e2b_api_key',
  }
  const scope: SettingsFormScope<E2bConfigView> = {
    getSnapshot: () => ({ status: 'ready', revision, writable: true, value, user: value, base: {} }),
    subscribe: () => () => {},
    mutate: async (ops, expected) => {
      if (expected !== revision) return false
      for (const operation of ops) if (operation.op === 'set') Object.assign(value, { [operation.path[0]]: operation.value })
      revision++
      return true
    },
  }
  const controller = new E2bSettingsController({ remote: { credentials: { describe: async () => ({ ok: true, value: {} }) } }, effect: vi.fn() } as never, scope)
  const form = controller.inject()
  try {
    form.edit('projectId', 'project-a')
    form.edit('environment', ['NODE_ENV=development', 'API_TOKEN=@credential:BUILD_TOKEN'].join(String.fromCharCode(10)))
    form.edit('cpuCount', '2')
    form.edit('memoryMB', '4096')
    form.edit('allowInternetAccess', 'true')
    form.edit('allowOut', 'api.example.com')
    form.edit('denyOut', '0.0.0.0/0')
    form.save()
    await vi.waitFor(() => expect(value).toMatchObject({
      projectId: 'project-a', environment: expect.stringContaining('API_TOKEN=@credential:BUILD_TOKEN'),
      cpuCount: 2, memoryMB: 4096, allowInternetAccess: true,
      allowOut: 'api.example.com', denyOut: '0.0.0.0/0',
    }))
    expect(value).not.toHaveProperty('apiKey')
  } finally { controller.dispose() }
})

it.each(['aliyun', 'custom'] as const)('blocks saving an invalid lifecycle policy in the inactive %s profile', async invalidProfile => {
  let revision = 0
  const value: E2bConfigView = {
    provider: invalidProfile === 'aliyun' ? 'custom' : 'aliyun',
    apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com', domain: 'cn-shenzhen.sandbox.aliyuncs.com',
    template: 'base', timeoutMs: 300_000, timeoutAction: 'kill', autoResume: false,
    customApiUrl: 'https://api.example.test', customDomain: 'sandbox.example.test', customTemplate: 'base',
    customTimeoutMs: 300_000, customTimeoutAction: 'kill', customAutoResume: false,
  }
  if (invalidProfile === 'aliyun') value.autoResume = true
  else value.customAutoResume = true
  const mutate = vi.fn<SettingsFormScope<E2bConfigView>['mutate']>(async (ops, expected) => {
    if (expected !== revision) return false
    for (const op of ops) if (op.op === 'set') Object.assign(value, { [op.path[0]]: op.value })
    revision++
    return true
  })
  const scope: SettingsFormScope<E2bConfigView> = {
    getSnapshot: () => ({ status: 'ready', revision, writable: true, value, user: value, base: {} }),
    subscribe: () => () => {}, mutate,
  }
  const credentials = { describe: async () => ({ ok: true, value: {} }) }
  const controller = new E2bSettingsController({ remote: { credentials }, effect: vi.fn() } as never, scope)
  const form = controller.inject()
  const state = () => form.hooks.e2bSettings.getSnapshot()
  try {
    form.edit('timeoutMs', '600000')
    expect(state()).toMatchObject({ dirty: true, invalid: true, invalidOther: true })
    form.save()
    expect(mutate).not.toHaveBeenCalled()
    form.select(invalidProfile)
    expect(state().invalidLifecyclePolicy).toBe(true)
    form.edit('timeoutAction', 'pause')
    expect(state()).toMatchObject({ invalid: false, invalidLifecyclePolicy: false, autoResume: { text: 'true' } })
    form.save()
    await vi.waitFor(() => expect(state()).toMatchObject({ dirty: false, failed: false }))
    expect(mutate).toHaveBeenCalledOnce()
  } finally { controller.dispose() }
})

it('can clear and replace an implicit key while switching presets, without reviving an older key', async () => {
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

it('keeps management fields in the Alibaba profile and writes secrets only via fixed DSH references', async () => {
  const value: E2bConfigView = {
    provider: 'aliyun', apiUrl: 'https://api.cn-hangzhou.sandbox.aliyuncs.com', domain: 'cn-hangzhou.sandbox.aliyuncs.com',
  }
  const keys = new Map([['ali_e2b_api_key', 'sandbox-secret']])
  const credentials = {
    describe: async (refs: string[]) => ({ ok: true, value: Object.fromEntries(refs.map(ref => [ref, { configured: keys.has(ref), writable: true }])) }),
    set: async (ref: string, secret: string) => { keys.set(ref, secret); return { ok: true } },
    unset: async (ref: string) => { keys.delete(ref); return { ok: true } },
  }
  const scope: SettingsFormScope<E2bConfigView> = {
    getSnapshot: () => ({ status: 'ready', revision: 1, writable: true, value, user: value, base: {} }),
    subscribe: () => () => {},
    mutate: async ops => {
      for (const op of ops) if (op.op === 'set') Object.assign(value, { [op.path[0]]: op.value })
      return true
    },
  }
  const controller = new E2bSettingsController({ remote: { credentials }, effect: vi.fn() } as never, scope)
  const form = controller.inject()
  const state = () => form.hooks.e2bSettings.getSnapshot()
  try {
    await vi.waitFor(() => expect(state().managementAccessKeyIdWritable).toBe(true))
    form.editObservation('monitoringTeamId', 'team-test')
    form.editObservation('slsProject', 'my-project')
    form.editObservation('slsLogstore', 'runtime')
    form.editObservation('slsSandboxIdField', 'sandboxID')
    form.editManagement('accessKeyId', 'test-id')
    form.editManagement('accessKeySecret', 'test-secret')
    form.save()
    await vi.waitFor(() => expect(state()).toMatchObject({ dirty: false, managementAccessKeySecretConfigured: true }))
    expect(keys.get(aliyunManagementRefs.accessKeyId)).toBe('test-id')
    expect(keys.get(aliyunManagementRefs.accessKeySecret)).toBe('test-secret')
    expect(JSON.stringify([value, state()])).not.toContain('test-secret')
    expect(readConfig(Config(value))).toMatchObject({ monitoringTeamId: 'team-test', slsProject: 'my-project', slsSandboxIdField: 'sandboxID' })
    expect(readConfig(Config({ ...value, provider: 'custom' }))).not.toHaveProperty('slsProject')
    form.clearManagement('accessKeySecret')
    await vi.waitFor(() => expect(state().managementAccessKeySecretConfigured).toBe(false))
    expect(keys.get('ali_e2b_api_key')).toBe('sandbox-secret')
  } finally { controller.dispose() }
})

it.each(Object.values(aliyunManagementRefs))('reserves management reference %s outside Sandbox credentials and presets', async ref => {
  const config = readConfig(Config({ provider: 'custom', customApiKeyRef: ref }))
  expect(() => validateConfig(config)).toThrow(/reserved/)
  const resolve = vi.fn()
  await expect(resolvePresetEnvironment({ resolve } as never, 'KEY=@credential:' + ref, new AbortController().signal)).rejects.toThrow(/management/)
  expect(resolve).not.toHaveBeenCalled()
})
