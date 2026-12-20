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
    description: 'List the first page of up to 50 sandboxes visible to the configured E2B API key.',
    parameters: {},
    output: { schema: { type: 'array', items: RESULT_OBJECT }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(_args, exec) { return (await runtime.list(exec.signal)).map(sandboxView) },
  }))
  register(defineTool({
    name: 'e2b_list_sandbox_page',
    description: 'List one service-filtered page of sandboxes. Pass next_token from the previous result to continue.',
    parameters: {
      next_token: { type: 'string', description: 'Opaque next-page token returned by this tool.' },
      state: { type: 'string', enum: ['running', 'paused'], description: 'Filter by sandbox state.' },
      template: { type: 'string', description: 'Filter by template ID.' },
      project_id: { type: 'string', description: 'Filter by the configured non-secret project metadata marker.' },
    },
    output: { schema: { type: 'object', additionalProperties: false, properties: {
      items: { type: 'array', items: RESULT_OBJECT }, nextToken: { type: 'string' },
    } }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    timeoutMs: 30_000,
    async execute(args, exec) {
      const page = await runtime.listPage(exec.signal, {
        nextToken: args.next_token, state: args.state as 'running' | 'paused' | undefined,
        template: args.template, projectId: args.project_id,
      })
      return { items: page.items.map(sandboxView), ...(page.nextToken ? { nextToken: page.nextToken } : {}) }
    },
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
    name: 'e2b_prepare_network_update',
    description: 'Read and display a complete outbound policy diff for the selected sandbox. This does not change the sandbox.',
    parameters: {
      allow_out: { type: 'string', description: 'Comma- or space-separated outbound hostnames, IP addresses or CIDR ranges.' },
      deny_out: { type: 'string', description: 'Comma- or space-separated denied hostnames, IP addresses or CIDR ranges.' },
    },
    output: { schema: RESULT_OBJECT, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) {
      const diff = await runtime.prepareNetworkUpdate(requireAgent(exec), args.allow_out ?? '', args.deny_out ?? '', exec.signal)
      const summarize = (value: typeof diff.current) => ({
        allowOut: [...value.allowOut], denyOut: [...value.denyOut], allowInternetAccess: value.allowInternetAccess,
        credentialRuleCount: value.credentialRuleCount, credentialRuleHosts: [...value.credentialRuleHosts], proxy: value.proxy,
      })
      return { confirmationId: diff.confirmationId, sandboxId: diff.sandboxId,
        current: summarize(diff.current), updated: summarize(diff.updated) }
    },
  }))
  register(defineTool({
    name: 'e2b_apply_network_update',
    description: 'Apply a displayed outbound policy diff after explicitly confirming its confirmation ID.',
    parameters: {
      confirmation_id: { type: 'string', required: true, description: 'Confirmation ID returned by e2b_prepare_network_update.' },
      confirmed: { type: 'boolean', required: true, description: 'Set true only after the complete policy diff has been reviewed.' },
    },
    output: { schema: { type: 'boolean' }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    host: 'independent',
    async execute(args, exec) {
      return runtime.applyNetworkUpdate(requireAgent(exec), args.confirmation_id, args.confirmed, exec.signal)
    },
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
