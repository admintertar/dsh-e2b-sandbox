import type { ObservationResult, ObservationStatus } from '../observability/types.js'
import type { ObservationCopyKey, ObservationTranslate } from './observability-copy.js'

const mono = { margin: 0, overflowX: 'auto' as const, fontFamily: 'var(--dsw-font-mono)' }

export function ObservationResultView({ result, t }: { result: ObservationResult; t: ObservationTranslate }) {
  return <div style={{ display: 'grid', gap: 8, minWidth: 0, font: 'var(--dsw-font-xs-13)' }}>
    <dl style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '3px 10px', margin: 0 }}>
      <dt>{t('obs.source')}</dt><dd style={{ margin: 0 }}>{result.source}</dd>
      <dt>{t('obs.queriedAt')}</dt><dd style={{ margin: 0 }}><time dateTime={result.queriedAt}>{formatUtc(result.queriedAt)}</time></dd>
      <dt>{t('obs.scope')}</dt><dd style={{ margin: 0 }}><code>{result.kind === 'usage' ? result.aggregateScope ?? '—' : result.sandboxId}</code></dd>
      <dt>{t('obs.range')}</dt><dd style={{ margin: 0 }}>{formatUtc(result.range.start)} – {formatUtc(result.range.end)}</dd>
    </dl>
    <div role={result.status === 'ready' || result.status === 'empty' ? 'status' : 'alert'}>
      {statusText(result.status, t)} {result.message}
    </div>
    {result.kind === 'metrics' && <MetricsView result={result} t={t} />}
    {result.kind === 'logs' && <LogsView result={result} t={t} />}
    {result.kind === 'usage' && <>
      <p role="note">{t('obs.aggregateDisclaimer')}</p>
      {!!result.missingUsageNames?.length && <p role="status">{t('obs.missing')}　{result.missingUsageNames.join(', ')}</p>}
      <pre aria-label={t('obs.usageChart')} style={mono}>
        {t('obs.usageChart') + '\n' + t('obs.columns') + '\n'
          + (result.measurements?.map(item => item.dimension + '=' + item.dimensionValue + '  '
            + item.usageName + '  ' + (item.total ?? '—') + ' ' + item.unit).join('\n') || '—')}
      </pre>
    </>}
    {result.requiredCapability && <p>{t('obs.required')}　{result.requiredCapability}</p>}
  </div>
}

function MetricsView({ result, t }: { result: Extract<ObservationResult, { kind: 'metrics' }>; t: ObservationTranslate }) {
  const latest = result.samples.at(-1)
  const graph = result.samples.slice(-12).map(sample => {
    const value = sample.cpuPercent
    const bar = value === undefined ? '—' : '█'.repeat(Math.min(20, Math.round(value / 5)))
    return formatUtc(sample.timestamp) + ' │ ' + bar.padEnd(20) + ' ' + percent(value)
  }).join('\n')
  return <div style={{ display: 'grid', gap: 6 }}>
    <div>{t('obs.allocation')}　{result.allocation?.cpuCount ?? '—'} vCPU　{result.allocation?.memoryMB === undefined
      ? '—' : result.allocation.memoryMB.toLocaleString() + ' MB (memoryMB)'}
      {result.allocationUnavailable ? ' · ' + t('obs.allocationUnavailable') : ''}</div>
    <div>{t('obs.current')}　{latest ? formatUtc(latest.timestamp) : t('obs.noSample')}</div>
    <div>CPU {percent(latest?.cpuPercent)}　{t('obs.memory')} {metricBytes(latest?.memoryUsedBytes, latest?.memoryTotalBytes)}　{t('obs.disk')} {metricBytes(latest?.diskUsedBytes, latest?.diskTotalBytes)}</div>
    {!!result.missingFields?.length && <div role="status">{t('obs.missing')}　{result.missingFields.join(', ')}</div>}
    <pre aria-label={t('obs.cpuChart')} style={mono}>
      {t('obs.cpuChart') + ' %\n' + (graph || '—') + '\nUTC                      0 ├────────────────────┤ 100%'}
    </pre>
  </div>
}

function LogsView({ result, t }: { result: Extract<ObservationResult, { kind: 'logs' }>; t: ObservationTranslate }) {
  return <div style={{ display: 'grid', gap: 4 }}>
    <div>{t('obs.keyword')}　{result.keyword || t('obs.anyKeyword')}</div>
    {result.truncated && <p role="status">{t('obs.truncated')}</p>}
    <pre aria-label={t('obs.logs')} style={{ ...mono, maxHeight: 260, whiteSpace: 'pre-wrap' }}>
      {result.logs.length > 0
        ? result.logs.map(log => formatUtc(log.timestamp) + ' │ ' + log.level.padEnd(7) + ' ' + log.message).join('\n')
        : formatUtc(result.queriedAt) + ' │ ' + statusText(result.status, t)}
    </pre>
  </div>
}

function metricBytes(value?: number, total?: number): string {
  const used = value === undefined ? '—' : formatBytes(value)
  return used + ' / ' + (total === undefined ? '—' : formatBytes(total))
}

function formatBytes(value: number): string {
  return (value / (1024 ** 3)).toFixed(2) + ' GiB'
}

function percent(value?: number): string {
  return value === undefined ? '—' : value.toFixed(1) + '%'
}

export function formatUtc(value: string | number): string {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString().replace('T', ' ').replace('Z', ' UTC') : '—'
}

function statusText(status: ObservationStatus, t: ObservationTranslate): string {
  return t(('obs.' + status) as ObservationCopyKey)
}
