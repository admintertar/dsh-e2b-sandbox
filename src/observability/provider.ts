import type { Sandbox } from 'e2b'
import type { LogsResult, MetricsResult, ObservationRequest, ObservationResult, TimeRange, UsageDimension, UsageResult } from './types.js'

export interface LogsQuery {
  readonly sandboxId: string
  readonly range: TimeRange
  readonly keyword: string
  readonly signal: AbortSignal
}

export interface UsageQuery {
  readonly range: TimeRange
  readonly groupBy?: UsageDimension
  readonly filters: Readonly<Partial<Record<UsageDimension, string>>>
  readonly signal: AbortSignal
}

/** Provider-neutral operations return explicit capability and authorization states. */
export interface ObservabilityProvider {
  readonly source: string
  getMetrics?(sandbox: Sandbox, sandboxId: string, range: TimeRange, signal: AbortSignal): Promise<MetricsResult>
  queryLogs?(query: LogsQuery): Promise<LogsResult>
  getUsage?(query: UsageQuery): Promise<UsageResult>
}

export function unavailableObservation(
  request: ObservationRequest, sandboxId: string, provider: 'aliyun' | 'custom', queriedAt: string,
): ObservationResult {
  if (request.kind === 'metrics') {
    return {
      kind: 'metrics', status: 'unsupported',
      source: provider === 'aliyun' ? 'Aliyun E2B-compatible API' : 'Custom E2B API',
      sandboxId, queriedAt, range: request.range, samples: [],
      message: provider === 'aliyun'
        ? '本插件尚未验证 Aliyun GetMetricData 与 E2B metrics 的兼容性。'
        : '此自定义服务未声明 E2B 官方 metrics 能力。',
      requiredCapability: '经服务商确认并验证的 sandbox metrics API',
    }
  }
  if (request.kind === 'usage') {
    const ali = provider === 'aliyun'
    return {
      kind: 'usage', status: ali ? 'not-configured' : 'unsupported',
      source: ali ? 'Aliyun GetResourceUsage' : 'Custom E2B API', queriedAt, range: request.range,
      message: ali ? '未配置 Aliyun 管理凭据和用量查询授权。' : '此自定义服务未声明聚合用量 API。',
      requiredCapability: ali ? 'Aliyun GetResourceUsage 只读授权及独立管理凭据' : '经服务商确认的聚合 usage API',
    }
  }
  const ali = provider === 'aliyun'
  return {
    kind: 'logs', status: ali ? 'not-configured' : 'unsupported',
    source: ali ? 'Aliyun SLS' : 'Custom E2B API', sandboxId, queriedAt,
    range: request.range, keyword: request.keyword, logs: [], truncated: false,
    message: ali ? '未配置 SLS project、logstore 和 sandbox ID 关联字段。' : '此自定义服务未声明 E2B 官方历史日志能力。',
    requiredCapability: ali ? 'SLS 查询凭据、project/logstore 及可核实的 sandbox ID 字段' : '经服务商确认的 sandbox logs API',
  }
}
