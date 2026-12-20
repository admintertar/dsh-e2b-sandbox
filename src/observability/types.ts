export type ObservationStatus =
  | 'ready'
  | 'empty'
  | 'not-configured'
  | 'permission-denied'
  | 'unsupported'
  | 'failed'

export interface TimeRange {
  readonly start: number
  readonly end: number
}

export interface MetricSample {
  readonly timestamp: string
  readonly cpuPercent?: number
  readonly memoryPercent?: number
  readonly diskPercent?: number
  readonly cpuCount?: number
  readonly memoryUsedBytes?: number
  readonly memoryTotalBytes?: number
  readonly memoryCacheBytes?: number
  readonly diskUsedBytes?: number
  readonly diskTotalBytes?: number
}

export interface MetricsResult {
  readonly kind: 'metrics'
  readonly status: ObservationStatus
  readonly source: string
  readonly sandboxId: string
  readonly queriedAt: string
  readonly range: TimeRange
  readonly periodSeconds?: number
  readonly allocation?: { readonly cpuCount?: number; readonly memoryMB?: number }
  readonly allocationUnavailable?: boolean
  readonly missingFields?: readonly string[]
  readonly samples: readonly MetricSample[]
  readonly message?: string
  readonly requiredCapability?: string
}

export interface SandboxLog {
  readonly timestamp: string
  readonly level: string
  readonly message: string
}

export interface LogsResult {
  readonly kind: 'logs'
  readonly status: ObservationStatus
  readonly source: string
  readonly sandboxId: string
  readonly queriedAt: string
  readonly range: TimeRange
  readonly keyword: string
  readonly logs: readonly SandboxLog[]
  readonly truncated: boolean
  readonly message?: string
  readonly requiredCapability?: string
}

export interface UsageResult {
  readonly kind: 'usage'
  readonly status: ObservationStatus
  readonly source: string
  readonly queriedAt: string
  readonly range: TimeRange
  readonly aggregateScope?: string
  readonly measurements?: readonly UsageMeasurement[]
  readonly missingUsageNames?: readonly string[]
  readonly message: string
  readonly requiredCapability?: string
}

export type UsageDimension = 'teamID' | 'templateID' | 'snapshotID' | 'sandboxPlan'

export interface UsageBucket {
  readonly start: string
  readonly end: string
  readonly total: number
}

export interface UsageMeasurement {
  readonly dimension: UsageDimension
  readonly dimensionValue: string
  readonly usageName: string
  readonly unit: string
  readonly total?: number
  readonly buckets: readonly UsageBucket[]
}

export type ObservationResult = MetricsResult | LogsResult | UsageResult

export interface ObservationRequest {
  readonly kind: 'metrics' | 'logs' | 'usage'
  readonly range: TimeRange
  readonly keyword: string
}
