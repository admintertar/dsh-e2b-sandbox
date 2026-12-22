import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { Comparison } from '../files/types.js'
import type { PanelTranslate } from './panel-projection.js'

export function ComparisonView({ scan, sandboxId, t, confirm, cancel }: {
  scan: Comparison
  sandboxId: string
  t: PanelTranslate
  confirm: (paths: string[]) => void
  cancel: () => void
}) {
  const [chosen, setChosen] = useState(() => scan.items.filter(item => item.status === 'new').map(item => item.path))
  return <section style={{ display: 'grid', gap: 8 }}>
    <strong>{t('file.return')}</strong>
    <code>{sandboxId} → {scan.workspace}</code>
    {scan.items.map(item => <div key={item.path}>
      <label style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
        <input type="checkbox" checked={chosen.includes(item.path)} disabled={item.status === 'blocked' || item.status === 'same'}
          onChange={event => setChosen(event.target.checked ? [...chosen, item.path] : chosen.filter(path => path !== item.path))} />
        <code style={{ flex: 1 }}>{item.path}</code>
        <span>{t(`file.${item.status}`)}</span>
      </label>
      {item.status === 'conflict' && <div style={{ paddingLeft: 22 }}>
        {chosen.includes(item.path) ? t('file.overwrite') : t('file.skip')}
        {item.difference && <details><summary>{t('file.diff')}</summary>
          <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 180, overflow: 'auto' }}>{item.difference}</pre>
        </details>}
      </div>}
      {item.message && <div role="status">{item.message}</div>}
    </div>)}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <Button size="sm" disabled={!chosen.length} onClick={() => confirm(chosen)}>{t('file.confirm')} ({chosen.length})</Button>
      <Button size="sm" variant="outline" onClick={cancel}>{t('panel.cancel')}</Button>
    </div>
  </section>
}
