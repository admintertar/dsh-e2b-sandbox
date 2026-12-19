import { useEffect, useRef, useState } from 'react'
import { Button, Modal, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelSandbox } from '../panel.js'
import type { E2bSettingsKey } from './locales.ts'
import type { PanelTranslate } from './session-panel.js'
import { connectionCommand, copyText, type CliShell } from './cli-command.ts'

export function CliConnection({ sandbox, t }: { sandbox: PanelSandbox; t: PanelTranslate }) {
  const [open, setOpen] = useState(false)
  const [shell, setShell] = useState<CliShell>('sh')
  const [copied, setCopied] = useState(false)
  const [manualCopy, setManualCopy] = useState(false)
  const [manualText, setManualText] = useState('')
  const [manualKind, setManualKind] = useState<'id' | 'command'>('command')
  const manual = useRef<HTMLTextAreaElement>(null)
  const resetCopy = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const command = connectionCommand({
    apiUrl: sandbox.apiUrl ?? '', domain: sandbox.domain ?? '', sandboxId: sandbox.sandboxId,
  }, shell)
  const available = sandbox.state === 'running' && !!sandbox.apiUrl && !!sandbox.domain

  useEffect(() => {
    setCopied(false)
    setManualCopy(false)
    setManualText(command)
  }, [command])

  useEffect(() => () => clearTimeout(resetCopy.current), [])

  async function copy(value: string) {
    setCopied(false)
    const ok = await copyText(value, writeClipboard)
    setManualCopy(!ok)
    if (ok) {
      setCopied(true)
      clearTimeout(resetCopy.current)
      resetCopy.current = setTimeout(() => setCopied(false), 1500)
    } else {
      setManualText(value)
      setManualKind(value === command ? 'command' : 'id')
      manual.current?.focus()
      manual.current?.select()
    }
  }

  const statusKey: E2bSettingsKey | undefined = sandbox.state === 'paused' ? 'cli.paused'
    : sandbox.state === 'expired' ? 'cli.expired' : undefined

  return <>
    <Button variant="outline" size="sm" onClick={() => setOpen(true)}>{t('cli.open')}</Button>
    {open && <Modal open onClose={() => setOpen(false)} title={t('cli.title')} closeLabel={t('panel.cancel')}>
      <div style={{ display: 'grid', gap: 10, minWidth: 'min(70vw, 420px)', overflowWrap: 'anywhere' }}>
        <dl style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '5px 10px', margin: 0 }}>
          <dt>{t('cli.id')}</dt><dd style={{ margin: 0, fontFamily: 'var(--dsw-font-mono, monospace)' }}>{sandbox.sandboxId}</dd>
          <dt>{t('provider')}</dt><dd style={{ margin: 0 }}>{t(sandbox.provider === 'aliyun' ? 'aliyun' : 'custom')}</dd>
          <dt>{t('panel.status')}</dt><dd style={{ margin: 0 }}>{t(sandbox.state === 'paused' ? 'panel.paused' : sandbox.state === 'expired' ? 'panel.expired' : sandbox.state === 'running' ? 'panel.running' : 'panel.unknown')}</dd>
          <dt>{t('apiUrl')}</dt><dd style={{ margin: 0 }}>{sandbox.apiUrl}</dd>
          <dt>{t('domain')}</dt><dd style={{ margin: 0 }}>{sandbox.domain}</dd>
        </dl>
        <label style={{ display: 'grid', gap: 4 }}>
          {t('cli.shell')}
          <select value={shell} onChange={event => setShell(event.target.value as CliShell)} style={{ font: 'inherit' }}>
            <option value="sh">POSIX sh</option>
            <option value="zsh">zsh</option>
          </select>
        </label>
        <div style={{ display: 'grid', gap: 4 }}>
          <strong>{t('cli.install')}</strong>
          <code>npm install -g @e2b/cli@2.20.0</code>
        </div>
        <div style={{ color: 'var(--dsw-alias-label-secondary)' }}>{t('cli.keyHint')}</div>
        <textarea ref={manual} readOnly value={manualText || command} aria-label={t(manualKind === 'id' ? 'cli.id' : 'cli.command')} rows={5}
          onFocus={event => event.currentTarget.select()}
          style={{ boxSizing: 'border-box', width: '100%', resize: 'vertical', font: 'var(--dsw-font-mono, 12px monospace)', whiteSpace: 'pre', overflow: 'auto' }} />
        {statusKey && <div role="status">{t(statusKey)}</div>}
        {manualCopy && <div role="status">{t('cli.manual')}</div>}
        {copied && <div role="status">{t('cli.copied')}</div>}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Button size="sm" variant="outline" onClick={() => void copy(sandbox.sandboxId)}>{t('cli.copyId')}</Button>
          <Button size="sm" disabled={!available} onClick={() => void copy(command)}>{t('cli.copyCommand')}</Button>
          {manualCopy && <Button size="sm" variant="outline" onClick={() => manual.current?.select()}>{t('cli.select')}</Button>}
        </div>
      </div>
    </Modal>}
  </>
}
