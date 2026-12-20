import { useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CodeRemote } from '../code-interpreter/wire.js'
import type { CodeAction, CodeSnapshot } from '../code-interpreter/types.js'

export interface CodePanelProps {
  sessionId: string
  snapshot?: CodeSnapshot
  remote: CodeRemote
  close(): void
  t(key: string): string
}

export function CodeContexts({ sessionId, snapshot, remote, close, t }: CodePanelProps) {
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [language, setLanguage] = useState('python')
  const [confirm, setConfirm] = useState<CodeAction | undefined>()
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const target = snapshot?.target
  useEffect(() => { setSelected(''); setConfirm(undefined) }, [target?.sandboxId, target?.selectionId])
  async function run(action: CodeAction, contextId?: string) {
    if (!target || pending) return
    setPending(true)
    setMessage('')
    try {
      const result = await remote.manage(sessionId, target.sandboxId, target.selectionId, action, contextId, name, language, AbortSignal.timeout(35_000))
      if ('error' in result) throw result.error
      setMessage(action === 'create' ? t('code.created') : action === 'restart' ? t('code.restarted') : action === 'release' ? t('code.released') : t('code.refreshed'))
      setConfirm(undefined)
      if (action === 'create') setName('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('code.failed'))
    } finally { setPending(false) }
  }
  return (
    <div role="dialog" aria-modal="true" aria-label={t('code.title')} style={{ position: 'fixed', inset: 0, zIndex: 1500, background: 'var(--dsw-alias-fill-mask, #0008)', display: 'grid', placeItems: 'center', padding: 20 }}>
      <section style={{ width: 'min(720px, 96vw)', maxHeight: '85vh', overflow: 'auto', background: 'var(--dsw-alias-fill-surface, Canvas)', color: 'var(--dsw-alias-label-primary, CanvasText)', borderRadius: 16, padding: 20, display: 'grid', gap: 12 }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><strong>{t('code.title')}</strong><Button onClick={close}>{t('code.close')}</Button></header>
        <div>{target ? target.sandboxId + ' · ' + target.templateId : t('code.noSandbox')}</div>
        {snapshot?.languages.map(item => <div key={item.language}>{item.language}: {t('code.' + item.status)}</div>)}
        <div style={{ display: 'grid', gap: 6 }}>
          {snapshot?.contexts.map(context => <div key={context.id} style={{ display: 'grid', gridTemplateColumns: '24px 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
            <input aria-label={t('code.select')} type="radio" checked={selected === context.id} onChange={() => setSelected(context.id)} />
            <span>{context.name}</span><span>{context.language} · {t('code.' + context.status)}</span>
            <span style={{ display: 'flex', gap: 4 }}><Button disabled={pending || context.status !== 'ready'} onClick={() => { setSelected(context.id); setConfirm('restart') }}>{t('code.restart')}</Button><Button disabled={pending || context.status === 'running'} onClick={() => { setSelected(context.id); setConfirm('release') }}>{t('code.release')}</Button></span>
          </div>)}
          {!snapshot?.contexts.length && <div>{t('code.empty')}</div>}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <input aria-label={t('code.name')} value={name} maxLength={80} placeholder={t('code.name')} onChange={event => setName(event.currentTarget.value)} />
          <select aria-label={t('code.language')} value={language} onChange={event => setLanguage(event.currentTarget.value)}>{snapshot?.languages.map(item => <option key={item.language} value={item.language}>{item.language} · {t('code.' + item.status)}</option>)}</select>
          <Button disabled={pending || !name.trim()} onClick={() => void run('create')}>{t('code.create')}</Button>
          <Button disabled={pending || !target} onClick={() => void run('refresh')}>{t('code.refresh')}</Button>
        </div>
        {confirm && <div role="alertdialog" aria-label={t('code.confirm')} style={{ display: 'grid', gap: 8 }}>
          <span>{confirm === 'restart' ? t('code.restartWarning') : t('code.releaseWarning')} {snapshot?.contexts.find(item => item.id === selected)?.name}</span>
          <span style={{ display: 'flex', gap: 8 }}><Button disabled={pending} onClick={() => setConfirm(undefined)}>{t('code.cancel')}</Button><Button disabled={pending} onClick={() => void run(confirm, selected)}>{confirm === 'restart' ? t('code.confirmRestart') : t('code.confirmRelease')}</Button></span>
        </div>}
        {message && <div role="status">{message}</div>}
      </section>
    </div>
  )
}
