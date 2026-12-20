import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../runtime.js'
import type { ToolRegistrar } from './types.js'
import { RESULT_OBJECT, requireAgent, sandboxView } from './shared.js'
import type { VolumeMountPreset } from '../volumes/types.js'
export function registerSandboxTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_create_sandbox',
    description: 'Create an E2B-compatible sandbox and select it for this session.',
    parameters: {
      template: { type: 'string', description: 'Optional configured template ID override.' },
      volume_name: { type: 'string', description: 'Optional existing Alibaba Team volume name.' },
      mount_path: { type: 'string', description: 'Absolute sandbox path for the named volume.' },
      access_mode: { type: 'string', description: 'Expected volume mode: readOnly or readWrite.' },
    },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 180_000,
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const template = args.template?.trim() || undefined
      const hasVolume = args.volume_name !== undefined || args.mount_path !== undefined || args.access_mode !== undefined
      if (!hasVolume) return sandboxView(await runtime.create(agent, template, exec.signal))
      if (typeof args.volume_name !== 'string' || typeof args.mount_path !== 'string') {
        throw new ToolArgsError(['volume_name and mount_path must be provided together'])
      }
      const accessMode = args.access_mode ?? 'readWrite'
      if (accessMode !== 'readOnly' && accessMode !== 'readWrite') throw new ToolArgsError(['access_mode must be readOnly or readWrite'])
      const mount: VolumeMountPreset = { provider: 'aliyun', name: args.volume_name, path: args.mount_path, accessMode }
      return sandboxView(await runtime.create(agent, template, exec.signal, mount))
    },
  }))
  register(defineTool({
    name: 'e2b_list_sandboxes',
    description: 'List up to 50 sandboxes visible to the configured E2B API key.',
    parameters: {},
    output: { schema: { type: 'array', items: RESULT_OBJECT }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(_args, exec) { return (await runtime.list(exec.signal)).map(sandboxView) },
  }))
  register(defineTool({
    name: 'e2b_connect_sandbox',
    description: 'Connect to a sandbox ID and select it for this session. Connecting a paused sandbox resumes it.',
    parameters: { sandbox_id: { type: 'string', required: true, description: 'Sandbox ID visible to the configured E2B API key.' } },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(args, exec) { return sandboxView(await runtime.connect(requireAgent(exec), args.sandbox_id, exec.signal)) },
  }))
  register(defineTool({
    name: 'e2b_get_sandbox_info',
    description: 'Get current lifecycle information for a sandbox ID.',
    parameters: { sandbox_id: { type: 'string', required: true, description: 'Sandbox ID to inspect.' } },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) { return sandboxView(await runtime.getInfo(args.sandbox_id, exec.signal)) },
  }))
  register(defineTool({
    name: 'e2b_pause_sandbox',
    description: 'Pause the sandbox selected in this session. A paused Aliyun sandbox retains files and may still incur storage charges.',
    parameters: {},
    output: { schema: { type: 'boolean' }, render: (_args, value) => [{ type: 'text', text: `Paused: ${String(value)}` }] },
    host: 'independent',
    async execute(_args, exec) { return runtime.pause(requireAgent(exec), exec.signal) },
  }))
  register(defineTool({
    name: 'e2b_resume_sandbox',
    description: 'Resume the sandbox selected in this session.',
    parameters: {},
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(_args, exec) { return sandboxView(await runtime.resume(requireAgent(exec), exec.signal)) },
  }))
  register(defineTool({
    name: 'e2b_renew_sandbox',
    description: 'Extend the selected sandbox lifetime from now and return the service-confirmed expiry. Check the current expiry before choosing a duration because a shorter duration can shorten the remaining lifetime.',
    parameters: { timeout_ms: { type: 'number', required: true, description: 'Total lifetime from now in milliseconds, as an integer of at least 1000. This may shorten the current remaining lifetime. Service account limits apply.' } },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(args, exec) { return sandboxView(await runtime.renew(requireAgent(exec), args.timeout_ms, exec.signal)) },
  }))
  register(defineTool({
    name: 'e2b_destroy_sandbox',
    description: 'Permanently destroy the sandbox selected in this session.',
    parameters: {},
    output: { schema: { type: 'boolean' }, render: (_args, value) => [{ type: 'text', text: `Destroyed: ${String(value)}` }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(_args, exec) { return runtime.destroy(requireAgent(exec), exec.signal) },
  }))
}
