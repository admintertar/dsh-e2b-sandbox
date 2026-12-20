import type { ObservationRequest, ObservationResult, TimeRange } from './types.js'

function validRange(range: TimeRange): boolean {
  return Number.isSafeInteger(range?.start) && Number.isSafeInteger(range.end)
    && range.start >= 0 && range.end > range.start && range.end <= 8.64e15
}

export function observationRequest(value: unknown): ObservationRequest {
  const input = value as ObservationRequest
  if (!input || !['metrics', 'logs', 'usage'].includes(input.kind) || !validRange(input.range)
    || input.range.end > Date.now() + 60_000 || typeof input.keyword !== 'string' || input.keyword.length > 256
    || (input.kind !== 'logs' && input.keyword) || Object.keys(input).some(key => !['kind', 'range', 'keyword'].includes(key))) {
    throw new TypeError('Invalid E2B observability query')
  }
  const { start, end } = input.range
  if (input.kind === 'usage' && (start % 3_600_000 || end % 3_600_000 || end > Date.now() || end - start > 7 * 86_400_000)) {
    throw new TypeError('Invalid usage interval')
  }
  return { kind: input.kind, range: { start, end }, keyword: input.keyword }
}

function numeric(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0)
}

function strings(value: unknown): boolean {
  return value === undefined || (Array.isArray(value) && value.every(item => typeof item === 'string'))
}

export function observationResult(value: unknown): ObservationResult {
  const result = value as ObservationResult
  const statuses = ['ready', 'empty', 'not-configured', 'permission-denied', 'unsupported', 'failed']
  if (!result || !statuses.includes(result.status) || typeof result.source !== 'string' || !validRange(result.range)
    || typeof result.queriedAt !== 'string' || !Number.isFinite(Date.parse(result.queriedAt))
    || (result.message !== undefined && typeof result.message !== 'string')
    || (result.requiredCapability !== undefined && typeof result.requiredCapability !== 'string')) {
    throw new TypeError('Invalid E2B observability response')
  }
  if (result.kind === 'usage') {
    if ('sandboxId' in result || !strings(result.missingUsageNames)
      || (result.aggregateScope !== undefined && typeof result.aggregateScope !== 'string')
      || (result.measurements !== undefined && (!Array.isArray(result.measurements) || !result.measurements.every(item =>
        item?.dimension === 'teamID' && result.aggregateScope === 'Team ' + item.dimensionValue
        && typeof item.usageName === 'string' && typeof item.unit === 'string' && numeric(item.total))))) {
      throw new TypeError('Invalid usage response')
    }
    return result
  }
  if (typeof result.sandboxId !== 'string' || !result.sandboxId) throw new TypeError('Missing sandbox ID')
  const inRange = (time: string) => typeof time === 'string' && Date.parse(time) >= result.range.start && Date.parse(time) < result.range.end
  if (result.kind === 'logs' && typeof result.keyword === 'string' && typeof result.truncated === 'boolean'
    && Array.isArray(result.logs) && result.logs.every(item => inRange(item?.timestamp)
      && typeof item.level === 'string' && typeof item.message === 'string')) return result
  if (result.kind === 'metrics' && numeric(result.allocation?.cpuCount) && numeric(result.allocation?.memoryMB)
    && numeric(result.periodSeconds) && strings(result.missingFields) && Array.isArray(result.samples)
    && result.samples.every(item => inRange(item?.timestamp) && Object.entries(item).every(([key, field]) =>
      key === 'timestamp' || numeric(field)))) return result
  throw new TypeError('Invalid sandbox observation')
}
