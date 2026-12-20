import { useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ObservationRequest, ObservationResult, ObservationStatus } from '../observability/types.js'

type ObservationCopyKey =
  | 'obs.title' | 'obs.metrics' | 'obs.logs' | 'obs.usage' | 'obs.range' | 'obs.last30m' | 'obs.last6h' | 'obs.last24h'
  | 'obs.query' | 'obs.keyword' | 'obs.anyKeyword' | 'obs.loading' | 'obs.source' | 'obs.queriedAt' | 'obs.scope'
  | 'obs.allocation' | 'obs.current' | 'obs.cpuChart' | 'obs.memory' | 'obs.disk' | 'obs.required' | 'obs.ready'
  | 'obs.empty' | 'obs.not-configured' | 'obs.permission-denied' | 'obs.unsupported' | 'obs.failed' | 'obs.truncated'
  | 'obs.remoteFailed' | 'obs.aggregateDisclaimer' | 'obs.allocationUnavailable' | 'obs.usageChart'
type Translate = (key: ObservationCopyKey) => string
type Kind = 'metrics' | 'logs' | 'usage'
type Observe = (
  sessionId: string, sandboxId: string, selectionId: string, request: ObservationRequest, signal: AbortSignal,
) => Promise<RemoteResult<ObservationResult>>

export function ObservabilityPanel({
  sessionId, sandboxId, selectionId, observe, t,
}: {
  sessionId: string
  sandboxId: string
  selectionId: string
  observe: Observe
  t: Translate
}) {
  const [tab, setTab] = useState<Kind>('metrics')
  const [rangeMs, setRangeMs] = useState(30 * 60_000)
  const [keyword, setKeyword] = useState('')
  const [result, setResult] = useState<ObservationResult>()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function query(kind: Kind = tab) {
    const end = Date.now()
    const range = { start: end - rangeMs, end }
    setPending(true)
    setFailed(false)
    try {
      const response = await observe(sessionId, sandboxId, selectionId, {
        kind, range, keyword: keyword.trim(),
      }, AbortSignal.timeout(30_000))
      if (!response.ok) {
        setFailed(true)
        setResult(undefined)
      } else {
        setResult(response.value)
      }
    } catch {
      setFailed(true)
      setResult(undefined)
    } finally {
      setPending(false)
    }
  }

  useEffect(() => { void query('metrics') }, [selectionId])

  const active = result?.kind === tab ? result : undefined
  return <section style={{ display: 'grid', gap: 10, padding: '8px 0 4px' }} aria-label={t('obs.title')}>
    <div role="tablist" aria-label={t('obs.title')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {(['metrics', 'logs', 'usage'] as const).map(kind => (
        <Button key={kind} size="sm" variant="outline" role="tab"
          aria-selected={tab === kind} onClick={() => { setTab(kind); setResult(undefined); void query(kind) }}>
          {tab === kind ? '● ' : ''}{t(kind === 'metrics' ? 'obs.metrics' : kind === 'logs' ? 'obs.logs' : 'obs.usage')}
        </Button>
      ))}
    </div>
    <div style={{ display: 'flex', alignItems: 'end', gap: 8, flexWrap: 'wrap' }}>
      <label style={{ display: 'grid', gap: 3, color: 'var(--dsw-alias-label-secondary)' }}>
        {t('obs.range')}
        <select value={rangeMs} disabled={pending} onChange={event => setRangeMs(Number(event.target.value))}>
          <option value={30 * 60_000}>{t('obs.last30m')}</option>
          <option value={6 * 60 * 60_000}>{t('obs.last6h')}</option>
          <option value={24 * 60 * 60_000}>{t('obs.last24h')}</option>
        </select>
      </label>
      {tab === 'logs' && <label style={{ display: 'grid', gap: 3, flex: '1 1 150px', color: 'var(--dsw-alias-label-secondary)' }}>
        {t('obs.keyword')}
        <input value={keyword} maxLength={256} disabled={pending} onChange={event => setKeyword(event.target.value)} />
      </label>}
      <Button size="sm" variant="outline" disabled={pending} onClick={() => void query()}>
        {pending ? t('obs.loading') : t('obs.query')}
      </Button>
    </div>
    {failed && <p role="alert">{t('obs.remoteFailed')}</p>}
    {pending && <p role="status">{t('obs.loading')}</p>}
    {active && <ObservationResultView result={active} t={t} />}
  </section>
}

function ObservationResultView({ result, t }: { result: ObservationResult; t: Translate }) {
  const usageRows = result.kind === 'usage' && result.measurements?.length
    ? result.measurements.map(item => item.dimension + '=' + item.dimensionValue + '  ' + item.usageName + '  ' + item.total + ' ' + item.unit).join('\n')
    : undefined
  return <div style={{ display: 'grid', gap: 8, minWidth: 0, font: 'var(--dsw-font-xs-13)' }}>
    <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '3px 10px' }}>
      <span>{t('obs.source')}</span><strong>{result.source}</strong>
      <span>{t('obs.queriedAt')}</span><time dateTime={result.queriedAt}>{formatUtc(result.queriedAt)}</time>
      {result.kind !== 'usage' && <>
        <span>{t('obs.scope')}</span><code>{result.sandboxId}</code>
        <span>{t('obs.range')}</span><span>{formatUtc(new Date(result.range.start).toISOString())} – {formatUtc(new Date(result.range.end).toISOString())}</span>
      </>}
    </div>
    {result.kind === 'metrics' && <MetricsView result={result} t={t} />}
    {result.kind === 'logs' && <LogsView result={result} t={t} />}
    {result.kind === 'usage' && <>
      <div>{t('obs.range')}　{formatUtc(new Date(result.range.start).toISOString())} – {formatUtc(new Date(result.range.end).toISOString())}</div>
      {result.aggregateScope && <div>{t('obs.scope')}　{result.aggregateScope}</div>}
      <p role="note">{t('obs.aggregateDisclaimer')}</p>
      <pre aria-label={t('obs.usageChart')} style={{ margin: 0, overflowX: 'auto', fontFamily: 'var(--dsw-font-mono)' }}>
        {t('obs.usageChart') + '\nScope      ' + (result.aggregateScope ?? '—') + '\n'
          + (usageRows ?? 'Dimension / usage / total —') + '\nInterval   '
          + formatUtc(new Date(result.range.start).toISOString()) + ' – ' + formatUtc(new Date(result.range.end).toISOString())}
      </pre>
      <div role={result.status === 'ready' ? 'status' : 'alert'}>{statusText(result.status, t)} {result.message}</div>
    </>}
    {result.status !== 'ready' && result.status !== 'empty' && result.kind === 'metrics'
      && <div role="alert">{statusText(result.status, t)} {result.message}</div>}
    {result.requiredCapability && <p>{t('obs.required')} {result.requiredCapability}</p>}
  </div>
}

function MetricsView({ result, t }: { result: Extract<ObservationResult, { kind: 'metrics' }>; t: Translate }) {
  const latest = result.samples.at(-1)
  const cpu = result.samples.flatMap(sample => typeof sample.cpuPercent === 'number' ? [sample.cpuPercent] : [])
  return <div style={{ display: 'grid', gap: 6 }}>
    <div>{t('obs.allocation')}　{result.allocation?.cpuCount ?? '—'} vCPU　{result.allocation?.memoryMB
      ? result.allocation.memoryMB.toLocaleString() + ' MB' : '—'}{result.allocationUnavailable ? ' · ' + t('obs.allocationUnavailable') : ''}</div>
    <div>{t('obs.current')}　CPU {percent(latest?.cpuPercent)}　{t('obs.memory')} {metricBytes(latest?.memoryUsedBytes, latest?.memoryTotalBytes)}　{t('obs.disk')} {metricBytes(latest?.diskUsedBytes, latest?.diskTotalBytes)}</div>
    {result.missingFields && result.missingFields.length > 0 && <div role="status">Missing metric fields: {result.missingFields.join(', ')}</div>}
    <pre aria-label={t('obs.cpuChart')} style={{ margin: 0, overflowX: 'auto', fontFamily: 'var(--dsw-font-mono)' }}>
      {cpuChart(cpu, t)}
    </pre>
    {result.status === 'empty' && <p role="status">{t('obs.empty')} {result.message}</p>}
  </div>
}

function LogsView({ result, t }: { result: Extract<ObservationResult, { kind: 'logs' }>; t: Translate }) {
  return <div style={{ display: 'grid', gap: 4 }}>
    <div>{t('obs.keyword')}: {result.keyword || t('obs.anyKeyword')}</div>
    {result.truncated && <p role="status">{t('obs.truncated')}</p>}
    {result.logs.length > 0
      ? <pre style={{ margin: 0, maxHeight: 260, overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'var(--dsw-font-mono)' }}>
        {result.logs.map(log => formatUtc(log.timestamp) + '  ' + log.level.padEnd(7) + ' ' + log.message).join('\n')}
      </pre>
      : <pre role="status" style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--dsw-font-mono)' }}>
        {formatUtc(result.queriedAt) + '  ' + statusText(result.status, t) + '\n' + (result.message ?? '')}
      </pre>}
  </div>
}

function metricBytes(value?: number, total?: number): string {
  if (value === undefined) return '—'
  return total === undefined ? formatBytes(value) : formatBytes(value) + ' / ' + formatBytes(total)
}

function formatBytes(value: number): string {
  return (value / (1024 ** 3)).toFixed(2) + ' GiB'
}

function percent(value?: number): string {
  return value === undefined ? '—' : value.toFixed(1) + '%'
}

function formatUtc(value: string): string {
  return new Date(value).toISOString().replace('T', ' ').replace('.000Z', ' UTC').replace('Z', ' UTC')
}

function cpuChart(values: number[], t: Translate): string {
  const graph = values.slice(-48).map(value => ' ▁▂▃▄▅▆▇█'[Math.max(0, Math.min(8, Math.round(value / 12.5)))]).join('')
  return t('obs.cpuChart') + ' %\n100 ┤\n 50 ┤ ' + graph + '\n  0 ┼' + '─'.repeat(Math.min(48, graph.length))
}

function statusText(status: ObservationStatus, t: Translate): string {
  return t(('obs.' + status) as ObservationCopyKey)
}
