import type { Sandbox } from 'e2b'
import { afterEach, expect, it, vi } from 'vitest'
import { queryLogs, queryMetrics, supportsOfficialE2b } from '../src/observability/e2b.js'
import { unavailableObservation } from '../src/observability/provider.js'
import { resolveManagementCredentials, aliyunManagementRefs } from '../src/observability/credentials.js'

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
    getMetrics: vi.fn(async () => [{ timestamp: new Date(1500), cpuUsedPct: 5 }]),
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
  const configured = await resolveManagementCredentials({ credentials: { resolve } } as never)
  expect(configured).toEqual({ accessKeyId: 'test-id', accessKeySecret: 'test-secret' })
  expect(resolve).toHaveBeenCalledWith(expect.stringContaining('ali_e2b_management_access_key_id'))
  expect(resolve).toHaveBeenCalledWith(expect.stringContaining('ali_e2b_management_access_key_secret'))
  expect(aliyunManagementRefs.accessKeyId).not.toBe(aliyunManagementRefs.accessKeySecret)
  expect(JSON.stringify(resolve.mock.calls)).not.toContain('test-secret')
})

it('reports Aliyun compatibility, SLS configuration and aggregate usage as distinct capabilities', () => {
  const range = { start: 1000, end: 2000 }
  const base = { range, keyword: '' }
  expect(unavailableObservation({ ...base, kind: 'metrics' }, 'sb-current', 'aliyun', '2026-12-20T10:00:00Z'))
    .toMatchObject({ kind: 'metrics', status: 'not-configured', source: 'Aliyun GetMetricData' })
  expect(unavailableObservation({ ...base, kind: 'logs' }, 'sb-current', 'aliyun', '2026-12-20T10:00:00Z'))
    .toMatchObject({ kind: 'logs', status: 'not-configured', source: 'Aliyun SLS' })
  expect(unavailableObservation({ ...base, kind: 'usage' }, 'sb-current', 'aliyun', '2026-12-20T10:00:00Z'))
    .toMatchObject({ kind: 'usage', status: 'not-configured', source: 'Aliyun GetResourceUsage', range })
})

it('sorts samples, clips the half-open interval and preserves zero without inventing negative values', async () => {
  const sandbox = {
    getMetrics: vi.fn(async () => [
      { timestamp: new Date(1800), cpuUsedPct: 0, memUsed: -1, diskUsed: NaN },
      { timestamp: new Date(1200), cpuUsedPct: 8 },
      { timestamp: new Date(999), cpuUsedPct: 99 },
      { timestamp: new Date(2000), cpuUsedPct: 99 },
    ]),
    getInfo: vi.fn(async () => ({ sandboxId: 'sb-current', cpuCount: 2, memoryMB: 2048 })),
  } as unknown as Sandbox
  const result = await queryMetrics(sandbox, 'sb-current', { start: 1000, end: 2000 }, new AbortController().signal)
  expect(result.samples).toEqual([
    { timestamp: new Date(1200).toISOString(), cpuPercent: 8 },
    { timestamp: new Date(1800).toISOString(), cpuPercent: 0 },
  ])
})

it('preserves separately retrieved allocation when samples fail', async () => {
  const sandbox = {
    getMetrics: vi.fn(async () => { throw { statusCode: 403 } }),
    getInfo: vi.fn(async () => ({ sandboxId: 'sb-current', cpuCount: 2, memoryMB: 2048 })),
  } as unknown as Sandbox
  const result = await queryMetrics(sandbox, 'sb-current', { start: 1000, end: 2000 }, new AbortController().signal)
  expect(result).toMatchObject({ status: 'permission-denied', allocation: { cpuCount: 2, memoryMB: 2048 }, allocationUnavailable: false })
})

it.each([{}, [{ timestamp: 'invalid' }], [{ timestamp: new Date(NaN) }]])(
  'reports malformed metric responses as failures rather than empty windows', async value => {
    const sandbox = {
      getMetrics: vi.fn(async () => value), getInfo: vi.fn(async () => ({ sandboxId: 'sb-current' })),
    } as unknown as Sandbox
    await expect(queryMetrics(sandbox, 'sb-current', { start: 1000, end: 2000 }, new AbortController().signal))
      .resolves.toMatchObject({ status: 'failed', samples: [] })
  },
)

it('rejects mismatched allocation identity', async () => {
  const sandbox = {
    getMetrics: vi.fn(async () => [{ timestamp: new Date(1500), cpuUsedPct: 8 }]),
    getInfo: vi.fn(async () => ({ sandboxId: 'sb-other', cpuCount: 2, memoryMB: 2048 })),
  } as unknown as Sandbox
  const result = await queryMetrics(sandbox, 'sb-current', { start: 1000, end: 2000 }, new AbortController().signal)
  expect(result).toMatchObject({ status: 'failed', samples: [] })
  expect(result.allocation).toBeUndefined()
})

it.each([
  { sandboxID: 'sb-other' },
  { fields: { sandboxId: 'sb-other' } },
  { fields: { sandbox_id: 'sb-other' } },
])('rejects the entire logs page on conflicting sandbox identity', async identity => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ logs: [
    { timestamp: new Date(1500).toISOString(), level: 'info', message: 'current' },
    { timestamp: new Date(1500).toISOString(), level: 'info', message: 'other', ...identity },
  ] })))
  const result = await queryLogs('https://api.e2b.app', 'test-key', 'sb-current', { start: 1000, end: 2000 }, '', new AbortController().signal)
  expect(result).toMatchObject({ status: 'failed', logs: [] })
  expect(JSON.stringify(result)).not.toContain('other')
})

it('locally filters keyword and interval, sorts logs, redacts the key and disallows redirects', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ logs: [
    { timestamp: new Date(1800).toISOString(), level: 'info', message: 'build test-key', fields: { sandboxID: 'sb-current' } },
    { timestamp: new Date(1200).toISOString(), level: 'info', message: 'build early' },
    { timestamp: new Date(1300).toISOString(), level: 'info', message: 'unrelated' },
    { timestamp: new Date(2000).toISOString(), level: 'info', message: 'build outside' },
  ] })))
  const result = await queryLogs('https://api.e2b.app', 'test-key', 'sb-current', { start: 1000, end: 2000 }, 'build', new AbortController().signal)
  expect(result.logs.map(log => log.message)).toEqual(['build early', 'build [REDACTED]'])
  expect(fetchMock.mock.calls[0][1]?.redirect).toBe('error')
  expect(JSON.stringify(result)).not.toContain('test-key')
})

it('rejects malformed log records instead of reporting no records', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ logs: [
    { timestamp: 'invalid', level: 'info', message: 'bad timestamp' },
  ] })))
  await expect(queryLogs('https://api.e2b.app', 'test-key', 'sb-current', { start: 1000, end: 2000 }, '', new AbortController().signal))
    .resolves.toMatchObject({ status: 'failed', logs: [] })
})

it('propagates cancellation and never starts cancelled requests', async () => {
  const controller = new AbortController()
  controller.abort()
  const fetchMock = vi.spyOn(globalThis, 'fetch')
  const sandbox = { getMetrics: vi.fn(), getInfo: vi.fn() } as unknown as Sandbox
  await expect(queryMetrics(sandbox, 'sb-current', { start: 1, end: 2 }, controller.signal)).rejects.toThrow()
  await expect(queryLogs('https://api.e2b.app', 'test-key', 'sb-current', { start: 1, end: 2 }, '', controller.signal)).rejects.toThrow()
  expect(fetchMock).not.toHaveBeenCalled()
  expect(sandbox.getMetrics).not.toHaveBeenCalled()
})

it('marks a full logs page as potentially truncated', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ logs: Array.from({ length: 1000 }, () => ({
    timestamp: new Date(1500).toISOString(), level: 'info', message: 'line',
  })) })))
  await expect(queryLogs('https://api.e2b.app', 'test-key', 'sb-current', { start: 1000, end: 2000 }, '', new AbortController().signal))
    .resolves.toMatchObject({ status: 'ready', truncated: true })
})

it('builds explicit metric and completed-hour usage intervals without local-time ambiguity', async () => {
  const { observationRange } = await import('../src/client/observability-range.js')
  const now = Date.parse('2026-12-20T10:35:00Z')
  expect(observationRange('metrics', 30 * 60_000, '', '', now))
    .toEqual({ start: now - 30 * 60_000, end: now })
  expect(observationRange('usage', 6 * 60 * 60_000, '', '', now))
    .toEqual({ start: Date.parse('2026-12-20T04:00:00Z'), end: Date.parse('2026-12-20T10:00:00Z') })
  expect(observationRange('usage', -1, '2026-12-20T04:00', '2026-12-20T10:00', now))
    .toEqual({ start: Date.parse('2026-12-20T04:00:00Z'), end: Date.parse('2026-12-20T10:00:00Z') })
  expect(observationRange('usage', -1, '2026-12-20T04:30', '2026-12-20T10:00Z', now)).toBeUndefined()
  expect(observationRange('logs', -1, '2026-12-12T10:00Z', '2026-12-20T10:00Z', now)).toEqual({
    start: Date.parse('2026-12-12T10:00:00Z'), end: Date.parse('2026-12-20T10:00:00Z'),
  })
  expect(observationRange('usage', -1, '2026-12-12T10:00Z', '2026-12-20T10:00Z', now)).toBeUndefined()
  expect(observationRange('metrics', -1, '2026-12-20T10:36Z', '2026-12-20T11:00Z', now)).toBeUndefined()
})

it('renders metrics with separate allocation, sample timestamps, source and a monospaced chart', async () => {
  const { ObservationResultView } = await import('../src/client/observability-result.js')
  const { observationZh } = await import('../src/client/observability-copy.js')
  const { isValidElement } = await import('react')
  const view = ObservationResultView({
    result: {
      kind: 'metrics', status: 'ready', source: 'E2B Sandbox API', sandboxId: 'sb-current',
      queriedAt: '2026-12-20T10:00:00.000Z', range: { start: 1000, end: 2000 },
      allocation: { cpuCount: 2, memoryMB: 2048 }, samples: [{
        timestamp: '2026-12-20T09:59:00.000Z', cpuPercent: 25, memoryUsedBytes: 1024 ** 3,
      }], missingFields: ['memoryTotalBytes'],
    },
    t: key => observationZh[key],
  })
  const elements: Array<{ props: Record<string, unknown>, type: unknown }> = []
  const text = (node: unknown): string => {
    if (Array.isArray(node)) return node.map(text).join('')
    if (isValidElement(node)) {
      const element = node as { props: Record<string, unknown>, type: unknown }
      elements.push(element)
      if (typeof element.type === 'function') return text((element.type as (props: unknown) => unknown)(element.props))
      return text(element.props.children)
    }
    return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
  }
  const content = text(view)
  expect(content).toContain('E2B Sandbox API')
  expect(content).toContain('2 vCPU')
  expect(content).toContain('2026-12-20')
  expect(content).toContain('最新样本缺少字段')
  expect(elements.some(element => element.type === 'pre' && element.props['aria-label'] === observationZh['obs.cpuChart'])).toBe(true)
})

it('renders log access states and aggregate usage disclaimer with a real scope and API units', async () => {
  const { ObservationResultView } = await import('../src/client/observability-result.js')
  const { observationZh } = await import('../src/client/observability-copy.js')
  const { isValidElement } = await import('react')
  const renderText = (result: Parameters<typeof ObservationResultView>[0]['result']) => {
    const view = ObservationResultView({ result, t: key => observationZh[key] })
    const visit = (node: unknown): string => {
      if (Array.isArray(node)) return node.map(visit).join('')
      if (isValidElement(node)) {
        const element = node as { type: unknown, props: Record<string, unknown> }
        return typeof element.type === 'function'
          ? visit((element.type as (props: unknown) => unknown)(element.props))
          : visit(element.props.children)
      }
      return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
    }
    return visit(view)
  }
  const logs = renderText({
    kind: 'logs', status: 'permission-denied', source: 'Aliyun SLS', sandboxId: 'sb-current',
    queriedAt: '2026-12-20T10:00:00.000Z', range: { start: 1000, end: 2000 }, keyword: 'timeout',
    logs: [], truncated: false, message: 'log:GetLogStoreLogs', requiredCapability: 'log:GetLogStoreLogs',
  })
  expect(logs).toContain('权限不足')
  expect(logs).toContain('timeout')
  const usage = renderText({
    kind: 'usage', status: 'ready', source: 'Aliyun GetResourceUsage', queriedAt: '2026-12-20T10:00:00.000Z',
    range: { start: 1000, end: 2000 }, aggregateScope: 'Team team-current',
    measurements: [{ dimension: 'teamID', dimensionValue: 'team-current', usageName: 'activeVCPU', unit: 'CoreSecond', total: 3600, buckets: [] }],
    missingUsageNames: ['totalDisk'], message: 'Team aggregate',
  })
  expect(usage).toContain('Team team-current')
  expect(usage).toContain('3600 CoreSecond')
  expect(usage).toContain('不代表任何单个沙箱')
  expect(usage).toContain('totalDisk')
})
