import type { Sandbox } from 'e2b'
import type { LogsResult, MetricSample, MetricsResult, ObservationStatus, SandboxLog, TimeRange } from './types.js'

const E2B_API_ORIGIN = 'https://api.e2b.app'
const E2B_DOMAIN = 'e2b.app'
const SOURCE = 'E2B Sandbox API'
const LOG_LIMIT = 1000

interface E2bMetric {
  timestamp: Date
  cpuUsedPct?: number
  cpuCount?: number
  memUsed?: number
  memTotal?: number
  memCache?: number
  diskUsed?: number
  diskTotal?: number
}

interface E2bLog {
  timestamp?: string
  level?: string
  message?: string
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function supportsOfficialE2b(apiUrl: string, domain: string): boolean {
  try {
    const url = new URL(apiUrl)
    return url.origin === E2B_API_ORIGIN && (url.pathname === '/' || url.pathname === '')
      && !url.username && !url.password && !url.search && !url.hash && domain === E2B_DOMAIN
  } catch {
    return false
  }
}

function sample(metric: E2bMetric): MetricSample | undefined {
  if (!(metric.timestamp instanceof Date) || !Number.isFinite(metric.timestamp.getTime())) return undefined
  return {
    timestamp: metric.timestamp.toISOString(),
    ...(finite(metric.cpuUsedPct) ? { cpuPercent: metric.cpuUsedPct } : {}),
    ...(finite(metric.cpuCount) ? { cpuCount: metric.cpuCount } : {}),
    ...(finite(metric.memUsed) ? { memoryUsedBytes: metric.memUsed } : {}),
    ...(finite(metric.memTotal) ? { memoryTotalBytes: metric.memTotal } : {}),
    ...(finite(metric.memCache) ? { memoryCacheBytes: metric.memCache } : {}),
    ...(finite(metric.diskUsed) ? { diskUsedBytes: metric.diskUsed } : {}),
    ...(finite(metric.diskTotal) ? { diskTotalBytes: metric.diskTotal } : {}),
  }
}

function missingMetricFields(samples: readonly MetricSample[]): string[] {
  const latest = samples.at(-1)
  if (!latest) return ['cpuPercent', 'memoryUsedBytes', 'memoryTotalBytes', 'diskUsedBytes', 'diskTotalBytes']
  return [
    ['cpuPercent', latest.cpuPercent], ['memoryUsedBytes', latest.memoryUsedBytes],
    ['memoryTotalBytes', latest.memoryTotalBytes], ['diskUsedBytes', latest.diskUsedBytes],
    ['diskTotalBytes', latest.diskTotalBytes],
  ].flatMap(([name, value]) => value === undefined ? [String(name)] : [])
}

export function observationStatus(error: unknown): ObservationStatus {
  const status = typeof error === 'object' && error !== null ? (error as { statusCode?: unknown }).statusCode : undefined
  if (status === 401 || status === 403) return 'permission-denied'
  if (status === 501) return 'unsupported'
  return 'failed'
}

export async function queryMetrics(
  sandbox: Sandbox, sandboxId: string, range: TimeRange, signal: AbortSignal,
): Promise<MetricsResult> {
  const queriedAt = new Date().toISOString()
  try {
    const values = await sandbox.getMetrics({
      start: new Date(range.start), end: new Date(range.end), signal, requestTimeoutMs: 20_000,
    })
    const samples = (values as E2bMetric[]).map(sample).filter((value): value is MetricSample => !!value)
    const missingFields = missingMetricFields(samples)
    let allocation: MetricsResult['allocation']
    let allocationUnavailable = true
    let info: Awaited<ReturnType<Sandbox['getInfo']>> | undefined
    try {
      info = await sandbox.getInfo({ signal, requestTimeoutMs: 20_000 })
    } catch { signal.throwIfAborted() }
    if (info) {
      if (info.sandboxId !== sandboxId) throw new Error('Sandbox selection changed while querying allocation')
      allocation = {
        ...(finite(info.cpuCount) ? { cpuCount: info.cpuCount } : {}),
        ...(finite(info.memoryMB) ? { memoryMB: info.memoryMB } : {}),
      }
      allocationUnavailable = allocation.cpuCount === undefined || allocation.memoryMB === undefined
    }
    return {
      kind: 'metrics', status: samples.length ? 'ready' : 'empty', source: SOURCE, sandboxId, queriedAt, range, samples,
      allocation, ...(allocationUnavailable ? { allocationUnavailable: true } : {}),
      ...(missingFields.length ? { missingFields } : {}),
      ...(!samples.length ? { message: '此时间范围没有可用指标样本。' } : {}),
    }
  } catch (error) {
    return {
      kind: 'metrics', status: observationStatus(error), source: SOURCE, sandboxId, queriedAt, range, samples: [],
      message: statusMessage(observationStatus(error), 'metrics read'),
      allocationUnavailable: true,
      ...(observationStatus(error) === 'permission-denied' ? { requiredCapability: 'E2B metrics read access' } : {}),
    }
  }
}

function statusMessage(status: ObservationStatus, capability: string): string {
  if (status === 'permission-denied') return '当前 API key 缺少 ' + capability + ' 权限。'
  if (status === 'unsupported') return '当前 E2B 服务不支持此查询。'
  return '查询失败，请确认沙箱仍可访问后重试。'
}

function parseLogs(body: unknown, range: TimeRange): SandboxLog[] | undefined {
  if (!body || typeof body !== 'object' || !Array.isArray((body as { logs?: unknown }).logs)) return undefined
  return ((body as { logs: E2bLog[] }).logs).flatMap(log => {
    if (typeof log.timestamp !== 'string' || typeof log.message !== 'string') return []
    const time = Date.parse(log.timestamp)
    if (!Number.isFinite(time) || time < range.start || time > range.end) return []
    return [{ timestamp: new Date(time).toISOString(), level: log.level || 'unknown', message: log.message }]
  })
}

export async function queryLogs(
  apiUrl: string, apiKey: string, sandboxId: string, range: TimeRange, keyword: string, signal: AbortSignal,
): Promise<LogsResult> {
  const queriedAt = new Date().toISOString()
  const source = 'E2B Sandbox logs API'
  if (!supportsOfficialE2b(apiUrl, E2B_DOMAIN)) {
    return {
      kind: 'logs', status: 'unsupported', source, sandboxId, queriedAt, range, keyword, logs: [], truncated: false,
      message: '日志查询仅为 E2B 官方 API endpoint 验证，当前服务不满足 endpoint 条件。',
      requiredCapability: '使用 E2B 官方 API endpoint',
    }
  }
  const url = new URL('/v2/sandboxes/' + encodeURIComponent(sandboxId) + '/logs', apiUrl)
  url.searchParams.set('cursor', String(Math.floor(range.start)))
  url.searchParams.set('limit', String(LOG_LIMIT))
  url.searchParams.set('direction', 'forward')
  if (keyword) url.searchParams.set('search', keyword)
  try {
    const response = await fetch(url, { headers: { 'x-api-key': apiKey }, signal })
    if (!response.ok) {
      const status: ObservationStatus = response.status === 401 || response.status === 403
        ? 'permission-denied'
        : response.status === 501 ? 'unsupported' : 'failed'
      return {
        kind: 'logs', status, source, sandboxId, queriedAt, range, keyword, logs: [], truncated: false,
        message: statusMessage(status, 'sandbox logs read'),
        ...(status === 'permission-denied' ? { requiredCapability: 'E2B sandbox logs read access' } : {}),
      }
    }
    const body: unknown = await response.json()
    const logs = parseLogs(body, range)
    if (!logs) {
      return {
        kind: 'logs', status: 'failed', source, sandboxId, queriedAt, range, keyword, logs: [], truncated: false,
        message: 'E2B logs API 返回了无法识别的响应格式。',
      }
    }
    const count = body && typeof body === 'object' && Array.isArray((body as { logs?: unknown }).logs)
      ? (body as { logs: unknown[] }).logs.length : 0
    const truncated = count >= LOG_LIMIT
    return {
      kind: 'logs', status: logs.length ? 'ready' : 'empty', source, sandboxId, queriedAt, range, keyword, logs, truncated,
      ...(!logs.length ? { message: '此时间范围和关键词没有匹配的沙箱日志。' } : {}),
    }
  } catch {
    return {
      kind: 'logs', status: 'failed', source, sandboxId, queriedAt, range, keyword, logs: [], truncated: false,
      message: '日志查询失败，请检查连接和沙箱状态。',
    }
  }
}
