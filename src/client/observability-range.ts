import type { ObservationRequest, TimeRange } from '../observability/types.js'

type Kind = ObservationRequest['kind']

export function observationRange(kind: Kind, duration: number, start: string, end: string, now: number): TimeRange | undefined {
  const endTime = duration === -1 ? Date.parse(end.endsWith('Z') ? end : end + 'Z') : kind === 'usage' ? Math.floor(now / 3_600_000) * 3_600_000 : Math.floor(now / 1000) * 1000
  const startTime = duration === -1 ? Date.parse(start.endsWith('Z') ? start : start + 'Z') : endTime - duration
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || startTime < 0 || startTime >= endTime
    || endTime > now) return undefined
  if (kind === 'usage' && (endTime - startTime > 7 * 86_400_000 || startTime % 3_600_000 || endTime % 3_600_000
    || endTime > Math.floor(now / 3_600_000) * 3_600_000)) return undefined
  return { start: startTime, end: endTime }
}
