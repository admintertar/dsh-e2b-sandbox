import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../runtime.js'
import type { VolumeMountPreset } from '../volumes/types.js'
import type { ToolRegistrar } from './types.js'
import { requireAgent, RESULT_OBJECT } from './shared.js'

function mountArgs(args: { volume_name?: unknown; mount_path?: unknown; access_mode?: unknown }): VolumeMountPreset {
  if (typeof args.volume_name !== 'string' || typeof args.mount_path !== 'string') {
    throw new ToolArgsError(['volume_name and mount_path are required'])
  }
  const accessMode = args.access_mode ?? 'readWrite'
  if (accessMode !== 'readOnly' && accessMode !== 'readWrite') throw new ToolArgsError(['access_mode must be readOnly or readWrite'])
  return { provider: 'aliyun', name: args.volume_name, path: args.mount_path, accessMode }
}

export function registerVolumeTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_mount_volume',
    description: 'Append an existing Alibaba Team volume to the selected running sandbox and verify its mount metadata.',
    parameters: {
      volume_name: { type: 'string', required: true, description: 'Existing volume name in the current Alibaba Team.' },
      mount_path: { type: 'string', required: true, description: 'Normalized absolute path inside the sandbox.' },
      access_mode: { type: 'string', description: 'Expected mode: readOnly or readWrite. The service volume configuration is authoritative.' },
      confirm_non_empty: { type: 'boolean', description: 'Confirm that existing files at the target path may be hidden while mounted.' },
      confirmation_id: { type: 'string', description: 'Confirmation ID returned when the target directory is non-empty.' },
    },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent', timeoutMs: 120_000,
    async execute(args, exec) {
      const mount = mountArgs(args)
      return runtime.mountVolume(requireAgent(exec), mount, exec.signal, args.confirm_non_empty === true, args.confirmation_id)
    },
  }))
}
