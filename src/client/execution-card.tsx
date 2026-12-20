import type { CodeExecution } from '../code-interpreter/types.js'

export function CodeExecutionCard({ execution, t }: { execution: CodeExecution; t(key: string): string }) {
  return (
    <div style={{ display: 'grid', gap: 8, overflowWrap: 'anywhere' }}>
      <div>{execution.language} · {execution.contextName} · {t('code.' + execution.status)} · {Math.max(0, ((execution.endedAt ?? Date.now()) - execution.startedAt) / 1000).toFixed(1)}s</div>
      <details><summary>{t('code.source')}</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{execution.code}</pre></details>
      <div role="log" aria-live="polite" style={{ maxHeight: 260, overflow: 'auto' }}>
        {execution.logs.map((log, index) => <pre key={index} style={{ whiteSpace: 'pre-wrap', color: log.stream === 'stderr' ? 'var(--dsw-alias-label-danger, #b22)' : undefined }}>{log.stream} {log.text}</pre>)}
        {execution.truncated && <div>{t('code.truncated')}</div>}
      </div>
      {execution.results.map((result, index) => <pre key={index} style={{ whiteSpace: 'pre-wrap' }}>{result.json ?? (result.data ? JSON.stringify(result.data, null, 2) : result.text ?? result.formats.join(', '))}</pre>)}
      {execution.error && <div role="alert"><strong>{execution.error.message}</strong><div>{execution.error.hint}</div>{execution.traceback && <details><summary>{t('code.traceback')}</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{execution.traceback}</pre></details>}</div>}
      {execution.warnings.map((warning, index) => <div role="status" key={index}>{warning}</div>)}
      {execution.artifacts.map(item => <div key={item.path}>{t('code.artifact')} {item.path} · {item.size} B</div>)}
    </div>
  )
}
