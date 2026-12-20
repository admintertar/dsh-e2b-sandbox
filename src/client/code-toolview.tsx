import { useMemo } from 'react'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { CodeSnapshot } from '../code-interpreter/types.js'
import { CodeExecutionCard } from './execution-card.tsx'

export interface CodeToolFace {
  keyedHooks: { code: (id: string) => { getSnapshot(): CodeSnapshot | undefined; subscribe(listener: () => void): () => void } | undefined }
}

type Props = ToolCallViewProps & PropsLocale<'settings.e2bSandbox'> & InjectFace<CodeToolFace>

export function CodeToolview({ phase, block, toolName, callId, useDisclosure, useCode, t }: Props) {
  const { expanded, toggle } = useDisclosure()
  const meta = phase === 'result' ? block.meta as { executionId?: string } | undefined : undefined
  const executionId = meta?.executionId ?? callId
  const snapshot = useCode(executionId)
  const execution = useMemo(() => snapshot?.executions.find(item => item.id === executionId), [snapshot, executionId])
  const title = phase === 'preparing' ? t('code.preparing') : phase === 'result' ? t(block.isError ? 'code.failed' : 'code.run') : t('code.running')
  return (
    <section style={{ display: 'grid', gap: 8, borderInlineStart: '2px solid var(--dsw-alias-line-tertiary, #8884)', padding: '8px 12px' }}>
      <button type="button" onClick={toggle} aria-expanded={expanded} style={{ textAlign: 'start', border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer' }}>{title} · {toolName}</button>
      {expanded && <>
        {execution ? <CodeExecutionCard execution={execution} t={t} /> : phase === 'result' && block.content.map((item: { type: string; text?: string }, index: number) => item.type === 'text' ? <pre key={index} style={{ whiteSpace: 'pre-wrap' }}>{item.text}</pre> : null)}
      </>}
    </section>
  )
}
