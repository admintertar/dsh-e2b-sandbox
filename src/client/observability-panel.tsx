import { useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ObservationRequest, ObservationResult, TimeRange } from '../observability/types.js'
import type { ObservationTranslate } from './observability-copy.js'
import { ObservationResultView } from './observability-result.js'
import { observationRange } from './observability-range.js'

type Kind = ObservationRequest['kind']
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
  t: ObservationTranslate
}) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Kind>('metrics')
  const [rangeMs, setRangeMs] = useState(30 * 60_000)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [keyword, setKeyword] = useState('')
  const [result, setResult] = useState<ObservationResult>()
  const [resultScope, setResultScope] = useState('')
  const scope = JSON.stringify([sessionId, sandboxId, selectionId])
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const request = useRef<AbortController | undefined>(undefined)

  function clear() {
    request.current?.abort()
    request.current = undefined
    setPending(false)
    setFailed(false)
    setInvalid(false)
    setResult(undefined)
  }
  useEffect(() => {
    clear()
    return () => { request.current?.abort(); request.current = undefined }
  }, [sessionId, sandboxId, selectionId])

  async function query() {
    clear()
    const range = observationRange(tab, rangeMs, start, end, Date.now())
    if (!range) { setInvalid(true); return }
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    try {
      const response = await observe(sessionId, sandboxId, selectionId, {
        kind: tab, range, keyword: tab === 'logs' ? keyword.trim() : '',
      }, AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]))
      if (request.current !== controller || controller.signal.aborted) return
      if (!response.ok || response.value.kind !== tab
        || (response.value.kind !== 'usage' && response.value.sandboxId !== sandboxId)) setFailed(true)
      else { setResult(response.value); setResultScope(scope) }
    } catch {
      if (request.current === controller && !controller.signal.aborted) setFailed(true)
    } finally {
      if (request.current === controller) { request.current = undefined; setPending(false) }
    }
  }

  return <section style={{ display: 'grid', gap: 10, padding: '8px 0 4px' }} aria-label={t('obs.title')}>
    <Button size="sm" variant="outline" aria-expanded={open} onClick={() => { clear(); setOpen(!open) }}>{t('obs.title')}</Button>
    {open && <>
      <div role="tablist" aria-label={t('obs.title')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {(['metrics', 'logs', 'usage'] as const).map(kind => (
          <Button key={kind} size="sm" variant="outline" role="tab" aria-selected={tab === kind} onClick={() => {
            clear(); setTab(kind)
            if (kind === 'usage' && rangeMs > 0 && rangeMs < 3_600_000) setRangeMs(6 * 3_600_000)
          }}>{t(kind === 'metrics' ? 'obs.metrics' : kind === 'logs' ? 'obs.logs' : 'obs.usage')}</Button>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'end', gap: 8, flexWrap: 'wrap' }}>
        <label style={{ display: 'grid', gap: 3 }}>{t('obs.range')}
          <select aria-label={t('obs.range')} value={rangeMs} onChange={event => { clear(); setRangeMs(Number(event.target.value)) }}>
            {tab !== 'usage' && <option value={30 * 60_000}>{t('obs.last30m')}</option>}
            <option value={6 * 3_600_000}>{t('obs.last6h')}</option>
            <option value={24 * 3_600_000}>{t('obs.last24h')}</option>
            <option value={-1}>{t('obs.custom')}</option>
          </select>
        </label>
        {rangeMs === -1 && <>
          <label>{t('obs.start')}<input type="datetime-local" aria-label={t('obs.start')} value={start} placeholder="YYYY-MM-DDTHH:mmZ"
            onChange={event => { clear(); setStart(event.target.value) }} /></label>
          <label>{t('obs.end')}<input type="datetime-local" aria-label={t('obs.end')} value={end} placeholder="YYYY-MM-DDTHH:mmZ"
            onChange={event => { clear(); setEnd(event.target.value) }} /></label>
        </>}
        {tab === 'logs' && <label style={{ display: 'grid', gap: 3 }}>{t('obs.keyword')}
          <input aria-label={t('obs.keyword')} value={keyword} maxLength={256} onChange={event => { clear(); setKeyword(event.target.value) }} />
        </label>}
        <Button size="sm" variant="outline" disabled={pending} onClick={() => void query()}>
          {pending ? t('obs.loading') : t('obs.query')}
        </Button>
      </div>
      {tab === 'usage' && <p>{t('obs.usageRange')}</p>}
      {invalid && <p role="alert">{t('obs.invalidRange')}</p>}
      {failed && <p role="alert">{t('obs.remoteFailed')}</p>}
      {pending && <p role="status">{t('obs.loading')}</p>}
      {!result && !failed && !pending && !invalid && <p role="status">{t('obs.noQuery')}</p>}
      {resultScope === scope && result?.kind === tab && <ObservationResultView result={result} t={t} />}
    </>}
  </section>
}
