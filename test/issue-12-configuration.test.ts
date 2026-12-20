import { describe, expect, it, vi } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { E2B, Sandbox, SandboxInfo } from 'e2b'
import type { ResolvedConfig } from '../src/config.js'
import { Config, readConfig } from '../src/config.js'
import { completeNetworkUpdate, createConfiguration, parseTargets } from '../src/runtime/configuration.js'
import { SandboxNetworkPolicy } from '../src/runtime/network-policy.js'
import { SandboxProvisioning } from '../src/runtime/provisioning.js'
import { serviceFailure } from '../src/runtime/service-errors.js'
import { resolvePresetEnvironment } from '../src/runtime/environment.js'

const baseConfig: ResolvedConfig = {
  provider: 'aliyun', apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com',
  domain: 'cn-shenzhen.sandbox.aliyuncs.com', apiKeyRef: 'ali_e2b_api_key',
  template: 'code-interpreter-v1', timeoutMs: 300_000,
}

const info = (sandboxId: string): SandboxInfo => ({
  sandboxId, templateId: 'code-interpreter-v1', metadata: { project_id: 'project-a' },
  startedAt: new Date(0), endAt: new Date(Date.now() + 300_000), state: 'running',
  cpuCount: 2, memoryMB: 4096, envdVersion: '0.5.7',
})

describe('Issue #12 sandbox configuration', () => {
  it('keeps legacy profile defaults and resolves new Aliyun preset fields', () => {
    expect(readConfig(Config({}))).toMatchObject({ provider: 'aliyun', template: 'code-interpreter-v1', projectId: '', allowOut: '', denyOut: '' })
    expect(readConfig(Config({ projectId: 'project-a', cpuCount: 2, memoryMB: 4096, allowInternetAccess: false,
      allowOut: 'api.example.com', denyOut: '0.0.0.0/0' }))).toMatchObject({
      projectId: 'project-a', cpuCount: 2, memoryMB: 4096, allowInternetAccess: false,
      allowOut: 'api.example.com', denyOut: '0.0.0.0/0',
    })
  })

  it('validates outbound hosts, IPs and CIDR targets', () => {
    expect(parseTargets('api.example.com, 192.0.2.1 2001:db8::/32', 'allowOut'))
      .toEqual(['api.example.com', '192.0.2.1', '2001:db8::/32'])
    expect(() => parseTargets('https://api.example.com', 'allowOut')).toThrow(/invalid hostname/)
    expect(() => parseTargets('192.0.2.1/33', 'denyOut')).toThrow(/invalid hostname/)
  })

  it('reads only the non-secret project marker and Aliyun settings', () => {
    expect(createConfiguration({ ...baseConfig, projectId: 'project-a', cpuCount: 2, memoryMB: 4096,
      allowInternetAccess: true, allowOut: 'api.example.com', denyOut: '0.0.0.0/0' })).toEqual({
      projectId: 'project-a', cpuCount: 2, memoryMB: 4096, allowInternetAccess: true,
      allowOut: ['api.example.com'], denyOut: ['0.0.0.0/0'],
    })
    expect(() => createConfiguration({ ...baseConfig, provider: 'custom', allowOut: 'api.example.com' }))
      .toThrow(/unverified custom services/)
  })

  it('resolves secret environment references through DSH credentials on the Host', async () => {
    const resolve = vi.fn(async () => ({ value: 'host-only-token' }))
    const specification = ['NODE_ENV=development', 'API_TOKEN=@credential:BUILD_TOKEN'].join(String.fromCharCode(10))
    await expect(resolvePresetEnvironment({ resolve } as never, specification, new AbortController().signal)).resolves.toEqual({
      NODE_ENV: 'development', API_TOKEN: 'host-only-token',
    })
    expect(resolve).toHaveBeenCalledWith('BUILD_TOKEN')
    await expect(resolvePresetEnvironment({ resolve } as never, 'INVALID NAME=value', new AbortController().signal))
      .rejects.toThrow(/invalid or duplicate variable name/)
  })

  it('preserves rules and blocks policy replacement when a proxy secret cannot be restored', () => {
    const current = {
      allowOut: ['api.example.com'], denyOut: [],
      rules: { 'api.example.com': [{ transform: { headers: { Authorization: 'Bearer hidden' } } }] },
    }
    const update = completeNetworkUpdate(current, { allowOut: ['api.example.com'], denyOut: ['0.0.0.0/0'] })
    expect(update.rules).toEqual(current.rules)
    expect(() => completeNetworkUpdate({ ...current, egressProxy: { address: 'proxy.example.com:1080', username: 'u' } },
      { allowOut: [], denyOut: [] })).toThrow(/password cannot be restored/)
    expect(() => completeNetworkUpdate(undefined, { allowOut: [], denyOut: [] })).toThrow(/policy update was blocked/)
  })

  it('shows an egress diff without credential values and requires explicit confirmation', async () => {
    const policy = { allowOut: ['api.example.com'], denyOut: [], rules: {
      'api.example.com': [{ transform: { headers: { Authorization: 'Bearer hidden' } } }],
    } }
    const updateNetwork = vi.fn()
    const sandbox = { sandboxId: 'sb-one', getInfo: async () => ({ ...info('sb-one'), allowInternetAccess: false, network: policy }), updateNetwork } as unknown as Sandbox
    const selected = vi.fn(async () => ({ sandbox, redact: error => new Error(String(error)) }))
    const manager = new SandboxNetworkPolicy(selected)
    const diff = await manager.prepare({} as Agent, { allowOut: 'api.example.com', denyOut: '0.0.0.0/0' }, new AbortController().signal)
    expect(diff).toMatchObject({
      sandboxId: 'sb-one', current: { allowOut: ['api.example.com'], denyOut: [], allowInternetAccess: false, credentialRuleHosts: ['api.example.com'] },
      updated: { allowOut: ['api.example.com'], denyOut: ['0.0.0.0/0'], credentialRuleCount: 1 },
    })
    expect(JSON.stringify(diff)).not.toContain('Bearer hidden')
    await expect(manager.apply({} as Agent, diff.confirmationId, false, new AbortController().signal)).rejects.toThrow(/explicit confirmation/)
    await expect(manager.apply({} as Agent, diff.confirmationId, true, new AbortController().signal)).resolves.toBe(true)
    expect(updateNetwork).toHaveBeenCalledWith(expect.objectContaining({
      allowOut: ['api.example.com'], denyOut: ['0.0.0.0/0'], allowInternetAccess: false, rules: policy.rules,
    }), expect.any(Object))
  })

  it('distinguishes unenabled, unauthorized, unsupported and temporary service failures', () => {
    const redact = (error: unknown) => error instanceof Error ? error : new Error(String(error))
    const failure = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode })
    expect(serviceFailure(failure(403, 'feature not enabled'), redact, 'creating').name).toBe('not-enabled')
    expect(serviceFailure(failure(403, 'access denied'), redact, 'listing').name).toBe('unauthorized')
    expect(serviceFailure(failure(501, 'unsupported'), redact, 'updating').name).toBe('unsupported')
    expect(serviceFailure(failure(503, 'unavailable'), redact, 'listing').name).toBe('temporary')
  })

  it('passes service filters and the returned page token to E2B', async () => {
    const listed = info('sb-one')
    const nextItems = vi.fn(async () => [listed])
    const list = vi.fn(() => ({ hasNext: true, nextToken: 'page-2', nextItems }))
    const client = { Sandbox: { list } } as unknown as E2B
    const provisioning = new SandboxProvisioning({
      deployment: async () => ({ client, settings: baseConfig, connection: 'c', redact: error => new Error(String(error)) }),
      resolveEnvironment: async () => ({}),
      select: vi.fn(), assertActive: vi.fn(), warnCleanup: vi.fn(),
    })
    await expect(provisioning.list(new AbortController().signal, {
      nextToken: 'page-1', state: 'paused', template: 'custom-v1', projectId: 'project-a',
    })).resolves.toEqual({ items: [{
      sandboxId: 'sb-one', templateId: 'code-interpreter-v1', state: 'running', endAt: listed.endAt.toISOString(),
      cpuCount: 2, memoryMB: 4096,
    }], nextToken: 'page-2' })
    expect(list).toHaveBeenCalledWith({
      limit: 50, nextToken: 'page-1', query: { state: ['paused'], template: 'custom-v1', metadata: { project_id: 'project-a' } },
      requestTimeoutMs: 25_000,
    })
  })

  it('checks for a timed-out create by its private operation marker and never repeats creation', async () => {
    const created = Object.assign({ sandboxId: 'sb-created' }, { getInfo: vi.fn(), kill: vi.fn() }) as unknown as Sandbox
    const create = vi.fn().mockRejectedValue(Object.assign(new Error('request timed out'), { name: 'TimeoutError' }))
    const nextItems = vi.fn(async () => [info('sb-created')])
    const list = vi.fn(() => ({ hasNext: true, nextToken: undefined, nextItems }))
    const connect = vi.fn(async () => created)
    const client = { Sandbox: { create, list, connect } } as unknown as E2B
    const selected = vi.fn(async () => ({ sandboxId: 'sb-created', templateId: 'code-interpreter-v1', state: 'running', endAt: '' }))
    const provisioning = new SandboxProvisioning({
      deployment: async () => ({ client, settings: { ...baseConfig, projectId: 'project-a', cpuCount: 2 }, connection: 'c', redact: error => new Error(String(error)) }),
      resolveEnvironment: async () => ({ API_TOKEN: 'host-only-token' }),
      select: selected as never, assertActive: vi.fn(), warnCleanup: vi.fn(),
    })
    await expect(provisioning.create({ session: { id: 'session-create' } } as Agent, undefined, new AbortController().signal))
      .resolves.toMatchObject({ sandboxId: 'sb-created' })
    expect(create).toHaveBeenCalledTimes(1)
    expect(list).toHaveBeenCalledOnce()
    const options = create.mock.calls[0][1] as { metadata: Record<string, string>; cpuCount: number; envs: Record<string, string> }
    const marker = options.metadata.dsh_operation_id
    expect(marker).toMatch(/^[0-9a-f-]{36}$/u)
    expect(options.metadata.project_id).toBe('project-a')
    expect(options.envs).toEqual({ API_TOKEN: 'host-only-token' })
    expect(list).toHaveBeenCalledWith({ limit: 2, query: { metadata: { dsh_operation_id: marker } } })
  })

  it('blocks a later create while the previous timed-out result remains unresolved', async () => {
    const create = vi.fn().mockRejectedValue(Object.assign(new Error('request timed out'), { name: 'TimeoutError' }))
    const nextItems = vi.fn(async () => [])
    const client = { Sandbox: { create, list: vi.fn(() => ({ hasNext: true, nextItems })) } } as unknown as E2B
    const provisioning = new SandboxProvisioning({
      deployment: async () => ({ client, settings: baseConfig, connection: 'c', redact: error => new Error(String(error)) }),
      resolveEnvironment: async () => ({}), select: vi.fn(), assertActive: vi.fn(), warnCleanup: vi.fn(),
    })
    const agent = { session: { id: 'session-pending' } } as Agent
    const signal = new AbortController().signal
    await expect(provisioning.create(agent, undefined, signal)).rejects.toThrow(/creation result is not confirmed/)
    await expect(provisioning.create(agent, undefined, signal)).rejects.toThrow(/previous creation result is still unconfirmed/)
    expect(create).toHaveBeenCalledOnce()
    expect(nextItems).toHaveBeenCalledTimes(2)
  })
})
