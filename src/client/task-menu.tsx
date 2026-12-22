import { useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TaskRemote } from '../tasks/wire.js'
import type { TaskOutputFrame } from '../tasks/types.js'
import { BackgroundTasks } from './background-tasks.tsx'

interface MenuProps {
  sessionId: string
  sandboxId: string
  selectionId: string
  endAt: string
  remote: TaskRemote
  locale: 'en' | 'zh'
  onPreview?: () => void
}

export function TaskMenu(props: MenuProps) {
  const [view, setView] = useState<'closed' | 'more' | 'tasks'>('closed')
  const chinese = props.locale === 'zh'
  if (view === 'tasks') return <BackgroundTasks {...props} onClose={() => setView('closed')}
    renderOutput={taskRef => <TaskOutput key={taskRef} {...props} taskRef={taskRef} />} />
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
    <Button variant="outline" size="sm" onClick={() => setView(view === 'closed' ? 'more' : 'closed')}>
      {chinese ? '更多 ⋯' : 'More ⋯'}
    </Button>
    {view === 'more' && <>
      <Button variant="outline" size="sm" onClick={() => setView('tasks')}>
        {chinese ? '后台任务' : 'Background tasks'}
      </Button>
      {props.onPreview && <Button variant="outline" size="sm" onClick={props.onPreview}>
        {chinese ? '应用预览' : 'Application preview'}
      </Button>}
    </>}
  </div>
}

/** Resubscribe to bounded snapshots after the stream deadline. Closing the panel only aborts that stream. */
function TaskOutput({ sessionId, sandboxId, selectionId, taskRef, remote, locale }: MenuProps & { taskRef: string }) {
  const [frame, setFrame] = useState<TaskOutputFrame>()
  const [disconnected, setDisconnected] = useState(false)
  const [gap, setGap] = useState(false)
  useEffect(() => {
    const owner = new AbortController()
    let retry: ReturnType<typeof setTimeout> | undefined
    let backoff = 1000
    async function subscribe() {
      try {
        for await (const next of remote.watch(sessionId, sandboxId, selectionId, taskRef, owner.signal)) {
          if (owner.signal.aborted || next.taskRef !== taskRef) return
          setFrame(next)
          setDisconnected(false)
          backoff = 1000
          if (next.ended) return
        }
      } catch (error) {
        if (owner.signal.aborted) return
        if ((error as { code?: string })?.code === 'remote-access/denied') {
          setFrame(undefined)
          setDisconnected(true)
          return
        }
      }
      if (owner.signal.aborted) return
      setDisconnected(true)
      setGap(true)
      retry = setTimeout(() => void subscribe(), backoff)
      backoff = Math.min(15_000, backoff * 2)
    }
    void subscribe()
    return () => { owner.abort(); clearTimeout(retry) }
  }, [sessionId, sandboxId, selectionId, taskRef, remote])
  const chinese = locale === 'zh'
  return <section aria-label={chinese ? '任务输出' : 'Task output'} style={{ minWidth: 0 }}>
    {disconnected && <div role="status">{chinese ? '输出连接中断，正在重连…' : 'Output interrupted, reconnecting…'}</div>}
    {(gap || frame?.historyGap) && <div role="status">{chinese ? '较早输出存在缺口' : 'Earlier output may be missing'}</div>}
    {frame && <div style={{ maxHeight: 240, overflow: 'auto', background: 'var(--dsw-alias-bg-secondary)', padding: 8 }}>
      {(['stdout', 'stderr'] as const).map(stream => frame[stream] && <div key={stream}>
        <strong>{stream}</strong>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '4px 0' }}>{frame[stream]}</pre>
      </div>)}
      {!frame.stdout && !frame.stderr && <span>{chinese ? '暂无输出' : 'No output yet'}</span>}
    </div>}
  </section>
}
