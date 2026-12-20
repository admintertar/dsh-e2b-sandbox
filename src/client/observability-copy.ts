/** Observability copy stays independent of the shared settings and panel entry points. */
export const observationEn = {
  'obs.title': 'More · monitoring, history and usage', 'obs.metrics': 'Monitoring', 'obs.logs': 'Historical logs', 'obs.usage': 'Usage',
  'obs.range': 'Interval [start, end)', 'obs.last30m': 'Last 30 minutes', 'obs.last6h': 'Last 6 hours', 'obs.last24h': 'Last 24 hours',
  'obs.custom': 'Custom UTC interval', 'obs.start': 'Start (UTC)', 'obs.end': 'End (UTC)', 'obs.invalidRange': 'Choose a valid interval. Usage is limited to 7 days.',
  'obs.usageRange': 'Usage requires completed UTC hours. Recent totals may be delayed.',
  'obs.query': 'Query', 'obs.keyword': 'Keyword', 'obs.anyKeyword': 'Any', 'obs.loading': 'Querying…',
  'obs.source': 'Source', 'obs.queriedAt': 'Queried at', 'obs.scope': 'Scope',
  'obs.allocation': 'Allocated · Sandbox metadata', 'obs.current': 'Latest sample', 'obs.cpuChart': 'Last 12 samples', 'obs.period': 'Average interval (s)', 'obs.missingTotals': 'Totals unavailable',
  'obs.memory': 'Memory', 'obs.disk': 'Disk', 'obs.required': 'Required capability', 'obs.ready': 'Available',
  'obs.empty': 'No matching data', 'obs.not-configured': 'Not configured', 'obs.permission-denied': 'Permission denied',
  'obs.unsupported': 'Unsupported / unverified', 'obs.failed': 'Query failed',
  'obs.truncated': 'Results may be incomplete. Narrow the interval or keyword.',
  'obs.remoteFailed': 'Unable to query. Check session access and connection.',
  'obs.aggregateDisclaimer': 'Aggregated usage does not represent an individual sandbox bill.',
  'obs.allocationUnavailable': 'Allocation metadata is incomplete', 'obs.usageChart': 'Aggregate totals',
  'obs.missing': 'Missing fields in latest sample', 'obs.noSample': 'No sample available',
  'obs.noQuery': 'Choose an interval and query this source.', 'obs.columns': 'Dimension / usage / total / unit',
} as const

export type ObservationCopyKey = keyof typeof observationEn
export type ObservationTranslate = (key: ObservationCopyKey) => string

export const observationZh: Record<ObservationCopyKey, string> = {
  'obs.title': '更多 · 监控、历史日志与用量', 'obs.metrics': '资源监控', 'obs.logs': '历史日志', 'obs.usage': '用量',
  'obs.range': '查询区间 [开始, 结束)', 'obs.last30m': '最近 30 分钟', 'obs.last6h': '最近 6 小时', 'obs.last24h': '最近 24 小时',
  'obs.custom': '自定义 UTC 区间', 'obs.start': '开始（UTC）', 'obs.end': '结束（UTC）', 'obs.invalidRange': '请选择有效的查询区间。用量区间最多 7 天。',
  'obs.usageRange': '用量仅查询已结束的 UTC 整点小时，最近累计值可能延迟。',
  'obs.query': '查询', 'obs.keyword': '关键词', 'obs.anyKeyword': '不限', 'obs.loading': '正在查询…',
  'obs.source': '数据来源', 'obs.queriedAt': '查询时间', 'obs.scope': '范围',
  'obs.allocation': '分配规格 · Sandbox 元数据', 'obs.current': '最新样本', 'obs.cpuChart': '最近 12 个采样点', 'obs.period': '平均周期（秒）', 'obs.missingTotals': '缺少累计值',
  'obs.memory': '内存', 'obs.disk': '磁盘', 'obs.required': '所需能力', 'obs.ready': '可用',
  'obs.empty': '无匹配数据', 'obs.not-configured': '未配置', 'obs.permission-denied': '权限不足',
  'obs.unsupported': '不支持或尚未验证', 'obs.failed': '查询失败',
  'obs.truncated': '结果可能不完整，请缩小时间范围或调整关键词。',
  'obs.remoteFailed': '无法查询，请检查会话访问权限和连接状态。',
  'obs.aggregateDisclaimer': '聚合用量不代表任何单个沙箱的精确账单。',
  'obs.allocationUnavailable': '分配规格元数据不完整', 'obs.usageChart': '聚合累计用量',
  'obs.missing': '最新样本缺少字段', 'obs.noSample': '暂无可用采样',
  'obs.noQuery': '选择时间区间后查询此数据源。', 'obs.columns': '维度 / 用量项 / 累计值 / 单位',
}
