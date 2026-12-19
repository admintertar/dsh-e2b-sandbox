import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import type { SandboxRuntime } from '../runtime.js'
import type { ToolRegistrar } from './types.js'
import { uploadWorkspace } from './workspace-upload/upload.js'
import { createWorkspaceUploadState, type WorkspaceUploadState } from './workspace-upload/types.js'

export function registerWorkspaceUploadTools(register: ToolRegistrar, runtime: SandboxRuntime, state: WorkspaceUploadState, ctx: Context): void {
  register(defineTool({
    name: 'e2b_upload_workspace',
    description: 'Upload files from the DSH session workspace to /home/user/workspace in the selected sandbox. Each request transfers at most 8 MiB of file data. Files are assembled and checked before replacing their targets. Existing paths are reported and skipped. Review uploaded_paths, confirmed_bytes and failed_files. Excludes .git, node_modules, links, .env files and common private key names. Tell the user which duplicates you will skip or replace. If intent is unclear or valuable data could be lost, ask first. To replace files call again with overwrite_scan_id set to the returned scan_id and exact overwrite_paths.',
    parameters: {
      overwrite_scan_id: { type: 'string', description: 'Scan ID returned by a previous upload call.' },
      overwrite_paths: { type: 'array', items: { type: 'string' }, description: 'Exact conflicting relative paths the Agent has chosen to overwrite.' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          status: { type: 'string', required: true },
          sandbox_id: { type: 'string', required: true },
          workspace_dir: { type: 'string', required: true },
          uploaded_paths: { type: 'array', items: { type: 'string' }, required: true },
          confirmed_bytes: { type: 'integer', required: true },
          failed_files: {
            type: 'array', required: true, items: {
              type: 'object', additionalProperties: false,
              properties: {
                path: { type: 'string', required: true }, status: { type: 'string', required: true },
                confirmed_bytes: { type: 'integer', required: true }, stage: { type: 'string', required: true },
                failure: { type: 'string', required: true },
                cleanup_failed_paths: { type: 'array', required: true, items: { type: 'string' } },
              },
            },
          },
          scan_id: { type: 'string' },
          uploaded: { type: 'integer', required: true },
          unchanged: { type: 'integer', required: true },
          unchanged_paths: { type: 'array', items: { type: 'string' }, required: true },
          skipped_paths: { type: 'array', items: { type: 'string' }, required: true },
          conflicts: { type: 'array', items: { type: 'string' }, required: true },
          blocked_paths: { type: 'array', items: { type: 'string' }, required: true },
          message: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    // Use DSH's local-host dispatch so remote sessions never fall back to local files.
    timeoutMs: 180_000,
    async execute(args, exec) {
      return uploadWorkspace(ctx, runtime, state, args.overwrite_scan_id, args.overwrite_paths, exec)
    },
  }))
}

export { createWorkspaceUploadState }
