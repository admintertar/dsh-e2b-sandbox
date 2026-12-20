import type { Sandbox } from 'e2b'
import { afterEach, expect, it, vi } from 'vitest'
import { queryLogs, queryMetrics, supportsOfficialE2b } from '../src/observability/e2b.js'
import { unavailableObservation } from '../src/observability/provider.js'
import { aliyunManagementConfigured, aliyunManagementRefs } from '../src/observability/credentials.js'

afterEach(() => vi.restoreAllMocks())

it('enables E2B metrics only for the exact official endpoint and domain', () => {
  expect(supportsOfficialE2b('https://api.e2b.app', 'e2b.app')).toBe(true)
  expect(supportsOfficialE2b('https://api.cn-shenzhen.sandbox.aliyuncs.com', 'cn-shenzhen.sandbox.aliyuncs.com')).toBe(false)
  expect(supportsOfficialE2b('https://api.example.test', 'e2b.app')).toBe(false)
  expect(supportsOfficialE2b('https://api.e2b.app/other', 'e2b.app')).toBe(false)
})

it('reports E2B samples, allocation and their documented units separately', async () => {
  const sandbox = {
    getMetrics: vi.fn(async () => [{
      timestamp: new Date('2026-12-20T10:00:00.000Z'), cpuUsedPct: 42, cpuCount: 2,
      memUsed: 1_073_741_824, memTotal: 2_147_483_648, memCache: 1024,
      diskUsed: 536_870_912, diskTotal: 4_294_967_296,
    }]),
    getInfo: vi.fn(async () => ({ sandboxId: 'sb-current', cpuCount: 2, memoryMB: 2048 })),
  } as unknown as Sandbox
  const result = await queryMetrics(sandbox, 'sb-current', {
    start: Date.parse('2026-12-20T09:30:00.000Z'), end: Date.parse('2026-12-20T10:30:00.000Z'),
  }, new AbortController().signal)
  expect(result).toMatchObject({
    kind: 'metrics', status: 'ready', source: 'E2B Sandbox API', sandboxId: 'sb-current',
    allocation: { cpuCount: 2, memoryMB: 2048 },
    samples: [{ cpuPercent: 42, memoryUsedBytes: 1_073_741_824, diskUsedBytes: 536_870_912 }],
  })
})

it('reports an empty metrics window explicitly', async () => {
  const sandbox = {
    getMetrics: vi.fn(async () => []), getInfo: vi.fn(async () => ({ sandboxId: 'sb-current' })),
  } as unknown as Sandbox
  const result = await queryMetrics(sandbox, 'sb-current', { start: 1000, end: 2000 }, new AbortController().signal)
  expect(result).toMatchObject({ status: 'empty', samples: [], message: expect.any(String) })
})

it('preserves partial metrics samples and identifies exactly which fields are missing', async () => {
  const sandbox = {
    getMetrics: vi.fn(async () => [{ timestamp: new Date('2026-12-20T10:00:00Z'), cpuUsedPct: 5 }]),
    getInfo: vi.fn(async () => ({ sandboxId: 'sb-current', cpuCount: 1 })),
  } as unknown as Sandbox
  const result = await queryMetrics(sandbox, 'sb-current', { start: 1000, end: 2000 }, new AbortController().signal)
  expect(result).toMatchObject({
    status: 'ready', allocationUnavailable: true, samples: [{ cpuPercent: 5 }],
    missingFields: ['memoryUsedBytes', 'memoryTotalBytes', 'diskUsedBytes', 'diskTotalBytes'],
  })
})

it('maps metric authorization failures separately from service failures', async () => {
  const deniedSandbox = {
    getMetrics: vi.fn(async () => { throw { statusCode: 403 } }),
    getInfo: vi.fn(async () => ({ sandboxId: 'sb-current' })),
  } as unknown as Sandbox
  const failedSandbox = {
    getMetrics: vi.fn(async () => { throw { statusCode: 503 } }),
    getInfo: vi.fn(async () => ({ sandboxId: 'sb-current' })),
  } as unknown as Sandbox
  const range = { start: 1000, end: 2000 }
  await expect(queryMetrics(deniedSandbox, 'sb-current', range, new AbortController().signal))
    .resolves.toMatchObject({ status: 'permission-denied', requiredCapability: 'E2B metrics read access' })
  const failed = await queryMetrics(failedSandbox, 'sb-current', range, new AbortController().signal)
  expect(failed.status).toBe('failed')
  expect(failed).not.toHaveProperty('requiredCapability')
})

it('queries only the selected sandbox logs and filters the explicit end time', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ logs: [
    { timestamp: '2026-12-20T10:00:00.000Z', level: 'info', message: 'build started' },
    { timestamp: '2026-12-20T10:31:00.000Z', level: 'error', message: 'outside range' },
  ] }), { status: 200, headers: { 'content-type': 'application/json' } }))
  const range = { start: Date.parse('2026-12-20T09:30:00Z'), end: Date.parse('2026-12-20T10:30:00Z') }
  const result = await queryLogs('https://api.e2b.app', 'test-key', 'sb-current', range, 'build', new AbortController().signal)
  const [input, init] = fetchMock.mock.calls[0]
  const url = new URL(String(input))
  expect(url.pathname).toBe('/v2/sandboxes/sb-current/logs')
  expect(url.searchParams.get('cursor')).toBe(String(range.start))
  expect(url.searchParams.get('search')).toBe('build')
  expect((init?.headers as Record<string, string>)['x-api-key']).toBe('test-key')
  expect(result).toMatchObject({ status: 'ready', logs: [{ message: 'build started' }] })
})

it('separates log permission denial from an empty result', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('forbidden', { status: 403 }))
  const denied = await queryLogs('https://api.e2b.app', 'secret', 'sb-current', { start: 1, end: 2 }, '', new AbortController().signal)
  expect(denied).toMatchObject({ status: 'permission-denied', logs: [], requiredCapability: 'E2B sandbox logs read access' })
})

it('treats a valid empty log response differently from an invalid response shape', async () => {
  const range = { start: 1000, end: 2000 }
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ logs: [] }), { status: 200 }))
  const empty = await queryLogs('https://api.e2b.app', 'test-key', 'sb-current', range, '', new AbortController().signal)
  expect(empty).toMatchObject({ status: 'empty', logs: [] })
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ entries: [] }), { status: 200 }))
  const invalid = await queryLogs('https://api.e2b.app', 'test-key', 'sb-current', range, '', new AbortController().signal)
  expect(invalid).toMatchObject({ status: 'failed', logs: [] })
})

it('never sends official logs credentials to a custom E2B-compatible endpoint', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch')
  const result = await queryLogs('https://custom.example.test', 'must-not-leave-host', 'sb-current', {
    start: 1000, end: 2000,
  }, '', new AbortController().signal)
  expect(result.status).toBe('unsupported')
  expect(fetchMock).not.toHaveBeenCalled()
})

it('resolves Alibaba management credentials from references separate from Sandbox API keys', async () => {
  const resolve = vi.fn(async (ref: string) => ({ value: ref.endsWith('access_key_id') ? 'test-id' : 'test-secret' }))
  const configured = await aliyunManagementConfigured({ credentials: { resolve } } as never)
  expect(configured).toBe(true)
  expect(resolve).toHaveBeenCalledWith(expect.stringContaining('ali_e2b_management_access_key_id'))
  expect(resolve).toHaveBeenCalledWith(expect.stringContaining('ali_e2b_management_access_key_secret'))
  expect(aliyunManagementRefs.accessKeyId).not.toBe(aliyunManagementRefs.accessKeySecret)
  expect(JSON.stringify(resolve.mock.calls)).not.toContain('test-secret')
})

it('reports Aliyun compatibility, SLS configuration and aggregate usage as distinct capabilities', () => {
  const range = { start: 1000, end: 2000 }
  const base = { range, keyword: '' }
  expect(unavailableObservation({ ...base, kind: 'metrics' }, 'sb-current', 'aliyun', '2026-12-20T10:00:00Z'))
    .toMatchObject({ kind: 'metrics', status: 'unsupported', source: 'Aliyun E2B-compatible API' })
  expect(unavailableObservation({ ...base, kind: 'logs' }, 'sb-current', 'aliyun', '2026-12-20T10:00:00Z'))
    .toMatchObject({ kind: 'logs', status: 'not-configured', source: 'Aliyun SLS' })
  expect(unavailableObservation({ ...base, kind: 'usage' }, 'sb-current', 'aliyun', '2026-12-20T10:00:00Z'))
    .toMatchObject({ kind: 'usage', status: 'not-configured', source: 'Aliyun GetResourceUsage', range })
})
