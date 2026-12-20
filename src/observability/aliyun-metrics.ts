import { sandboxReadRequest, type ManagementCredentials } from './aliyun-request.js'
import type { MetricSample, MetricsResult, TimeRange } from './types.js'

const fields = {
  containerCPUPercentAvg: 'cpuPercent',
  containerMemPercentAvg: 'memoryPercent',
  containerDiskPercentAvg: 'diskPercent',
} as const
const periodSeconds = 60

interface MetricScope {
  teamID: string
  templateID: string
  sandboxID: string
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The API filters on the three IDs. With no groupBy it returns at most one series per metric. */
function samplesFrom(data: unknown, scope: MetricScope, range: TimeRange): MetricSample[] {
  if (!record(data) || data.period !== periodSeconds || !Array.isArray(data.results)
    || !Array.isArray(data.groupBy) || data.groupBy.length
    || typeof data.startTime !== 'string' || Date.parse(data.startTime) !== range.start
    || typeof data.endTime !== 'string' || Date.parse(data.endTime) !== range.end) throw new Error('Invalid metric scope')
  const samples = new Map<number, MetricSample>()
  const seen = new Set<string>()
  for (const result of data.results) {
    if (!record(result) || typeof result.metricName !== 'string' || !Object.hasOwn(fields, result.metricName)
      || seen.has(result.metricName) || result.unit !== 'Percent' || !Array.isArray(result.series)
      || result.series.length > 1) throw new Error('Invalid metric')
    seen.add(result.metricName)
    const field = fields[result.metricName as keyof typeof fields]
    if (!result.series.length) continue
    const series: unknown = result.series[0]
    if (!record(series) || !record(series.dimensions) || !Array.isArray(series.points)) throw new Error('Invalid metric series')
    for (const [key, value] of Object.entries(series.dimensions)) {
      if (!Object.hasOwn(scope, key) || scope[key as keyof MetricScope] !== value) throw new Error('Metric identity mismatch')
    }
    for (const point of series.points) {
      if (!record(point) || typeof point.timestamp !== 'string' || typeof point.value !== 'number'
        || !Number.isFinite(point.value) || point.value < 0) throw new Error('Invalid point')
      const time = Date.parse(point.timestamp)
      if (!Number.isFinite(time) || time % 1000 || time < range.start || time >= range.end
        || samples.get(time)?.[field] !== undefined) throw new Error('Invalid sample time')
      samples.set(time, { timestamp: new Date(time).toISOString(), ...samples.get(time), [field]: point.value })
    }
  }
  return [...samples.entries()].sort(([a], [b]) => a - b).map(([, sample]) => sample)
}

export async function queryAliyunMetrics(
  region: string, credentials: ManagementCredentials, scope: MetricScope, range: TimeRange, signal: AbortSignal,
): Promise<MetricsResult> {
  const base = {
    kind: 'metrics' as const, source: 'Aliyun GetMetricData · 2026-08-20', sandboxId: scope.sandboxID,
    queriedAt: new Date().toISOString(), range, periodSeconds, samples: [],
  }
  try {
    signal.throwIfAborted()
    const { teamID, templateID, sandboxID } = scope
    if (![teamID, templateID, sandboxID].every(id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id))
      || range.start < 0 || range.start >= range.end || range.end > Date.now()
      || range.start % 1000 || range.end % 1000 || range.end - range.start > 7 * 86_400_000
      || Math.ceil(range.start / 60_000) * 60_000 >= range.end) throw new Error('Invalid metric query')
    const response = await sandboxReadRequest('GetMetricData', region, credentials, {
      teamID, templateID, sandboxID, metricNames: JSON.stringify(Object.keys(fields)), period: String(periodSeconds),
      startTime: new Date(range.start).toISOString().replace('.000Z', 'Z'),
      endTime: new Date(range.end).toISOString().replace('.000Z', 'Z'),
    }, signal)
    signal.throwIfAborted()
    const body: unknown = await response.json().catch(() => undefined)
    signal.throwIfAborted()
    const code = record(body) ? body.code ?? body.Code : undefined
    if (code === 'MonitoringServiceNotOpened') {
      return { ...base, status: 'not-configured', requiredCapability: 'Prometheus / SLS', message: '请先开通沙箱监控。' }
    }
    if (response.status === 401 || response.status === 403) {
      return { ...base, status: 'permission-denied', requiredCapability: 'sandbox:GetMetricData' }
    }
    if (!response.ok || code !== '200' || !record(body)) throw new Error('Metrics failed')
    const samples = samplesFrom(body.metricData, scope, range)
    const missingFields = Object.values(fields).filter(field => samples.at(-1)?.[field] === undefined)
    return { ...base, status: samples.length ? 'ready' : 'empty', samples, missingFields }
  } catch {
    signal.throwIfAborted()
    return { ...base, status: 'failed', message: '请检查 Team、模板、监控范围与服务响应。' }
  }
}
