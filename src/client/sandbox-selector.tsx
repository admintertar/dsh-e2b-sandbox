/** Session sandbox picker with service-filtered pages and safe explicit selection. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelRemote } from '../panel-wire.js'
import type { SandboxListFilter, SandboxListPage } from '../runtime/provisioning.js'
import type { SandboxView } from '../runtime/metadata.js'
import type { PanelTranslate } from './panel-projection.js'

type List = PanelRemote['list']
type Connect = PanelRemote['connect']
type Create = PanelRemote['create']

function failureMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' ? message : fallback
}

export function SandboxSelector({ sessionId, list, connect, create, t }: {
  sessionId: string
  list: List
  connect: Connect
  create: Create
  t: PanelTranslate
}) {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState('')
  const [projectId, setProjectId] = useState('')
  const [items, setItems] = useState<SandboxView[]>([])
  const [nextToken, setNextToken] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')

  async function load(append: boolean) {
    if (pending) return
    setPending(true)
    setMessage('')
    const filter: SandboxListFilter = {
      ...(append && nextToken ? { nextToken } : {}),
      ...(state ? { state: state as 'running' | 'paused' } : {}),
      ...(projectId.trim() ? { projectId: projectId.trim() } : {}),
    }
    try {
      const result = await list(sessionId, filter, AbortSignal.timeout(30_000))
      if (!result.ok) throw new Error(failureMessage((result as { error?: unknown }).error, t('panel.manageOffline')))
      const page = result.value as SandboxListPage
      setItems(current => append ? [...current, ...page.items] : page.items)
      setNextToken(page.nextToken)
    } catch (error) { setMessage(failureMessage(error, t('panel.manageOffline'))) }
    finally { setPending(false) }
  }

  async function choose(sandboxId: string) {
    if (pending) return
    setPending(true)
    setMessage('')
    try {
      const result = await connect(sessionId, sandboxId, AbortSignal.timeout(60_000))
      if (!result.ok) throw new Error(failureMessage((result as { error?: unknown }).error, t('panel.manageOffline')))
      setOpen(false)
    } catch (error) { setMessage(failureMessage(error, t('panel.manageOffline'))) }
    finally { setPending(false) }
  }

  async function createFromPreset() {
    if (pending) return
    setPending(true)
    setMessage('')
    try {
      setCreating(true)
      const result = await create(sessionId, AbortSignal.timeout(180_000))
      if (!result.ok) throw new Error(failureMessage((result as { error?: unknown }).error, t('panel.manageOffline')))
      setOpen(false)
    } catch (error) { setMessage(failureMessage(error, t('panel.manageOffline'))) }
    finally { setCreating(false); setPending(false) }
  }

  return <div style={{ display: 'grid', gap: 6 }}>
    <Button variant="outline" size="sm" disabled={pending} onClick={() => {
      const next = !open
      setOpen(next)
      if (next) void load(false)
    }}>{t('panel.selectSandbox')}</Button>
    {open && <div role="group" aria-label={t('panel.selectSandbox')} style={{ display: 'grid', gap: 6 }}>
      <label htmlFor="e2b-sandbox-state">{t('panel.status')}</label>
      <select id="e2b-sandbox-state" value={state} disabled={pending} onChange={event => setState(event.target.value)}>
        <option value="">{t('panel.allStates')}</option>
        <option value="running">{t('panel.running')}</option>
        <option value="paused">{t('panel.paused')}</option>
      </select>
      <label htmlFor="e2b-project-filter">{t('panel.projectFilter')}</label>
      <input id="e2b-project-filter" value={projectId} disabled={pending}
        onChange={event => setProjectId(event.target.value)} />
      <Button size="sm" disabled={pending} onClick={() => void load(false)}>{t('panel.search')}</Button>
      {items.map(item => <div key={item.sandboxId} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{item.sandboxId} · {item.templateId} · {item.state}</span>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => void choose(item.sandboxId)}>{t('panel.connect')}</Button>
      </div>)}
      {nextToken && <Button variant="outline" size="sm" disabled={pending} onClick={() => void load(true)}>{t('panel.loadMore')}</Button>}
      <Button size="sm" disabled={pending} onClick={() => void createFromPreset()}>{t('panel.createFromPreset')}</Button>
    </div>}
    {creating && <div role="status">{t('volumeCreating')}</div>}
    {message && <div role="alert">{message}</div>}
  </div>
}
