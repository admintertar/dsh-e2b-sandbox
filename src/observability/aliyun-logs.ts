import type { LogsQuery } from './provider.js'
import type { LogsResult, SandboxLog } from './types.js'
import { slsLogsRequest, type ManagementCredentials } from './aliyun-request.js'

export interface SlsCollection {
  readonly region: string
  readonly project: string
  readonly logstore: string
  /** A trusted collector must extract and index this field as the unique Sandbox ID. */
  readonly sandboxIdField: 'sandboxID' | 'sandboxId' | 'sandbox_id'
}

const limit = 1000
const identityFields = ['sandboxID', 'sandboxId', 'sandbox_id']

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseLogs(body: unknown, collection: SlsCollection, credentials: ManagementCredentials, query: LogsQuery): SandboxLog[] {
  if (!record(body) || !Array.isArray(body.data) || body.data.length > limit) throw new Error('Invalid SLS response')
  return body.data.flatMap((entry: unknown) => {
    if (!record(entry) || entry[collection.sandboxIdField] !== query.sandboxId
      || identityFields.some(field => entry[field] !== undefined && entry[field] !== query.sandboxId)
      || typeof entry.message !== 'string'
      || (typeof entry.__time__ !== 'string' && typeof entry.__time__ !== 'number')
      || (entry.level !== undefined && typeof entry.level !== 'string')) throw new Error('Invalid SLS identity or record')
    const timestamp = Number(entry.__time__) * 1000
    if (!Number.isFinite(timestamp) || !Number.isFinite(new Date(timestamp).getTime())) throw new Error('Invalid SLS timestamp')
    if (timestamp < query.range.start || timestamp >= query.range.end || !entry.message.includes(query.keyword)) return []
    const redact = (value: string) => value.replaceAll(credentials.accessKeyId, '[REDACTED]')
      .replaceAll(credentials.accessKeySecret, '[REDACTED]')
    return [{
      timestamp: new Date(timestamp).toISOString(), level: redact(typeof entry.level === 'string' ? entry.level : 'unknown'),
      message: redact(entry.message),
    }]
  }).sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp))
}

/** A valid SLS setup is explicit. instanceID and unstructured ID substrings cannot establish ownership. */
export async function queryAliyunLogs(
  collection: SlsCollection, credentials: ManagementCredentials, query: LogsQuery,
): Promise<LogsResult> {
  const base = {
    kind: 'logs' as const, source: 'Aliyun SLS · ' + collection.project + '/' + collection.logstore,
    sandboxId: query.sandboxId, queriedAt: new Date().toISOString(), range: query.range, keyword: query.keyword,
    logs: [] as SandboxLog[], truncated: false,
  }
  try {
    query.signal.throwIfAborted()
    if (!identityFields.includes(collection.sandboxIdField) || !/^[a-zA-Z0-9_-]{1,128}$/.test(query.sandboxId)
      || !Number.isSafeInteger(query.range.start) || !Number.isSafeInteger(query.range.end)
      || query.range.start < 0 || query.range.start >= query.range.end
      || query.keyword.length > 256 || /[\r\n\u0000-\u001f]/.test(query.keyword)) throw new Error('Invalid SLS query')
    const escapedKeyword = query.keyword.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
    const response = await slsLogsRequest(collection.region, collection.project, collection.logstore, credentials, {
      type: 'log', from: String(Math.floor(query.range.start / 1000)), to: String(Math.ceil(query.range.end / 1000)),
      query: collection.sandboxIdField + ': "' + query.sandboxId + '"'
        + (escapedKeyword ? ' and message: "' + escapedKeyword + '"' : ''),
      line: String(limit), offset: '0', reverse: 'false',
    }, query.signal)
    query.signal.throwIfAborted()
    if (response.status === 401 || response.status === 403) {
      return { ...base, status: 'permission-denied', message: '管理凭据没有当前 SLS logstore 的日志读取权限。', requiredCapability: 'log:GetLogStoreLogs' }
    }
    const body: unknown = await response.json()
    query.signal.throwIfAborted()
    if (!response.ok) {
      if (record(body) && ['ProjectNotExist', 'LogStoreNotExist', 'IndexConfigNotExist'].includes(String(body.errorCode))) {
        return {
          ...base, status: 'not-configured', message: '配置的 SLS project、logstore 或索引不存在。',
          requiredCapability: '已启用的 SLS 采集与唯一 sandbox ID 精确索引',
        }
      }
      throw new Error('SLS request failed')
    }
    const logs = parseLogs(body, collection, credentials, query)
    const truncated = (body as { data: unknown[] }).data.length >= limit || response.headers.get('x-log-progress') !== 'Complete'
    return {
      ...base, status: logs.length ? 'ready' : 'empty', logs, truncated,
      ...(!logs.length ? { message: truncated ? '已返回部分中没有匹配日志，查询结果尚不完整。' : '此区间和关键词没有匹配的沙箱日志。' } : {}),
    }
  } catch {
    query.signal.throwIfAborted()
    return { ...base, status: 'failed', message: 'SLS 查询失败，请检查配置、沙箱精确关联字段和服务响应。' }
  }
}
