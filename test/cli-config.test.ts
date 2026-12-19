import { expect, it } from 'vitest'
import { readConfig, validateConfig, type Config, type ResolvedConfig } from '../src/index.js'

function config(values: Record<string, unknown>): Config {
  const defaults = {
    provider: 'aliyun', customApiUrl: 'https://api.e2b.app', customDomain: 'e2b.app',
    customTemplate: 'base', customTimeoutMs: 300_000, customApiKeyRef: 'custom_key',
    apiUrl: 'https://api.cn-hangzhou.sandbox.aliyuncs.com', domain: 'cn-hangzhou.sandbox.aliyuncs.com',
    template: 'code-interpreter-v1', timeoutMs: 300_000, apiKeyRef: 'aliyun_key',
    onTimeout: 'kill', autoResume: false,
  }
  return Object.fromEntries(Object.entries({ ...defaults, ...values }).map(([key, value]) => [key, { get: () => value }])) as unknown as Config
}

it('resolves the selected Aliyun region as a paired public API URL and domain', () => {
  const resolved = validateConfig(readConfig(config({
    apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com/',
    domain: 'cn-shenzhen.sandbox.aliyuncs.com',
  })))
  expect(resolved).toMatchObject({
    provider: 'aliyun', apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com', domain: 'cn-shenzhen.sandbox.aliyuncs.com',
  })
})

it('resolves the custom profile endpoint independently of the saved Aliyun profile', () => {
  const resolved = validateConfig(readConfig(config({
    provider: 'custom', customApiUrl: 'https://edge.custom.example/e2b/', customDomain: 'sandbox.custom.example',
  })))
  expect(resolved).toMatchObject({
    provider: 'custom', apiUrl: 'https://edge.custom.example/e2b', domain: 'sandbox.custom.example',
  })
})

it('rejects endpoints containing credential material before they reach a panel snapshot', () => {
  const unsafe: ResolvedConfig = {
    provider: 'custom', apiUrl: 'https://user:secret@api.example', domain: 'sandbox.example',
    template: 'base', timeoutMs: 300_000, apiKeyRef: 'key',
  }
  expect(() => validateConfig(unsafe)).toThrow(/without credentials/)
})
