import type { Sandbox } from 'e2b'
import type { resolveDeployment } from '../runtime/deployment.js'
import type { SandboxView } from '../runtime/metadata.js'
import { AliyunVolumeAdapter, VolumeMountError } from './aliyun.js'
import type { VolumeMountStateStore } from './state.js'
import type { VolumeMountPreset, VolumeMountState } from './types.js'
import { validateVolumeMount } from './validation.js'
import { requireReportedMount, verifyVolumeAccess } from './verification.js'

interface MountContext {
  sandbox: Sandbox
  signal: AbortSignal
  states: VolumeMountStateStore
  authorize(): Promise<Pick<Awaited<ReturnType<typeof resolveDeployment>>, 'volumeRequest' | 'redact'>>
  info(): Promise<SandboxView>
  progress(status: 'checking' | 'mounting'): void
}

export function mountFailure(reason: string): VolumeMountState {
  return { status: 'failed', reason, updatedAt: Date.now() }
}

/** Called under the runtime's connection/sandbox lock. Only a matching selection can confirm or retry. */
export async function appendVolume(context: MountContext, mount: VolumeMountPreset, confirmationId?: string): Promise<VolumeMountState> {
  const { sandbox, signal, states, authorize, info, progress } = context
  const { name, path, accessMode, readProbePath } = mount
  const invalid = validateVolumeMount(mount)
  if (invalid) return mountFailure(invalid.message)
  const key = JSON.stringify([name, path])
  const previous = states.get(key)
  const confirmed = !!confirmationId && previous?.conflict?.confirmationId === confirmationId
    && previous.mount?.accessMode === accessMode && previous.mount.readProbePath === readProbePath
  let applied = previous?.status === 'failed' && previous.requestApplied === true
  let phase = 'checking the selected sandbox'
  const record = { name, path, accessMode }
  let redact = (_error: unknown) => new Error('sandbox authorization is unavailable')
  try {
    progress('checking')
    redact = (await authorize()).redact
    let current = await info()
    if (current.state !== 'running') throw new Error('sandbox is not running')
    if (!applied) {
      const conflict = validateVolumeMount(mount, current.volumeMounts)
      if (conflict) return states.check(key, conflict)
      phase = 'inspecting the mount directory'
      await authorize()
      const nonEmpty = await sandbox.files.exists(path, { signal }) && (await sandbox.files.list(path, { signal })).length > 0
      const warning = validateVolumeMount(mount, [], nonEmpty, confirmed)
      if (warning) return states.check(key, warning, { ...record, readProbePath })
      const active = await authorize()
      const adapter = new AliyunVolumeAdapter({ request: input => active.volumeRequest(input.path, input.body, input.signal) })
      states.begin(key)
      progress('mounting')
      phase = 'submitting the mount'
      await adapter.append(sandbox.sandboxId, mount, signal)
      applied = true
      phase = 'checking mount metadata'
      current = await info()
      if (current.state !== 'running') throw new Error('sandbox is not running')
    }
    phase = 'checking mount metadata'
    requireReportedMount(current.volumeMounts, mount)
    await authorize()
    phase = accessMode === 'readOnly' ? 'reading the specified file' : 'verifying read/write access'
    await verifyVolumeAccess(sandbox, path, accessMode, readProbePath, signal)
    return states.mounted(key, record, true)
  } catch (error) {
    const message = signal.aborted ? 'request canceled or timed out' : error instanceof VolumeMountError ? error.message : redact(error).message
    const prefix = applied ? 'Mount accepted. Retry verification only. ' : ''
    return states.failed(key, prefix + phase + ': ' + message, applied, record)
  }
}
