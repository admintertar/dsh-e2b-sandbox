import { useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PanelSandbox } from '../panel-types.js'
import { cliCommand, type CliShell } from './cli-command.js'
import type { PanelTranslate } from './panel-projection.js'

/** A fresh selection or endpoint starts with fresh clipboard feedback. */
export function SandboxCli({ sandbox, t }: { sandbox: PanelSandbox, t: PanelTranslate }) {
  const result = cliCommand(sandbox, 'sh')
  const identity = JSON.stringify([sandbox.selectionId, sandbox.sandboxId, sandbox.apiUrl, sandbox.domain, result.reason])
  return <details>
    <summary style={{ cursor: 'pointer' }}>{t('cli.title')}</summary>
    <CliContents key={identity} sandbox={sandbox} t={t} />
  </details>
}

function CliContents({ sandbox, t }: { sandbox: PanelSandbox, t: PanelTranslate }) {
  const [shell, setShell] = useState<CliShell>('sh')
  const [status, setStatus] = useState<'copying' | 'copied' | 'failed'>()
  const [expired, setExpired] = useState(false)
  const text = useRef<HTMLTextAreaElement>(null)
  const result = cliCommand(sandbox, shell)
  const reason = expired ? 'deadline' : result.reason
  const command = reason ? undefined : result.command

  async function copy() {
    // The render may precede a deadline or the next Host frame. Recheck at the click.
    const latest = cliCommand(sandbox, shell)
    if (!latest.command) {
      setExpired(true)
      return
    }
    setStatus('copying')
    try {
      await navigator.clipboard.writeText(latest.command)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
  }

  return <div style={{ display: 'grid', gap: 8, paddingTop: 8, minWidth: 0 }}>
    <dl style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '4px 10px', margin: 0 }}>
      <dt>API URL</dt><dd style={{ margin: 0 }}>{sandbox.apiUrl || '—'}</dd>
      <dt>Domain</dt><dd style={{ margin: 0 }}>{sandbox.domain || '—'}</dd>
    </dl>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      Shell
      <select value={shell} onChange={event => { setShell(event.target.value as CliShell); setStatus(undefined) }}>
        <option value="sh">POSIX sh</option>
        <option value="zsh">zsh</option>
      </select>
    </label>
    {reason && <div role="status">{t(('cli.' + reason) as 'cli.paused' | 'cli.expired' | 'cli.deadline' | 'cli.unknown' | 'cli.missing')}</div>}
    {command && <>
      <textarea ref={text} readOnly aria-label={t('cli.command')} value={command} rows={6} spellCheck={false}
        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', resize: 'vertical',
          fontFamily: 'monospace', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} />
      <div>{t('cli.keyHint')}</div>
      {sandbox.provider === 'aliyun' && <div>{t('cli.aliyunHint')}</div>}
    </>}
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <Button variant="outline" size="sm" disabled={!command || status === 'copying'} onClick={() => void copy()}>
        {t(status === 'copying' ? 'cli.copying' : 'cli.copy')}
      </Button>
      {command && <Button variant="outline" size="sm" onClick={() => { text.current?.focus(); text.current?.select() }}>
        {t('cli.select')}
      </Button>}
    </div>
    {command && status === 'copied' && <div role="status">{t('cli.copied')}</div>}
    {command && status === 'failed' && <div role="alert">{t('cli.copyFailed')}</div>}
  </div>
}
