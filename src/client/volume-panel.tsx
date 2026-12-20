import { useState } from 'react'
import type { VolumeMountPreset, VolumeMountState } from '../volumes/types.js'

export interface VolumeMountPanelProps {
  readonly mode: 'preset' | 'running'
  readonly mount?: Partial<VolumeMountPreset>
  readonly state?: VolumeMountState
  readonly mounts?: readonly { name: string; path: string }[]
  readonly onSubmit?: (mount: VolumeMountPreset) => void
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
  const submit = () => {
    if (name && path && onSubmit) onSubmit({ provider: 'aliyun', name, path, accessMode })
  }
  return (
    <section aria-label={mode === 'preset' ? '持久化工作区' : '已挂载目录'} style={{ display: 'grid', gap: 8 }}>
      <strong>{mode === 'preset' ? '持久化工作区' : '已挂载目录'}</strong>
      {mounts.map(item => <div key={item.path} style={{ ...mono, display: 'flex', gap: 12 }}><span>{item.path}</span><span>{item.name}</span></div>)}
      {mount && <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 6 }}>
        <label>卷名称<input aria-label="卷名称" value={name} onChange={event => setName(event.target.value)} /></label>
        <label>沙箱路径<input aria-label="沙箱路径" value={path} onChange={event => setPath(event.target.value)} style={mono} /></label>
        <label>访问模式<select aria-label="访问模式" value={accessMode} onChange={event => setAccessMode(event.target.value as VolumeMountPreset['accessMode'])}><option value="readOnly">只读</option><option value="readWrite">读写</option></select></label>
        <span style={mono}>实际模式由卷配置确认</span>
      </div>}
      {state && <div role={state.status === 'failed' ? 'alert' : 'status'} style={mono}>
        {labels[state.status]}{state.conflict ? '：' + state.conflict.message : state.reason ? '：' + state.reason : ''}
      </div>}
      {state?.conflict?.confirmationId && <code style={mono}>confirmation_id: {state.conflict.confirmationId}</code>}
      {mode === 'preset' && onSubmit && <button type="button" onClick={submit}>保存到创建预设</button>}
      {mode === 'running' && onSubmit && <button type="button" onClick={submit}>追加已有卷</button>}
    </section>
  )
}
