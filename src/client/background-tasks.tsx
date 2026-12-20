import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TaskAction, TaskListResult, TaskResult, TaskSnapshot } from '../tasks/types.js'
import type { TaskRemote } from '../tasks/wire.js'
import { duration } from './panel-projection.js'
import { en, zh } from './locales.ts'

const WAIT_TIMEOUT_MS = 20_000

export type TaskClient = Pick<TaskRemote, 'list' | 'manage'>

export interface BackgroundTasksProps {
  sessionId: string
  sandboxId: string
  selectionId: string
  endAt: string
  remote: TaskClient
  renderOutput: (taskRef: string) => ReactNode
  onClose: () => void
  locale?: 'zh' | 'en'
}

const copy = {
  zh: {
    title: '后台任务', refresh: '刷新', close: '关闭', loading: '正在加载任务…', empty: '此沙箱暂无受管后台任务',
    details: '任务详情', view: '查看', running: '运行中', stopping: '正在停止…', completed: '已完成', failed: '失败',
    timed_out: '任务超时', stopped: '已停止', disconnected: '连接中断，状态待核实', invalid: '目标失效', expired: '沙箱已到期',
    starting: '启动中', elapsed: '已用', taskDeadline: '任务时限', unlimited: '不限时', waitDeadline: '本次等待上限',
    sandboxLifetime: '沙箱剩余', cwd: '工作目录', exitCode: '退出码', connect: '重新连接', wait: '等待结果', cancelWait: '取消等待',
    kill: '停止任务', input: '标准输入', send: '发送一行', noInput: '当前任务未开启标准输入', overflow: '每行最多 16 KiB，包含换行符',
    historyGap: '较早输出存在缺口', ptyHint: '此处显示普通命令进程，PTY 会话请使用“打开终端”。',
    ports: '停止后端口核验', portsVerified: '端口已核验', portsUnknown: '端口状态未核实', others: '其它任务',
    listening: '仍在监听', closed: '已关闭', unverified: '未核实', records: '部分任务记录无法核实，历史可能有缺口。',
    identity_unconfirmed: '无法确认此进程身份，请刷新任务列表。', connection_lost: '连接中断，任务状态待核实。',
    sandbox_expired: '沙箱已到期。', result_unavailable: '退出结果暂不可用。', denied: '当前会话无权访问这些任务。',
    requestFailed: '任务状态待核实，请刷新后重试。', sent: '输入已发送。', waitEnded: '本次等待已超时，后台任务仍可继续运行。',
  },
  en: {
    title: 'Background tasks', refresh: 'Refresh', close: 'Close', loading: 'Loading tasks…', empty: 'No managed background tasks in this sandbox',
    details: 'Task details', view: 'View', running: 'Running', stopping: 'Stopping…', completed: 'Completed', failed: 'Failed',
    timed_out: 'Task timed out', stopped: 'Stopped', disconnected: 'Disconnected, status unverified', invalid: 'Invalid target', expired: 'Sandbox expired',
    starting: 'Starting', elapsed: 'Elapsed', taskDeadline: 'Task limit', unlimited: 'Unlimited', waitDeadline: 'Current wait limit',
    sandboxLifetime: 'Sandbox time left', cwd: 'Working directory', exitCode: 'Exit code', connect: 'Reconnect', wait: 'Wait for result', cancelWait: 'Cancel wait',
    kill: 'Stop task', input: 'Standard input', send: 'Send line', noInput: 'Standard input is disabled for this task', overflow: '16 KiB maximum per line including newline',
    historyGap: 'Earlier output is missing', ptyHint: 'This list shows regular command processes. Use Open terminal for PTY sessions.',
    ports: 'Post-stop port check', portsVerified: 'Ports verified', portsUnknown: 'Port status unverified', others: 'Other tasks',
    listening: 'Still listening', closed: 'Closed', unverified: 'Unverified', records: 'Some task records could not be verified. History may have gaps.',
    identity_unconfirmed: 'Process identity unconfirmed. Refresh the task list.', connection_lost: 'Disconnected. Task status needs verification.',
    sandbox_expired: 'Sandbox expired.', result_unavailable: 'Exit result is unavailable.', denied: 'This session cannot access these tasks.',
    requestFailed: 'Task status is unverified. Refresh and try again.', sent: 'Input sent.', waitEnded: 'This wait timed out. The background task can continue running.',
  },
}

type Feedback = 'sent' | 'waitEnded' | 'requestFailed' | 'denied'

/** A fresh scope releases previous requests, output subscriptions, and drafts before displaying another selection. */
export function BackgroundTasks(props: BackgroundTasksProps) {
  const scope = JSON.stringify([props.sessionId, props.sandboxId, props.selectionId])
  return <TaskBrowser key={scope} {...props} />
}

function TaskBrowser({ sessionId, sandboxId, selectionId, endAt, remote, renderOutput, onClose, locale = 'zh' }: BackgroundTasksProps) {
  const text = copy[locale]
  const [list, setList] = useState<TaskListResult>()
  const [selectedRef, setSelectedRef] = useState<string>()
  const [pending, setPending] = useState<TaskAction>()
  const [message, setMessage] = useState<Feedback>()
  const [input, setInput] = useState('')
  const [cleanup, setCleanup] = useState<TaskResult['cleanup']>()
  const [now, setNow] = useState(Date.now())
  const listing = useRef<AbortController | undefined>(undefined)
  const action = useRef<AbortController | undefined>(undefined)
  const denied = message === 'denied'
  const client = useRef(remote)
  useEffect(() => { client.current = remote }, [remote])

  const selected = list?.tasks.find(task => task.taskRef === selectedRef)
  const format = (ms: number) => duration(ms, key => (locale === 'zh' ? zh : en)[key])
  const elapsed = (task: TaskSnapshot) => task.status === 'running' ? Math.max(task.elapsedMs, now - task.startedAt) : task.elapsedMs

  function cancelAction() {
    action.current?.abort()
    action.current = undefined
    setPending(undefined)
  }

  function select(ref?: string) {
    cancelAction()
    setSelectedRef(ref)
    setInput('')
    setCleanup(undefined)
    setMessage(undefined)
  }

  function failed(error: unknown) {
    if ((error as { code?: string })?.code === 'remote-access/denied') {
      select()
      setList(undefined)
      setMessage('denied')
    } else setMessage('requestFailed')
  }

  async function refresh() {
    if (listing.current || action.current || denied) return
    const request = new AbortController()
    listing.current = request
    try {
      const result = await client.current.list(sessionId, sandboxId, selectionId, request.signal)
      if (request.signal.aborted) return
      if (!result.ok) return failed(result.error)
      if (result.value.tasks.some(task => task.sandboxId !== sandboxId || task.kind !== 'command')) return failed(undefined)
      setList(result.value)
      setMessage(value => value === 'requestFailed' ? undefined : value)
    } catch (error) {
      if (!request.signal.aborted) failed(error)
    } finally {
      if (listing.current === request) listing.current = undefined
    }
  }

  useEffect(() => {
    if (denied) return
    void refresh()
    const poll = setInterval(() => void refresh(), 2000)
    const clock = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearInterval(poll)
      clearInterval(clock)
      listing.current?.abort()
      listing.current = undefined
      action.current?.abort()
      action.current = undefined
    }
  }, [denied])

  useEffect(() => {
    if (selectedRef && !selected) select()
  }, [selectedRef, selected])

  async function act(operation: TaskAction, value = '') {
    if (!selected || action.current || denied) return
    listing.current?.abort()
    listing.current = undefined
    const request = new AbortController()
    action.current = request
    setPending(operation)
    setMessage(undefined)
    try {
      const result = await client.current.manage(
        sessionId, sandboxId, selectionId, selected.taskRef, operation, value,
        operation === 'wait' ? WAIT_TIMEOUT_MS : 0, request.signal,
      )
      if (request.signal.aborted) return
      if (!result.ok) return failed(result.error)
      const { task, waitTimedOut, cleanup } = result.value
      if (task.taskRef !== selected.taskRef || task.sandboxId !== sandboxId || task.kind !== 'command') return failed(undefined)
      setList(current => current && { ...current, tasks: current.tasks.map(item => item.taskRef === task.taskRef ? task : item) })
      if (waitTimedOut) setMessage('waitEnded')
      if (operation === 'sendStdin' && task.status === 'running' && !task.message) {
        setMessage('sent')
        setInput('')
      }
      setCleanup(cleanup)
    } catch (error) {
      if (!request.signal.aborted) failed(error)
    } finally {
      if (action.current === request) {
        action.current = undefined
        setPending(undefined)
      }
    }
  }

  const inputLine = input + '\n'
  const oversized = new TextEncoder().encode(inputLine).length > 16 * 1024
  const running = selected?.status === 'running' && message !== 'requestFailed'
  const canSend = running && selected?.stdinEnabled && !!input && !oversized && !pending
  const row = { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } as const
  return (
    <section aria-label={text.title} style={{ display: 'grid', gap: 8, minWidth: 0, overflowWrap: 'anywhere' }}>
      <header style={row}>
        <strong style={{ flex: 1 }}>{text.title} · {sandboxId}</strong>
        <Button size="sm" variant="outline" disabled={!!pending} onClick={() => denied ? setMessage(undefined) : void refresh()}>{text.refresh}</Button>
        <Button size="sm" variant="ghost" onClick={onClose}>{text.close}</Button>
      </header>
      {!list && !message && <span role="status">{text.loading}</span>}
      {message && <span role="status">{text[message]}</span>}
      {!!list?.issues.length && <span role="alert">{text.records}</span>}
      {list?.tasks.length === 0 && <span>{text.empty}</span>}
      <div role="list" style={{ display: 'grid', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
        {list?.tasks.map(task => (
          <div key={task.taskRef} role="listitem" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 6 }}>
            <div style={{ display: 'grid', minWidth: 0 }}>
              <code style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.command}</code>
              <span>PID {task.pid ?? '—'} · {text[task.status]} · {format(elapsed(task))}</span>
            </div>
            <Button size="sm" variant="outline" aria-pressed={task.taskRef === selectedRef} onClick={() => select(task.taskRef)}>{text.view}</Button>
          </div>
        ))}
      </div>
      {selected && <article key={selected.taskRef} style={{ display: 'grid', gap: 6, minWidth: 0 }}>
        <header style={row}>
          <strong>{text.details} · PID {selected.pid ?? '—'}</strong>
          <span role="status">{pending === 'kill' ? text.stopping : text[selected.status]}</span>
        </header>
        <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.command}</code>
        {selected.cwd && <span>{text.cwd} · <code>{selected.cwd}</code></span>}
        <span>{text.elapsed} {format(elapsed(selected))}{selected.exitCode !== undefined && <> · {text.exitCode} {selected.exitCode}</>}</span>
        <span>{text.taskDeadline} {selected.taskTimeoutMs ? format(selected.taskTimeoutMs) : text.unlimited}
          {' · '}{text.waitDeadline} {format(WAIT_TIMEOUT_MS)} · {text.sandboxLifetime} {format(Date.parse(endAt) - now)}</span>
        {selected.message && <span role="alert">{text[selected.message]}</span>}
        {selected.status === 'invalid' && !selected.message && <span role="alert">{text.identity_unconfirmed}</span>}
        {selected.historyGap && <span role="status">{text.historyGap}</span>}
        {renderOutput(selected.taskRef)}
        {running && selected.stdinEnabled && <>
          <div style={row}>
            <input aria-label={text.input} placeholder={text.input} value={input} maxLength={16384} disabled={!!pending}
              style={{ minWidth: 0, flex: 1 }} onChange={event => setInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && canSend) {
                  event.preventDefault()
                  void act('sendStdin', inputLine)
                }
              }} />
            <Button size="sm" variant="outline" disabled={!canSend} onClick={() => void act('sendStdin', inputLine)}>{text.send}</Button>
          </div>
          {oversized && <span role="alert">{text.overflow}</span>}
        </>}
        {!selected.stdinEnabled && <span>{text.noInput}</span>}
        <div style={row}>
          {(running || selected.status === 'disconnected' || selected.status === 'starting') && (
            <Button size="sm" variant="outline" disabled={!!pending} onClick={() => void act('connect')}>{text.connect}</Button>
          )}
          {pending === 'wait' && <Button size="sm" variant="outline" onClick={cancelAction}>{text.cancelWait}</Button>}
          {running && pending !== 'wait' && <Button size="sm" variant="outline" disabled={!!pending} onClick={() => void act('wait')}>{text.wait}</Button>}
          {running && <Button size="sm" variant="outline" disabled={!!pending} onClick={() => void act('kill')}>{pending === 'kill' ? text.stopping : text.kill}</Button>}
        </div>
        {cleanup && <div role="status" style={{ display: 'grid', gap: 4 }}>
          <strong>{text.ports} · {cleanup.portsVerified ? text.portsVerified : text.portsUnknown}</strong>
          {cleanup.ports.map(port => <span key={port.port}>{port.port} · {text[port.state]}</span>)}
          {cleanup.others.length > 0 && <strong>{text.others}</strong>}
          {cleanup.others.map(other => <span key={other.taskRef}>{other.taskRef} · {text[other.status]}</span>)}
        </div>}
      </article>}
      <span style={{ color: 'var(--dsw-alias-label-secondary)' }}>{text.ptyHint}</span>
    </section>
  )
}
