import { afterEach, expect, it, vi } from 'vitest'
import { observeSandbox, type ObservationContext } from '../src/observability/observe.js'
import type { ObservationRequest } from '../src/observability/types.js'

const range = { start: Date.parse('2025-05-02T00:00:00Z'), end: Date.parse('2025-05-02T01:00:00Z') }
const metrics: ObservationRequest = { kind: 'metrics', range, keyword: '' }
const startTime = new Date(range.start).toISOString()
const endTime = new Date(range.end).toISOString()
const profile = {
  provider: 'aliyun' as const, domain: 'cn-hangzhou.sandbox.aliyuncs.com', apiUrl: 'https://api.cn-hangzhou.sandbox.aliyuncs.com',
  monitoringTeamId: 'team1', apiKeyRef: 'sandbox-key-ref', timeoutMs: 30000, template: 'preset',
}
function context(overrides: Partial<ObservationContext> = {}): ObservationContext {
  return {
    settings: profile, info: { sandboxId: 'sb1', templateId: 'selected-template', cpuCount: 2, memoryMB: 2048 },
    sandbox: { sandboxId: 'sb1', getMetrics: vi.fn() } as never,
    host: { credentials: { resolve: vi.fn(async () => ({ value: 'test-management-value' })) } } as never,
    officialLogs: vi.fn(), assertCurrent: vi.fn(), managementAllowed: true, signal: new AbortController().signal,
    ...overrides,
  }
}
function response(dimensions: Partial<Record<string, string>> = {}) {
  const series = (metricName: string, value: number) => ({
    metricName, unit: 'Percent', series: [{ dimensions, points: [{ timestamp: startTime, value }] }],
  })
  return { code: '200', metricData: { period: 60, groupBy: [], startTime, endTime, results: [
    series('containerCPUPercentAvg', 0), series('containerMemPercentAvg', 110),
  ] } }
}

afterEach(() => vi.restoreAllMocks())

it('queries native sandbox metrics with the selected template and preserves percentages independently of allocation', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(response()))
  const ctx = context()
  const result = await observeSandbox(ctx, metrics)
  const [input, init] = request.mock.calls[0]
  const url = new URL(String(input))
  expect(url.pathname).toEqual('/pop/2026-08-20/metrics')
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    teamID: 'team1', templateID: 'selected-template', sandboxID: 'sb1', period: '60',
  })
  expect(new Headers(init?.headers).get('x-acs-action')).toBe('GetMetricData')
  expect(result).toMatchObject({
    status: 'ready', periodSeconds: 60, allocation: { cpuCount: 2, memoryMB: 2048 }, missingFields: ['diskPercent'],
    samples: [{ timestamp: startTime, cpuPercent: 0, memoryPercent: 110 }],
  })
  expect(JSON.stringify(result)).not.toContain('test-management-value')
  expect(ctx.sandbox.getMetrics).not.toHaveBeenCalled()
})

it.each([{ sandboxID: 'other' }, { teamID: 'other' }, { templateID: 'other' }])('rejects mismatched metric dimensions', async dimensions => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(response(dimensions)))
  await expect(observeSandbox(context(), metrics)).resolves.toMatchObject({ status: 'failed', samples: [] })
})

it.each([
  [403, { code: 'MonitoringServiceNotOpened' }, 'not-configured'], [403, {}, 'permission-denied'],
  [200, { code: '200', metricData: { ...response().metricData, results: [] } }, 'empty'],
  [200, { code: '200', metricData: { ...response().metricData, period: 300 } }, 'failed'],
] as const)('classifies native metrics responses', async (status, body, expected) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body, { status }))
  await expect(observeSandbox(context(), metrics)).resolves.toMatchObject({ status: expected, allocation: { cpuCount: 2 } })
})

it.each(['metrics', 'logs', 'usage'] as const)('avoids all management calls for custom %s and unauthorized or incomplete profiles', async kind => {
  const fetch = vi.spyOn(globalThis, 'fetch')
  for (const provider of ['custom', undefined] as const) {
    const ctx = context({ settings: { ...profile, provider } })
    await expect(observeSandbox(ctx, { ...metrics, kind })).resolves.toMatchObject({ status: 'unsupported' })
    expect(ctx.host.credentials.resolve).not.toHaveBeenCalled()
  }
  const denied = context({ managementAllowed: false })
  await expect(observeSandbox(denied, { ...metrics, kind })).resolves.toMatchObject({ status: 'permission-denied' })
  expect(denied.host.credentials.resolve).not.toHaveBeenCalled()
  const incomplete = context({ settings: { ...profile, monitoringTeamId: '' } })
  await expect(observeSandbox(incomplete, { ...metrics, kind })).resolves.toMatchObject({ status: 'not-configured' })
  expect(incomplete.host.credentials.resolve).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})

it('prevents a native query after access is revoked during credential resolution', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch')
  const assertCurrent = vi.fn().mockImplementationOnce(() => {}).mockImplementation(() => { throw new Error('Revoked') })
  await expect(observeSandbox(context({ assertCurrent }), metrics)).rejects.toThrow('Revoked')
  expect(fetch).not.toHaveBeenCalled()
})
