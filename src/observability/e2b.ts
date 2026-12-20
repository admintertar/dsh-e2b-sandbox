import type { Sandbox } from 'e2b'
import type { LogsResult, MetricSample, MetricsResult, ObservationStatus, SandboxLog, TimeRange } from './types.js'

const E2B_API_ORIGIN = 'https://api.e2b.app'
const E2B_DOMAIN = 'e2b.app'
const SOURCE = 'E2B Sandbox API'
const LOG_LIMIT = 1000

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function supportsOfficialE2b(apiUrl: string, domain: string): boolean {
  try {
    const url = new URL(apiUrl)
    return url.origin === E2B_API_ORIGIN && url.pathname === '/'
      && !url.username && !url.password && !url.search && !url.hash && domain === E2B_DOMAIN
  } catch {
    return false
  }
}

function validateQuery(sandboxId: string, range: TimeRange): void {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sandboxId)
    || !nonnegative(range.start) || !nonnegative(range.end) || range.start >= range.end
    || !Number.isFinite(new Date(range.end).getTime())) throw new Error('Invalid observation query')
}

function sample(metric: unknown, range: TimeRange): MetricSample[] {
  if (!record(metric) || !(metric.timestamp instanceof Date)
    || !Number.isFinite(metric.timestamp.getTime())) throw new Error('Invalid metrics response')
  const time = metric.timestamp.getTime()
  if (time < range.start || time >= range.end) return []
  return [{
    timestamp: metric.timestamp.toISOString(),
    ...(nonnegative(metric.cpuUsedPct) ? { cpuPercent: metric.cpuUsedPct } : {}),
    ...(nonnegative(metric.cpuCount) ? { cpuCount: metric.cpuCount } : {}),
    ...(nonnegative(metric.memUsed) ? { memoryUsedBytes: metric.memUsed } : {}),
    ...(nonnegative(metric.memTotal) ? { memoryTotalBytes: metric.memTotal } : {}),
    ...(nonnegative(metric.memCache) ? { memoryCacheBytes: metric.memCache } : {}),
    ...(nonnegative(metric.diskUsed) ? { diskUsedBytes: metric.diskUsed } : {}),
    ...(nonnegative(metric.diskTotal) ? { diskTotalBytes: metric.diskTotal } : {}),
  }]
}

function missingMetricFields(samples: readonly MetricSample[]): string[] {
  const latest = samples.at(-1)
  const fields = ['cpuPercent', 'memoryUsedBytes', 'memoryTotalBytes', 'diskUsedBytes', 'diskTotalBytes'] as const
  return fields.filter(name => latest?.[name] === undefined)
}

export function observationStatus(error: unknown): ObservationStatus {
  const status = record(error) ? error.statusCode : undefined
  if (status === 401 || status === 403) return 'permission-denied'
  if (status === 501) return 'unsupported'
  return 'failed'
}

export async function queryMetrics(
  sandbox: Sandbox, sandboxId: string, range: TimeRange, signal: AbortSignal,
): Promise<MetricsResult> {
  const base = { kind: 'metrics' as const, source: SOURCE, sandboxId, queriedAt: new Date().toISOString(), range }
  let allocation: MetricsResult['allocation']
  try {
    signal.throwIfAborted()
    validateQuery(sandboxId, range)
    if (sandbox.sandboxId && sandbox.sandboxId !== sandboxId) throw new Error('Sandbox identity mismatch')
    const [metrics, metadata] = await Promise.allSettled([
      sandbox.getMetrics({ start: new Date(range.start), end: new Date(range.end), signal, requestTimeoutMs: 20_000 }),
      sandbox.getInfo({ signal, requestTimeoutMs: 20_000 }),
    ])
    signal.throwIfAborted()
    if (metadata.status === 'fulfilled') {
      const info = metadata.value
      if (!info || info.sandboxId !== sandboxId) throw new Error('Sandbox identity mismatch')
      allocation = {
        ...(nonnegative(info.cpuCount) ? { cpuCount: info.cpuCount } : {}),
        ...(nonnegative(info.memoryMB) ? { memoryMB: info.memoryMB } : {}),
      }
    }
    if (metrics.status === 'rejected') throw metrics.reason
    if (!Array.isArray(metrics.value)) throw new Error('Invalid metrics response')
    const samples = metrics.value.flatMap(value => sample(value, range))
      .sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp))
    const missingFields = missingMetricFields(samples)
    return {
      ...base, status: samples.length ? 'ready' : 'empty', samples, allocation,
      allocationUnavailable: allocation?.cpuCount === undefined || allocation.memoryMB === undefined,
      ...(missingFields.length ? { missingFields } : {}),
      ...(!samples.length ? { message: '此时间范围没有可用指标样本。' } : {}),
    }
  } catch (error) {
    signal.throwIfAborted()
    const status = observationStatus(error)
    return {
      ...base, status, samples: [], allocation,
      allocationUnavailable: allocation?.cpuCount === undefined || allocation.memoryMB === undefined,
      message: statusMessage(status, 'metrics read'),
      ...(status === 'permission-denied' ? { requiredCapability: 'E2B metrics read access' } : {}),
    }
  }
}

function statusMessage(status: ObservationStatus, capability: string): string {
  if (status === 'permission-denied') return '当前 API key 缺少 ' + capability + ' 权限。'
  if (status === 'unsupported') return '当前 E2B 服务不支持此查询。'
  return '查询失败，请确认沙箱仍可访问后重试。'
}

function verifyIdentity(value: Record<string, unknown>, sandboxId: string): void {
  for (const name of ['sandboxID', 'sandboxId', 'sandbox_id']) {
    if (value[name] !== undefined && value[name] !== sandboxId) throw new Error('Log identity mismatch')
  }
}

function parseLogs(body: unknown, sandboxId: string, range: TimeRange, keyword: string, apiKey: string): SandboxLog[] {
  if (!record(body) || !Array.isArray(body.logs) || body.logs.length > LOG_LIMIT) throw new Error('Invalid logs response')
  verifyIdentity(body, sandboxId)
  return body.logs.flatMap((log: unknown) => {
    if (!record(log) || typeof log.timestamp !== 'string' || typeof log.message !== 'string'
      || typeof log.level !== 'string') throw new Error('Invalid log record')
    verifyIdentity(log, sandboxId)
    if (log.fields !== undefined) {
      if (!record(log.fields)) throw new Error('Invalid log fields')
      verifyIdentity(log.fields, sandboxId)
    }
    const time = Date.parse(log.timestamp)
    if (!Number.isFinite(time)) throw new Error('Invalid log timestamp')
    if (time < range.start || time >= range.end || !log.message.includes(keyword)) return []
    const redact = (value: string) => apiKey ? value.replaceAll(apiKey, '[REDACTED]') : value
    return [{ timestamp: new Date(time).toISOString(), level: redact(log.level), message: redact(log.message) }]
  }).sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp))
}

export async function queryLogs(
  apiUrl: string, apiKey: string, sandboxId: string, range: TimeRange, keyword: string, signal: AbortSignal,
): Promise<LogsResult> {
  const base = {
    kind: 'logs' as const, source: 'E2B Sandbox logs API', sandboxId,
    queriedAt: new Date().toISOString(), range, keyword, logs: [] as SandboxLog[], truncated: false,
  }
  signal.throwIfAborted()
  if (!supportsOfficialE2b(apiUrl, E2B_DOMAIN)) {
    return {
      ...base, status: 'unsupported',
      message: '日志查询仅为 E2B 官方 API endpoint 验证，当前服务不满足 endpoint 条件。',
      requiredCapability: '使用 E2B 官方 API endpoint',
    }
  }
  try {
    validateQuery(sandboxId, range)
    if (keyword.length > 256 || !apiKey) throw new Error('Invalid logs query')
    const url = new URL('/v2/sandboxes/' + encodeURIComponent(sandboxId) + '/logs', apiUrl)
    url.searchParams.set('cursor', String(Math.floor(range.start)))
    url.searchParams.set('limit', String(LOG_LIMIT))
    url.searchParams.set('direction', 'forward')
    if (keyword) url.searchParams.set('search', keyword)
    const response = await fetch(url, { headers: { 'x-api-key': apiKey }, signal, redirect: 'error' })
    signal.throwIfAborted()
    if (!response.ok) {
      const status: ObservationStatus = response.status === 401 || response.status === 403
        ? 'permission-denied' : response.status === 501 ? 'unsupported' : 'failed'
      return {
        ...base, status, message: statusMessage(status, 'sandbox logs read'),
        ...(status === 'permission-denied' ? { requiredCapability: 'E2B sandbox logs read access' } : {}),
      }
    }
    const body: unknown = await response.json()
    signal.throwIfAborted()
    const logs = parseLogs(body, sandboxId, range, keyword, apiKey)
    const count = (body as { logs: unknown[] }).logs.length
    return {
      ...base, status: logs.length ? 'ready' : 'empty', logs, truncated: count >= LOG_LIMIT,
      ...(!logs.length ? { message: '此时间范围和关键词没有匹配的沙箱日志。' } : {}),
    }
  } catch {
    signal.throwIfAborted()
    return { ...base, status: 'failed', message: '日志查询失败，请检查连接、沙箱关联及响应格式。' }
  }
}
