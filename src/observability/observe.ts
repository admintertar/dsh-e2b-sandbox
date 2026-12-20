import type { Context } from '@deepseek-ai/cordis'
import type { Sandbox } from 'e2b'
import type { ResolvedConfig } from '../config.js'
import { queryAliyunLogs, type SlsCollection } from './aliyun-logs.js'
import { queryAliyunMetrics } from './aliyun-metrics.js'
import { aliyunRegion } from './aliyun-request.js'
import { queryAliyunUsage } from './aliyun-usage.js'
import { resolveManagementCredentials } from './credentials.js'
import { queryMetrics, supportsOfficialE2b } from './e2b.js'
import { unavailableObservation, type ObservabilityProvider } from './provider.js'
import type { MetricsResult, ObservationRequest, ObservationResult } from './types.js'

export interface ObservationSettings {
  readonly monitoringTeamId?: string
  readonly slsProject?: string
  readonly slsLogstore?: string
  readonly slsSandboxIdField?: string
}

export interface ObservationContext {
  readonly host: Pick<Context, 'credentials'>
  readonly settings: ResolvedConfig & ObservationSettings
  readonly sandbox: Sandbox
  readonly info: { sandboxId: string; templateId: string; cpuCount?: number; memoryMB?: number }
  readonly officialLogs: NonNullable<ObservabilityProvider['queryLogs']>
  readonly managementAllowed: boolean
  readonly assertCurrent: () => void
  readonly signal: AbortSignal
}

function collection(settings: ObservationSettings, region: string): SlsCollection | undefined {
  const { slsProject: project, slsLogstore: logstore, slsSandboxIdField: sandboxIdField } = settings
  if (!project || !logstore || (sandboxIdField !== 'sandboxID' && sandboxIdField !== 'sandboxId'
    && sandboxIdField !== 'sandbox_id')) return undefined
  return { region, project, logstore, sandboxIdField }
}

function withAllocation(result: MetricsResult, info: ObservationContext['info']): MetricsResult {
  const { cpuCount, memoryMB } = info
  return { ...result, allocation: { cpuCount, memoryMB }, allocationUnavailable: cpuCount === undefined || memoryMB === undefined }
}

async function nativeObservation(
  context: ObservationContext, request: ObservationRequest, region: string,
): Promise<ObservationResult> {
  const { info, settings, signal } = context
  const { sandboxId, templateId } = info
  const { kind, range, keyword } = request
  const teamId = settings.monitoringTeamId?.trim()
  const sls = collection(settings, region)
  const unavailable = unavailableObservation(request, sandboxId, 'aliyun', new Date().toISOString())
  if (!context.managementAllowed) {
    return { ...unavailable, status: 'permission-denied', message: '需要 DSH 所有者的管理查询授权。', requiredCapability: 'DSH owner' }
  }
  if (kind === 'logs' ? !sls : !teamId || (kind === 'metrics' && !templateId)) return unavailable
  let credentials
  try {
    credentials = await resolveManagementCredentials(context.host)
  } catch {
    signal.throwIfAborted()
    return { ...unavailable, status: 'failed', message: 'DSH 管理凭据读取失败。' }
  }
  context.assertCurrent()
  signal.throwIfAborted()
  if (!credentials) return { ...unavailable, message: '请在阿里云设置中配置独立管理凭据。' }
  if (kind === 'logs' && sls) return queryAliyunLogs(sls, credentials, { sandboxId, range, keyword, signal })
  if (!teamId) return unavailable
  if (kind === 'usage') {
    return queryAliyunUsage(region, teamId, credentials, { range, groupBy: 'teamID', filters: { teamID: teamId }, signal })
  }
  return queryAliyunMetrics(region, credentials, { teamID: teamId, templateID: templateId, sandboxID: sandboxId }, range, signal)
}

/** Only Host-selected identities and profiles determine the endpoint, credentials and scope. */
export async function observeSandbox(context: ObservationContext, request: ObservationRequest): Promise<ObservationResult> {
  const { settings, sandbox, info, signal } = context
  const { apiUrl, domain, provider = 'custom' } = settings
  signal.throwIfAborted()
  context.assertCurrent()
  if (sandbox.sandboxId !== info.sandboxId) throw new Error('Sandbox selection mismatch')
  const region = aliyunRegion(apiUrl, domain, provider)
  const official = provider === 'custom' && supportsOfficialE2b(apiUrl, domain)
  let result: ObservationResult
  if (region) {
    result = await nativeObservation(context, request, region)
  } else if (official && request.kind === 'metrics') {
    result = await queryMetrics(sandbox, info.sandboxId, request.range, signal)
  } else if (official && request.kind === 'logs') {
    result = await context.officialLogs({ sandboxId: info.sandboxId, range: request.range, keyword: request.keyword, signal })
  } else {
    result = unavailableObservation(request, info.sandboxId, 'custom', new Date().toISOString())
    if (official) result = { ...result, source: 'E2B Sandbox API', message: 'E2B Sandbox API 未提供此聚合用量查询。' }
    if (provider === 'aliyun') result = { ...result, source: 'Aliyun', message: '当前地域或服务地址未验证。', requiredCapability: 'Aliyun public endpoint' }
  }
  signal.throwIfAborted()
  context.assertCurrent()
  return result.kind === 'metrics' && !official ? withAllocation(result, info) : result
}
