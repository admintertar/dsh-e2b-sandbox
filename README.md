# DSH E2B Sandbox Plugin

`dsh-e2b-sandbox` adds E2B-compatible sandbox management, command and file tools, and a settings page to DSH. It defaults to Alibaba Cloud Agent Sandbox (Speed Edition) and can connect to other services that implement the E2B API.

## Features

- Configure the API URL, sandbox domain, template, timeout, and API key in DSH settings. The Alibaba Cloud defaults are `https://api.cn-hangzhou.sandbox.aliyuncs.com`, `cn-hangzhou.sandbox.aliyuncs.com`, and `code-interpreter-v1`. The URL and domain identify the region.
- Let the Agent create, list, connect, inspect, pause, resume, and destroy sandboxes as needed.
- Run shell commands and read or write text files in the sandbox selected for the current session.
- Upload new files from the current DSH session workspace. Existing paths are returned as duplicates so the Agent can skip them or confirm selected replacements in a separate call.

## Install and configure

Version 0.2.0 is available from [GitHub Releases](https://github.com/admintertar/dsh-e2b-sandbox/releases). With DSH 0.3.0-rc.4, either build and install it from the source directory or install the downloaded tarball.

```sh
npm ci
npm pack
dsh plugin --profile web add "$PWD/dsh-e2b-sandbox-0.2.0.tgz"
```

To use a prebuilt package from [GitHub Releases](https://github.com/admintertar/dsh-e2b-sandbox/releases), replace the local path in the install command with the download URL of a `dsh-e2b-sandbox-*.tgz` asset.

For Web, add `"dsh-e2b-sandbox"` to `dsh.profile.bundles` in `$DSH_HOME/profiles/web/package.json`, replacing the earlier `@deepseek-ai/dsh-e2b-sandbox` entry if present. Check for the matching entry with `dsh web --dump-config`. Start the Web service with `dsh web`.

The desktop app manages the `desktop` profile. Use its plugin manager to install and enable `dsh-e2b-sandbox`. When upgrading, disable the previous plugin first.

For a Windows local install, extract the source archive and select the folder containing `package.json` and `dist/` in the plugin manager. DSH links that folder directly. Version 0.2.0 includes native E2B sandbox activity in the DSH session panel. Restart DSH after updating the folder.

If activation fails with `Cannot find module .../dist/index.js`, reinstall from the `.tgz` built above. DSH may skip build scripts for Git installs. After changing the source, maintainers should run `npm run build` and commit the updated JavaScript and type declarations in `dist/` alongside the source.

**Migrating existing settings**. Quit DSH and back up any `cordis.patch.yml` files in that profile and the root of `$DSH_HOME`. For this plugin’s `id: e2b-sandbox` entries, change the ID and any existing `name` field to `dsh-e2b-sandbox`. Keep the existing `config` and credential references.

Open **Settings → E2B Sandbox** and choose **Alibaba Cloud** or **Custom E2B**. Save an API key from the Alibaba Cloud Agent Sandbox console or the selected provider. The plugin manages a separate DSH credential for each preset and reuses existing references on upgrade. The page shows only credential status after saving. After endpoint or key changes, select a sandbox again using the create or connect tool.

The API key is resolved by the Host credential provider for control-plane requests. It is not sent to the Agent, uploaded workspace, sandbox environment or ordinary tool output.

Sessions select sandboxes independently. The API key determines which resources they can manage. Sessions sharing a key have access to the same sandboxes. Connecting to a paused Alibaba Cloud sandbox resumes it. Storage charges may apply while paused.

Creating and running an Alibaba Cloud sandbox does not mean pause is enabled for its function. If `e2b_pause_sandbox` returns `pauseSession is not enabled for this function`, the server has not enabled pause for that function. The tool reports the service error. The Agent can destroy the sandbox instead. Pause enablement is managed in Alibaba Cloud.

## Agent tools

| Tool | Purpose |
| --- | --- |
| `e2b_create_sandbox` | Create and select a sandbox, optionally overriding the default template |
| `e2b_list_sandboxes` | List the first 50 sandboxes visible to the configured credentials |
| `e2b_connect_sandbox` | Connect to a sandbox ID and select it for the current session |
| `e2b_get_sandbox_info` | Inspect sandbox lifecycle information |
| `e2b_pause_sandbox`, `e2b_resume_sandbox`, `e2b_destroy_sandbox` | Manage the selected sandbox lifecycle. The service may require pause to be enabled for the function. |
| `e2b_run_command` | Run a shell command |
| `e2b_read_file`, `e2b_write_file` | Read and write text files in the selected sandbox |
| `e2b_upload_workspace` | Compare and upload files from the current session workspace |

## Upload a workspace and confirm replacements

The source is the current local DSH workspace. Select a local workspace before uploading if a remote execution host is active. Changing workspaces during transfer stops further writes.

1. Have the Agent call `e2b_create_sandbox` with `{}` or `e2b_connect_sandbox` with `{"sandbox_id":"<sandbox ID>"}`.
2. Call `e2b_upload_workspace` with `{}`. The Host copies new files individually to `/home/user/workspace`, preserving relative paths. Use the returned `workspace_dir` as `cwd` in `e2b_run_command` for project commands.
3. Review `uploaded_paths` (new), `unchanged_paths` (identical), `conflicts` (different) and `blocked_paths` (ineligible for replacement). The tool skips duplicates by default. To replace `src/main.ts`, first check that it appears in `conflicts` or `unchanged_paths`. Then call `e2b_upload_workspace` again with the returned `scan_id`.

```json
{"overwrite_scan_id":"<scan_id>","overwrite_paths":["src/main.ts"]}
```

Confirmation is valid once for 10 minutes in the same session and sandbox connection. The Host rechecks the workspace manifest, contents and corresponding remote state. Rescan with `{}` if confirmation expires or fails. An interrupted upload can leave some files written. The plugin serializes uploads and text writes per sandbox. SDK checks and writes are separate operations, so avoid concurrent changes by commands or external processes during upload.

Each upload allows 10,000 files, 64 MiB per file and 256 MiB total. It skips symbolic links, `.git`, `node_modules`, `.ssh`, `.aws`, `.npmrc`, `.netrc`, `.env`, `.env.*` and common private key filenames. Other files, including those covered by `.gitignore`, may be uploaded. Review the workspace for sensitive data first.

Alibaba Cloud limits each request body to 32 MiB including multipart overhead. Uploads use chunks of at most 8 MiB there. Custom services receive a single upload first and switch to chunks for files over 8 MiB on an explicit size rejection. New and confirmed replacement files are staged in the destination directory. Multiple chunks require `cat` in the sandbox and space for the parts and assembled file. The Host verifies size and SHA-256 and rechecks the destination before renaming. [Alibaba Cloud upload limits](https://help.aliyun.com/zh/agent-sandbox/upload-large-files-to-fc-agent-sandbox)

Session activity shows acknowledged bytes per file, then merge, verification and destination update. The result includes `uploaded_bytes` and `uploaded_paths`. On failure, check `failed_path`, `failed_phase`, `failed_chunk` and `confirmed_bytes`. The `cleanup_failed_paths` list identifies files whose temporary cleanup could not be confirmed. Check the destination if the final move was unconfirmed, rescan with `{}` and review conflicts before retrying.

## Scope and compatibility

The plugin exposes dedicated E2B tools and does not replace DSH's built-in Bash or Filesystem. CPU and memory sizing, network policies, and OSS mounts are outside the first release. Alibaba Cloud's E2B-compatible service may support a subset of the full E2B API.

The source repository includes an optional Alibaba Cloud smoke test. Set `DSH_E2B_API_KEY` and run `node test/aliyun-smoke.mjs cn-shenzhen`. It creates a temporary sandbox, runs `echo hello`, tests file round-tripping, attempts pause and resume, and destroys the sandbox. If pause is not enabled for the function, the script reports that check as skipped. Sandbox usage is billable.

Starting a new scan in the same session invalidates the previous confirmation. For service-specific limitations on file metadata, volume management and template tags, see [Alibaba Cloud E2B compatibility](https://help.aliyun.com/zh/agent-sandbox/e2b-compatibility-explanation).

See the [requirements document](docs/requirements/e2b-sandbox-plugin-requirements.md) for the design and acceptance scope.

Open the session panel in the upper right of the conversation. The **E2B Sandbox** row shows sandbox uptime. Expand it to see the remaining time and current operation, pause the sandbox, or confirm destruction. At expiry the plugin checks the service and retries if it cannot confirm the state. The Session Island only shows ongoing operations. [Session panel design and acceptance scenarios (Chinese)](docs/requirements/e2b-sandbox-plugin-requirements.md#会话面板集成)
