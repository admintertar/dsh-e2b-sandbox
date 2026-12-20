import { useState } from 'react'
import type { VolumeMountPreset, VolumeMountState } from '../volumes/types.js'

export interface VolumeMountPanelProps {
  readonly mode: 'preset' | 'running'
  readonly mount?: Partial<VolumeMountPreset>
  readonly state?: VolumeMountState
  readonly mounts?: readonly { name: string; path: string }[]
  readonly onSubmit?: (mount: VolumeMountPreset, confirmed: boolean, confirmationId?: string) => Promise<VolumeMountState | void> | VolumeMountState | void
}

const mono = { fontFamily: 'var(--dsw-font-mono, ui-monospace, monospace)', fontSize: 12 }
const labels: Record<VolumeMountState['status'], string> = {
  checking: '检查中…', conflict: '冲突确认', mounting: '挂载中…', mounted: '已挂载', failed: '挂载失败',
}

/** Small host-neutral view that #12 can embed in the preset form and session panel. */
export function VolumeMountPanel({ mode, mount, state, mounts = [], onSubmit }: VolumeMountPanelProps) {
  const [name, setName] = useState(mount?.name ?? '')
  const [path, setPath] = useState(mount?.path ?? '')
  const [accessMode, setAccessMode] = useState<VolumeMountPreset['accessMode']>(mount?.accessMode ?? 'readWrite')
  const [readProbePath, setReadProbePath] = useState(mount?.readProbePath ?? '')
  const [nonEmptyConfirmed, setNonEmptyConfirmed] = useState(mount?.allowNonEmpty === true)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<VolumeMountState | undefined>(state)
  const submit = async () => {
    if (!name || !path || !onSubmit || pending) return
    setPending(true)
    setResult({ status: 'checking', updatedAt: Date.now() })
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    if (mode === 'running') setResult({ status: 'mounting', updatedAt: Date.now() })
    const confirmationId = result?.conflict?.confirmationId
    try {
      const next = await onSubmit({ provider: 'aliyun', name, path, accessMode, allowNonEmpty: nonEmptyConfirmed, ...(readProbePath ? { readProbePath } : {}) }, !!confirmationId, confirmationId)
      if (next) setResult(next)
      else if (mode === 'preset') setResult({ status: 'mounted', mount: { name, path, accessMode }, updatedAt: Date.now() })
    } catch (error) {
      setResult({ status: 'failed', reason: error instanceof Error ? error.message : String(error), updatedAt: Date.now() })
    } finally { setPending(false) }
  }
  const current = result ?? state
  const status = current?.status === 'mounted' && mode === 'preset' ? '预设已配置，请保存设置' : current ? labels[current.status] : ''
  return (
    <section aria-label={mode === 'preset' ? '持久化工作区' : '已挂载目录'} style={{ display: 'grid', gap: 8 }}>
      <strong>{mode === 'preset' ? '持久化工作区' : '已挂载目录'}</strong>
      {mounts.map(item => <div key={item.path} style={{ ...mono, display: 'flex', gap: 12 }}><span>{item.path}</span><span>{item.name}</span></div>)}
      {(mode === 'running' || mount) && <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 6 }}>
        <label>卷名称<input aria-label="卷名称" value={name} onChange={event => setName(event.target.value)} /></label>
        <label>沙箱路径<input aria-label="沙箱路径" value={path} onChange={event => setPath(event.target.value)} style={mono} /></label>
        <label>访问模式<select aria-label="访问模式" value={accessMode} onChange={event => setAccessMode(event.target.value as VolumeMountPreset['accessMode'])}><option value="readOnly">只读</option><option value="readWrite">读写</option></select></label>
        {accessMode === 'readOnly' && <label>只读验证文件<input aria-label="只读验证文件" value={readProbePath} onChange={event => setReadProbePath(event.target.value)} style={mono} /></label>}
        <span style={mono}>实际模式由卷配置确认</span>
      </div>}
      {current && <div role={current.status === 'failed' ? 'alert' : 'status'} style={mono}>
        {status}{current.conflict ? '：' + current.conflict.message : current.reason ? '：' + current.reason : ''}
        {current.mount?.accessMode ? ' · ' + (current.mount.accessMode === 'readOnly' ? '只读复核通过' : '读写复核通过') : ''}
      </div>}
      {current?.conflict?.confirmationId && <p role="alert">目标目录非空，继续挂载会暂时遮蔽现有文件。请再次确认。</p>}
      {mode === 'preset' && <label><input type="checkbox" checked={nonEmptyConfirmed} onChange={event => setNonEmptyConfirmed(event.target.checked)} /> 保存此预设前确认目标目录可能有现有文件</label>}
      {mode === 'preset' && onSubmit && <button type="button" disabled={pending || !name || !path || !nonEmptyConfirmed} onClick={() => void submit()}>{pending ? '保存中…' : '保存到创建预设'}</button>}
      {mode === 'running' && onSubmit && <button type="button" disabled={pending || !name || !path} onClick={() => void submit()}>{pending ? '挂载中…' : current?.conflict?.confirmationId ? '确认覆盖并挂载' : '追加已有卷'}</button>}
    </section>
  )
}
