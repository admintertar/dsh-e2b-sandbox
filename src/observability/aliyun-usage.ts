import type { UsageQuery } from './provider.js'
import type { UsageMeasurement, UsageResult } from './types.js'
import { sandboxReadRequest, type ManagementCredentials } from './aliyun-request.js'

const units: Readonly<Record<string, string>> = { activeVCPU: 'CoreSecond', activeMemory: 'GiBSecond', totalDisk: 'GiBSecond' }
const hour = 3_600_000

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validateRange(start: number, end: number): void {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end
    || start % hour || end % hour || end > Math.floor(Date.now() / hour) * hour
    || end - start > 7 * 24 * hour) throw new Error('Invalid usage interval')
}

function measurements(body: unknown, teamId: string, query: UsageQuery): UsageMeasurement[] {
  if (!record(body) || body.code !== '200' || !record(body.resourceUsage)) throw new Error('Invalid usage response')
  const usage = body.resourceUsage
  if (usage.granularity !== 'All' || !Array.isArray(usage.groupBy) || usage.groupBy.length !== 1
    || usage.groupBy[0] !== 'teamID' || !Array.isArray(usage.groups)
    || typeof usage.startTime !== 'string' || Date.parse(usage.startTime) !== query.range.start
    || typeof usage.endTime !== 'string' || Date.parse(usage.endTime) !== query.range.end
    || usage.groups.length > 1) throw new Error('Usage scope mismatch')
  return usage.groups.flatMap((group: unknown) => {
    if (!record(group) || !record(group.dimensions) || group.dimensions.teamID !== teamId
      || Object.keys(group.dimensions).length !== 1 || !Array.isArray(group.items)) throw new Error('Usage group mismatch')
    const names = new Set<string>()
    return group.items.map((item: unknown) => {
      if (!record(item) || typeof item.usageName !== 'string' || !Object.hasOwn(units, item.usageName)
        || item.unit !== units[item.usageName] || names.has(item.usageName)
        || (item.total !== undefined && (typeof item.total !== 'number' || !Number.isFinite(item.total) || item.total < 0))) {
        throw new Error('Invalid usage measurement')
      }
      names.add(item.usageName)
      return {
        dimension: 'teamID' as const, dimensionValue: teamId, usageName: item.usageName, unit: units[item.usageName],
        ...(typeof item.total === 'number' ? { total: item.total } : {}), buckets: [],
      }
    })
  })
}

/** Queries only the Host-configured Team, with completed-hour cumulative totals. */
export async function queryAliyunUsage(
  region: string, teamId: string, credentials: ManagementCredentials, query: UsageQuery,
): Promise<UsageResult> {
  const base = {
    kind: 'usage' as const, source: 'Aliyun GetResourceUsage · 2026-08-20', queriedAt: new Date().toISOString(),
    range: query.range, aggregateScope: 'Team ' + teamId,
  }
  try {
    query.signal.throwIfAborted()
    validateRange(query.range.start, query.range.end)
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(teamId) || (query.groupBy !== undefined && query.groupBy !== 'teamID')
      || query.filters.teamID !== teamId || Object.keys(query.filters).some(name => name !== 'teamID')) {
      throw new Error('Invalid usage scope')
    }
    const response = await sandboxReadRequest('GetResourceUsage', region, credentials, {
      teamID: teamId, groupBy: JSON.stringify(['teamID']), usageNames: JSON.stringify(Object.keys(units)), granularity: 'All',
      startTime: new Date(query.range.start).toISOString().replace('.000Z', 'Z'),
      endTime: new Date(query.range.end).toISOString().replace('.000Z', 'Z'),
    }, query.signal)
    query.signal.throwIfAborted()
    if (response.status === 401 || response.status === 403) {
      return { ...base, status: 'permission-denied', message: '管理凭据没有聚合用量读取权限。', requiredCapability: 'sandbox:GetResourceUsage' }
    }
    if (!response.ok) throw new Error('Usage service failed')
    const body: unknown = await response.json()
    query.signal.throwIfAborted()
    const values = measurements(body, teamId, query)
    const missing = Object.keys(units).filter(name => !values.some(item => item.usageName === name && item.total !== undefined))
    return {
      ...base, status: values.length ? 'ready' : 'empty', measurements: values,
      ...(missing.length ? { missingUsageNames: missing } : {}),
      message: values.length ? '此为 Team 区间累计用量，最近小时数据可能延迟。' : '此区间没有匹配的 Team 用量分组。',
    }
  } catch {
    query.signal.throwIfAborted()
    return { ...base, status: 'failed', message: '用量查询失败，请检查整点区间、Team 配置、授权与服务响应。' }
  }
}
