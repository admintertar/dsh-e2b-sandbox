/** Pure projection of sandbox metadata and tool activity into a Session panel row. */
import type { SessionPanelActivityItem } from '@deepseek-ai/dsh-client-ui-session-panel/client'
import type { PanelActivity, PanelSnapshot } from '../panel-types.js'
import type { E2bSettingsKey } from './locales.ts'

/** Translation function used by the pure panel projection. */
export type PanelTranslate = (key: E2bSettingsKey) => string

export function duration(ms: number, t: PanelTranslate): string {
  if (!Number.isFinite(ms)) return '—'
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return Math.floor(hours / 24) + t('panel.day') + hours % 24 + t('panel.hour')
  if (hours) return hours + t('panel.hour') + minutes % 60 + t('panel.minute')
  if (minutes) return minutes + t('panel.minute') + seconds % 60 + t('panel.second')
  return seconds + t('panel.second')
}

export function renewalEstimate(minutesText: string, endAt: string, now = Date.now()) {
  const minutes = Number(minutesText)
  const timeoutMs = minutes * 60_000
  const estimatedEnd = now + timeoutMs
  const currentExpiry = Date.parse(endAt)
  const expiryUnknown = !Number.isFinite(currentExpiry)
  const valid = Number.isSafeInteger(minutes) && minutes >= 1 && Number.isSafeInteger(timeoutMs)
    && Number.isFinite(new Date(estimatedEnd).getTime())
  const shortening = valid && !expiryUnknown && estimatedEnd < currentExpiry
  return {
    timeoutMs, estimatedEnd, currentExpiry, valid, shortening,
    confirmationRequired: valid && (expiryUnknown || shortening), expiryUnknown,
  }
}

const TOOL_LABELS: Record<string, E2bSettingsKey> = {
  e2b_create_sandbox: 'panel.create',
  e2b_connect_sandbox: 'panel.connect',
  e2b_list_sandboxes: 'panel.list',
  e2b_get_sandbox_info: 'panel.info',
  e2b_pause_sandbox: 'panel.pause',
  e2b_resume_sandbox: 'panel.resume',
  e2b_renew_sandbox: 'panel.renew',
  e2b_destroy_sandbox: 'panel.destroy',
  e2b_run_command: 'panel.run',
  e2b_background_task: 'panel.background',
  e2b_read_file: 'panel.read',
  e2b_write_file: 'panel.write',
  e2b_upload_workspace: 'panel.upload',
}

const STATUS_LABELS: Record<PanelActivity['status'], E2bSettingsKey> = {
  running: 'panel.running',
  done: 'panel.done',
  failed: 'panel.failed',
  canceled: 'panel.canceled',
}

/** Translate a known E2B tool name without exposing command arguments or file contents. */
export function panelToolLabel(tool: string, t: PanelTranslate): string {
  const key = Object.hasOwn(TOOL_LABELS, tool) ? TOOL_LABELS[tool] : undefined
  return t(key ?? 'panel.other')
}

function shortId(id: string) {
  return id.length > 14 ? id.slice(0, 6) + '…' + id.slice(-5) : id
}

/** Only one row per Session. Host expires the transient result after four seconds. */
export function panelItems(snapshot: PanelSnapshot | undefined, t: PanelTranslate, locale?: string): readonly SessionPanelActivityItem[] {
  if (!snapshot) return []
  const { sandbox, activities } = snapshot
  const visible = activities.filter(item => !sandbox || !item.sandboxId || item.sandboxId === sandbox.sandboxId
    || item.tool === 'e2b_connect_sandbox' || item.tool === 'e2b_get_sandbox_info')
  const running = visible.filter(item => item.status === 'running')
  const active = running.find(item => item.sandboxId === sandbox?.sandboxId) ?? running[0]
  const activity = active ?? visible[0]
  if (!activity && !sandbox) return []

  const state = t(sandbox?.state === 'running' ? 'panel.running' : sandbox?.state === 'paused' ? 'panel.paused' : 'panel.unknown')
  const statusText = activity ? t(STATUS_LABELS[activity.status]) : state
  const description: string[] = []
  if (sandbox) {
    if (state !== statusText) description.push(state)
    description.push(t(sandbox.provider === 'aliyun' ? 'aliyun' : 'custom'))
    if (sandbox.region) description.push(t('panel.region') + ': ' + sandbox.region)
    if (sandbox.templateId) description.push(t('template') + ': ' + sandbox.templateId)
    if (sandbox.state === 'paused') description.push(t('panel.pausedStorage'), t('panel.autoResumeHint'))
    // Render the Host timestamp in the viewer's time zone, keeping seconds for short leases.
    const expiry = new Date(sandbox.endAt)
    if (Number.isFinite(expiry.getTime())) {
      const local = expiry.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })
      description.push(t('panel.endAt') + ': ' + local)
    }
  }
  let label = state
  if (activity) {
    label = panelToolLabel(activity.tool, t)
    const upload = activity.tool === 'e2b_upload_workspace' ? activity.upload : undefined
    if (upload && activity.status === 'failed') label = t('panel.uploadIncomplete')
    else if (upload && activity.status === 'canceled') label = t('panel.uploadCanceled')
    else if (activity.outcome === 'duplicates') label = t('panel.duplicates')
    else if (upload?.cancelRequested && activity.status === 'done') label = t('panel.uploadDoneAfterStop')
    else if (running.length > 1) label += ' · ' + running.length + ' ' + t('panel.operations')
    else if (!active) label += ' · ' + statusText
    if (activity.sandboxId && activity.sandboxId !== sandbox?.sandboxId) {
      description.push(t('panel.target') + ': ' + activity.sandboxId)
    }
  }
  // A lookup or unsuccessful connection to B leaves A selected. Show B in details.
  const target = sandbox?.sandboxId ?? activity?.sandboxId
  if (sandbox && activity?.sandboxId && activity.sandboxId !== sandbox.sandboxId) {
    label += ' (' + shortId(activity.sandboxId) + ')'
  }
  const startedAt = Date.parse(sandbox?.startedAt ?? '')
  const stoppedAt = sandbox?.state === 'paused' ? Date.parse(sandbox.pausedAt ?? '') : NaN
  const elapsed = (sandbox?.state === 'running' ? Date.now() : stoppedAt) - startedAt
  const operationDuration = activity?.endedAt === undefined ? undefined : Math.max(0, activity.endedAt - activity.startedAt)
  return [{
    id: 'current',
    status: activity?.status ?? 'inactive',
    text: target ? shortId(target) + ' · ' + label : label,
    time: sandbox ? duration(elapsed, t) : null,
    action: sandbox ? { kind: 'expand' } : undefined,
    details: {
      title: sandbox?.sandboxId ?? target ?? label,
      statusText,
      description,
      usage: operationDuration === undefined ? undefined : { durationMs: operationDuration },
    },
  }]
}
