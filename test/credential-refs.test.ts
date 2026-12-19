import { describe, expect, it } from 'vitest'
import { credentialRefs } from '../src/credential-refs.js'
import { readConfig, validateConfig } from '../src/index.js'

const value = <T>(input: T) => ({ get: () => input })

describe('managed E2B credential references', () => {
  it('uses the namespaced defaults and keeps the previous defaults as fallback', () => {
    expect(credentialRefs('aliyun', {})).toEqual({ apiKeyRef: 'ali_e2b_api_key', legacyApiKeyRef: 'DSH_E2B_API_KEY' })
    expect(credentialRefs('custom', {})).toEqual({ apiKeyRef: 'custom_e2b_api_key', legacyApiKeyRef: 'DSH_E2B_CUSTOM_API_KEY' })
  })

  it('preserves an explicit legacy or custom reference', () => {
    expect(credentialRefs('aliyun', { apiKeyRef: 'DSH_E2B_API_KEY' })).toEqual({ apiKeyRef: 'DSH_E2B_API_KEY' })
    expect(credentialRefs('custom', { customApiKeyRef: 'MY_E2B_KEY' })).toEqual({ apiKeyRef: 'MY_E2B_KEY' })
  })

  it('never reuses a name already assigned to the other service', () => {
    expect(credentialRefs('custom', { apiKeyRef: 'custom_e2b_api_key' })).toEqual({ apiKeyRef: 'DSH_E2B_CUSTOM_API_KEY' })
    expect(credentialRefs('aliyun', { customApiKeyRef: 'DSH_E2B_API_KEY' })).toEqual({ apiKeyRef: 'ali_e2b_api_key' })
  })

  it('returns managed references from the Host config without exposing a secret', () => {
    const config = readConfig({
      provider: value('aliyun'), apiUrl: value('https://api.cn-shenzhen.sandbox.aliyuncs.com'),
      domain: value('cn-shenzhen.sandbox.aliyuncs.com'), template: value('code-interpreter-v1'),
      timeoutMs: value(300_000), apiKeyRef: value(undefined), customApiKeyRef: value(undefined),
    } as never)
    expect(config).toMatchObject({ apiKeyRef: 'ali_e2b_api_key', legacyApiKeyRef: 'DSH_E2B_API_KEY' })
    expect(config).toMatchObject({ onTimeout: 'kill', autoResume: false })
    expect(config).not.toHaveProperty('apiKey')
  })
})

it('reads the selected lifecycle policy and rejects invalid combinations', () => {
  const config = readConfig({
    provider: value('custom'), customApiUrl: value('https://api.e2b.app'), customDomain: value('e2b.app'),
    customTemplate: value('base'), customTimeoutMs: value(300_000), apiKeyRef: value(undefined), customApiKeyRef: value(undefined),
    onTimeout: value('kill'), autoResume: value(false), customOnTimeout: value('pause'), customAutoResume: value(true),
  } as never)
  expect(validateConfig(config)).toMatchObject({ onTimeout: 'pause', autoResume: true })
  expect(() => validateConfig({ ...config, onTimeout: 'kill' })).toThrow(/autoResume requires/)
  expect(() => validateConfig({ ...config, onTimeout: 'invalid' } as never)).toThrow(/onTimeout/)
  expect(() => validateConfig({ ...config, autoResume: 'true' } as never)).toThrow(/autoResume/)
})
