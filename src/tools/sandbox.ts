import { defineTool } from '@deepseek-ai/dsh-tools'
import type { SandboxRuntime } from '../runtime.js'
import type { ToolRegistrar } from './types.js'
import { RESULT_OBJECT, requireAgent, sandboxView } from './shared.js'
export function registerSandboxTools(register: ToolRegistrar, runtime: SandboxRuntime): void {
  register(defineTool({
    name: 'e2b_create_sandbox',
    description: 'Create an E2B-compatible sandbox and select it for this session.',
    parameters: { template: { type: 'string', description: 'Optional configured template ID override.' } },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 180_000,
    async execute(args, exec) {
      const agent = requireAgent(exec)
      const template = args.template?.trim() || undefined
      return sandboxView(await runtime.create(agent, template, exec.signal))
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
    name: 'e2b_destroy_sandbox',
    description: 'Permanently destroy the sandbox selected in this session.',
    parameters: {},
    output: { schema: { type: 'boolean' }, render: (_args, value) => [{ type: 'text', text: `Destroyed: ${String(value)}` }] },
    host: 'independent',
    timeoutMs: 60_000,
    async execute(_args, exec) { return runtime.destroy(requireAgent(exec), exec.signal) },
  }))
}
