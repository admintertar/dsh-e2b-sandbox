import { afterEach, expect, it, vi } from 'vitest'
import { createHash, createHmac } from 'node:crypto'
import { queryAliyunUsage } from '../src/observability/aliyun-usage.js'
import { queryAliyunLogs, type SlsCollection } from '../src/observability/aliyun-logs.js'
import { aliyunRegion } from '../src/observability/aliyun-request.js'
import type { LogsQuery, UsageQuery } from '../src/observability/provider.js'

const credentials = { accessKeyId: 'test-ak-id', accessKeySecret: 'test-ak-secret' }
const range = { start: Date.parse('2026-12-19T10:00:00Z'), end: Date.parse('2026-12-19T12:00:00Z') }
const usageQuery = (): UsageQuery => ({ range, groupBy: 'teamID', filters: { teamID: 'team-current' }, signal: new AbortController().signal })
const logQuery = (): LogsQuery => ({ sandboxId: 'sb-current', range, keyword: '', signal: new AbortController().signal })
const collection: SlsCollection = { region: 'cn-hangzhou', project: 'project-current', logstore: 'runtime', sandboxIdField: 'sandboxID' }
const usageBody = () => ({ code: '200', resourceUsage: {
  startTime: new Date(range.start).toISOString(), endTime: new Date(range.end).toISOString(),
  granularity: 'All', groupBy: ['teamID'], groups: [{ dimensions: { teamID: 'team-current' }, items: [
    { usageName: 'activeVCPU', unit: 'CoreSecond', total: 0 },
    { usageName: 'activeMemory', unit: 'GiBSecond', total: 7200 },
    { usageName: 'totalDisk', unit: 'GiBSecond' },
  ] }],
} })
const log = (extra: Record<string, unknown> = {}) => ({
  __time__: String(range.start / 1000 + 1), sandboxID: 'sb-current', message: 'build started', ...extra,
})
function respond(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status, headers }))
}

function encoded(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase())
}

function queryString(url: URL, encodeValues: boolean): string {
  return Array.from(url.searchParams.entries()).sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => key + '=' + (encodeValues ? encoded(value) : value)).join('&')
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function aliyunSignature(url: URL, headers: Record<string, string>): string {
  const names = Object.keys(headers).map(key => key.toLowerCase())
    .filter(key => key === 'host' || key.startsWith('x-acs-')).sort()
  const canonicalHeaders = names.map(name => name + ':' + headers[name].trim() + '\n').join('')
  const payload = headers['x-acs-content-sha256']
  const canonical = ['GET', url.pathname, queryString(url, true), canonicalHeaders, names.join(';'), payload].join('\n')
  return createHmac('sha256', credentials.accessKeySecret).update('ACS3-HMAC-SHA256\n' + sha256(canonical)).digest('hex')
}

function slsSignature(url: URL, headers: Record<string, string>): string {
  const names = Object.keys(headers).filter(key => key.startsWith('x-log-')).sort()
  const canonicalHeaders = names.map(name => name + ':' + headers[name] + '\n').join('')
  const canonical = 'GET\n\n\n' + headers.Date + '\n' + canonicalHeaders
    + url.pathname + '?' + queryString(url, false)
  return createHmac('sha256', credentials.accessKeySecret).update(canonical).digest('base64')
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

it('derives native regions only from an explicit Aliyun profile and matching public endpoints', () => {
  const url = 'https://api.cn-hangzhou.sandbox.aliyuncs.com'
  const domain = 'cn-hangzhou.sandbox.aliyuncs.com'
  expect(aliyunRegion(url, domain, 'aliyun')).toBe('cn-hangzhou')
  expect(aliyunRegion(url, domain, 'custom')).toBeUndefined()
  expect(aliyunRegion(url, domain)).toBeUndefined()
  expect(aliyunRegion('https://custom.example', domain, 'aliyun')).toBeUndefined()
  expect(aliyunRegion(url, 'cn-shenzhen.sandbox.aliyuncs.com', 'aliyun')).toBeUndefined()
  expect(aliyunRegion('https://api.unknown.sandbox.aliyuncs.com', 'unknown.sandbox.aliyuncs.com', 'aliyun')).toBeUndefined()
})

it('queries only the configured Team with documented units, preserving zero and missing totals', async () => {
  const request = respond(usageBody())
  const result = await queryAliyunUsage('cn-hangzhou', 'team-current', credentials, usageQuery())
  expect(result).toMatchObject({
    status: 'ready', aggregateScope: 'Team team-current', range, missingUsageNames: ['totalDisk'],
    measurements: [
      { dimension: 'teamID', dimensionValue: 'team-current', usageName: 'activeVCPU', unit: 'CoreSecond', total: 0 },
      { usageName: 'activeMemory', total: 7200 }, { usageName: 'totalDisk' },
    ],
  })
  expect(result.measurements?.[2].total).toBeUndefined()
  const [input, init] = request.mock.calls[0]
  const url = new URL(String(input))
  expect(url.origin).toBe('https://sandbox.cn-hangzhou.aliyuncs.com')
  expect(url.pathname).toBe('/pop/2026-08-20/resource-usage')
  expect(url.searchParams.get('groupBy')).toBe('["teamID"]')
  expect(url.searchParams.get('usageNames')).toBe('["activeVCPU","activeMemory","totalDisk"]')
  expect(url.searchParams.get('teamID')).toBe('team-current')
  expect(url.searchParams.has('sandboxID')).toBe(false)
  expect(init?.redirect).toBe('error')
  expect((init?.headers as Record<string, string>).Authorization).toMatch(/^ACS3-HMAC-SHA256 Credential=test-ak-id,/)
  const aliyunHeaders = init?.headers as Record<string, string>
  expect(aliyunHeaders.Authorization).toContain('Signature=' + aliyunSignature(url, aliyunHeaders))
  expect(String(input)).not.toContain(credentials.accessKeySecret)
  expect(JSON.stringify(result)).not.toContain(credentials.accessKeyId)
  expect(JSON.stringify(result)).not.toContain(credentials.accessKeySecret)
})

it.each([
  { filters: {} }, { filters: { teamID: 'other' } }, { filters: { teamID: 'team-current', sandboxID: 'sb-current' } },
  { groupBy: 'sandboxID' }, { range: { ...range, start: range.start + 1 } }, { range: { start: range.end, end: range.start } },
])('rejects unsupported dimensions, foreign Teams and invalid intervals before sending credentials', async override => {
  const request = vi.spyOn(globalThis, 'fetch')
  const result = await queryAliyunUsage('cn-hangzhou', 'team-current', credentials, { ...usageQuery(), ...override } as UsageQuery)
  expect(result.status).toBe('failed')
  expect(request).not.toHaveBeenCalled()
})

it.each([
  (body: ReturnType<typeof usageBody>) => { body.resourceUsage.groups[0].dimensions.teamID = 'other' },
  (body: ReturnType<typeof usageBody>) => { body.resourceUsage.startTime = '2026-01-01T00:00:00Z' },
  (body: ReturnType<typeof usageBody>) => { body.resourceUsage.groups[0].items[0].unit = 'Dollars' },
  (body: ReturnType<typeof usageBody>) => { body.resourceUsage.groups[0].items[0].total = -1 },
  (body: ReturnType<typeof usageBody>) => { body.resourceUsage.groups[0].items.push(body.resourceUsage.groups[0].items[0]) },
])('rejects mismatched usage scope, units, invalid totals and duplicate items', async mutate => {
  const body = usageBody()
  mutate(body)
  respond(body)
  const result = await queryAliyunUsage('cn-hangzhou', 'team-current', credentials, usageQuery())
  expect(result.status).toBe('failed')
  expect(result.measurements).toBeUndefined()
})

it('separates usage permission denial from a valid empty Team response', async () => {
  respond({ message: credentials.accessKeySecret }, 403)
  await expect(queryAliyunUsage('cn-hangzhou', 'team-current', credentials, usageQuery()))
    .resolves.toMatchObject({ status: 'permission-denied', requiredCapability: 'sandbox:GetResourceUsage' })
  const body = usageBody()
  body.resourceUsage.groups = []
  respond(body)
  await expect(queryAliyunUsage('cn-hangzhou', 'team-current', credentials, usageQuery()))
    .resolves.toMatchObject({ status: 'empty', measurements: [] })
})

it('SLS uses an indexed sandbox filter, clips exact time, filters keywords and redacts credentials', async () => {
  const request = respond([
    log({ message: 'build ' + credentials.accessKeySecret }),
    log({ message: 'unrelated' }), log({ __time__: range.end / 1000, message: 'build outside' }),
  ], 200, { 'x-log-progress': 'Complete' })
  const result = await queryAliyunLogs(collection, credentials, { ...logQuery(), keyword: 'build' })
  expect(result).toMatchObject({ status: 'ready', truncated: false, logs: [{ message: 'build [REDACTED]' }] })
  const [input, init] = request.mock.calls[0]
  const url = new URL(String(input))
  expect(url.origin).toBe('https://project-current.cn-hangzhou.log.aliyuncs.com')
  expect(url.pathname).toBe('/logstores/runtime')
  expect(url.searchParams.get('query')).toBe('sandboxID: "sb-current" and message: "build"')
  expect(url.searchParams.get('from')).toBe(String(range.start / 1000))
  expect((init?.headers as Record<string, string>).Authorization).toMatch(/^LOG test-ak-id:/)
  const slsHeaders = init?.headers as Record<string, string>
  expect(slsHeaders.Authorization).toBe('LOG test-ak-id:' + slsSignature(url, slsHeaders))
  expect(init?.redirect).toBe('error')
  expect(JSON.stringify(result)).not.toContain(credentials.accessKeySecret)
})

it.each([
  log({ sandboxID: 'sb-other' }), log({ sandboxId: 'sb-other' }),
  { __time__: range.start / 1000, instanceID: 'sb-current', message: 'untrusted' },
  log({ __time__: 'invalid' }),
])('rejects the entire SLS response when association or timestamp is invalid', async entry => {
  respond([log(), entry], 200, { 'x-log-progress': 'Complete' })
  await expect(queryAliyunLogs(collection, credentials, logQuery())).resolves.toMatchObject({ status: 'failed', logs: [] })
})

it.each([
  ['missing project', 404, { errorCode: 'ProjectNotExist' }, 'not-configured'],
  ['missing logstore', 404, { errorCode: 'LogStoreNotExist' }, 'not-configured'],
  ['no index', 400, { errorCode: 'IndexConfigNotExist' }, 'not-configured'],
  ['denied', 403, {}, 'permission-denied'], ['no records', 200, [], 'empty'],
] as const)('reports SLS %s distinctly', async (_name, status, body, expected) => {
  respond(body, status, { 'x-log-progress': 'Complete' })
  await expect(queryAliyunLogs(collection, credentials, logQuery())).resolves.toMatchObject({ status: expected, logs: [] })
})

it('marks incomplete SLS searches explicitly even when no returned log matches', async () => {
  respond([], 200, { 'x-log-progress': 'Incomplete' })
  await expect(queryAliyunLogs(collection, credentials, logQuery()))
    .resolves.toMatchObject({ status: 'empty', truncated: true, message: expect.stringContaining('不完整') })
})

it('disallows guessed collection identity fields and arbitrary SLS hosts', async () => {
  const request = vi.spyOn(globalThis, 'fetch')
  for (const invalid of [{ sandboxIdField: 'instanceID' }, { project: 'example.com' }, { region: 'custom.example' }]) {
    await expect(queryAliyunLogs({ ...collection, ...invalid } as SlsCollection, credentials, logQuery()))
      .resolves.toMatchObject({ status: 'failed' })
  }
  expect(request).not.toHaveBeenCalled()
})

it('propagates cancelled native requests without making a network call', async () => {
  const controller = new AbortController()
  controller.abort()
  const request = vi.spyOn(globalThis, 'fetch')
  await expect(queryAliyunUsage('cn-hangzhou', 'team-current', credentials, { ...usageQuery(), signal: controller.signal })).rejects.toThrow()
  await expect(queryAliyunLogs(collection, credentials, { ...logQuery(), signal: controller.signal })).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})
