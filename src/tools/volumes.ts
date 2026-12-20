import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../runtime.js'
import type { VolumeMountPreset } from '../volumes/types.js'
import type { ToolRegistrar } from './types.js'
import { requireAgent, RESULT_OBJECT } from './shared.js'

export function registerVolumeTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_mount_volume',
    description: 'Append one existing Alibaba Team volume to the selected running sandbox and verify read or read/write access.',
    parameters: {
      volume_name: { type: 'string', required: true, description: 'Existing volume name in the current Alibaba Team.' },
      mount_path: { type: 'string', required: true, description: 'Normalized absolute path inside the sandbox.' },
      access_mode: { type: 'string', enum: ['readOnly', 'readWrite'], required: true, description: 'Expected mode from the volume configuration.' },
      read_probe_path: { type: 'string', description: 'Required for readOnly. Existing file inside the mount to read for verification.' },
      confirm_non_empty: { type: 'boolean', description: 'Confirm that existing files at the target path may be hidden while mounted.' },
      confirmation_id: { type: 'string', description: 'Confirmation ID returned when the target directory is non-empty.' },
    },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent', timeoutMs: 120_000,
    async execute(args, exec) {
      if (args.access_mode !== 'readOnly' && args.access_mode !== 'readWrite') {
        throw new ToolArgsError(['access_mode must be readOnly or readWrite'])
      }
      const mount: VolumeMountPreset = {
        provider: 'aliyun', name: args.volume_name, path: args.mount_path, accessMode: args.access_mode,
        ...(args.read_probe_path ? { readProbePath: args.read_probe_path } : {}),
      }
      const state = await runtime.mountVolume(requireAgent(exec), mount, exec.signal, args.confirm_non_empty === true, args.confirmation_id)
      return {
        status: state.status, updatedAt: state.updatedAt,
        ...(state.mount ? { mount: { ...state.mount } } : {}),
        ...(state.conflict ? { conflict: { ...state.conflict } } : {}),
        ...(state.reason ? { reason: state.reason } : {}),
        ...(state.requestApplied ? { requestApplied: true } : {}),
      }
    },
  }))
}
