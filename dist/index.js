import z from "@deepseek-ai/schemastery";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { createHash, randomUUID } from "node:crypto";
import { Service } from "@deepseek-ai/cordis";
import { CommandExitError, E2B, FileType } from "e2b";
import { ToolArgsError, ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
import { isAbsolute, posix, relative, resolve, sep } from "node:path";
// src/plugin-id.ts
/** Cordis entry ID and DSH settings namespace, matching cordis.patch.yml. */
const PLUGIN_ID = "dsh-e2b-sandbox";
// src/runtime.ts
/** Host-only SDK handles. Session selection is explicit and never creates a sandbox implicitly. */
/**
* Return an error that cannot expose the API key captured by the SDK client.
* E2B normally omits authentication headers from error messages, but custom
* compatible services may echo request details in an error response.
*/
function sanitizeError(error, secret) {
	const text = (value) => String(value).split(secret).join("[redacted]");
	if (error instanceof Error) {
		const safe = new Error(text(error.message));
		safe.name = text(error.name);
		if (error.stack) safe.stack = text(error.stack);
		return safe;
	}
	return new Error(text(error));
}
function view(info) {
	return {
		sandboxId: info.sandboxId,
		templateId: info.templateId,
		state: info.state,
		endAt: info.endAt.toISOString()
	};
}
/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
var SandboxRuntime = class extends Service {
	config;
	sessions = /* @__PURE__ */ new Map();
	/** Keep the disposal guard only while callers still hold this Session. */
	disposedSessions = /* @__PURE__ */ new WeakSet();
	disposed = false;
	constructor(ctx, config) {
		super(ctx, "e2bSandbox");
		this.config = config;
		ctx.on("session/disposed", (session) => {
			const id = String(session.id);
			this.sessions.delete(id);
			this.disposedSessions.add(session);
		});
	}
	assertActive(signal) {
		signal.throwIfAborted();
		if (this.disposed) throw new Error(`${PLUGIN_ID}: plugin runtime has been disposed`);
	}
	/** Resolve credentials on every call so changing or clearing a key also invalidates cached handles. */
	async deployment(signal) {
		this.assertActive(signal);
		const settings = validateConfig(this.config());
		const { apiKeyRef, apiUrl, domain } = settings;
		const key = await this.ctx.credentials.resolve(credentialRef(apiKeyRef));
		this.assertActive(signal);
		if (!key?.value) throw new Error(`${PLUGIN_ID}: configure the API key in DSH settings`);
		return {
			connection: createHash("sha256").update(JSON.stringify([
				apiUrl,
				domain,
				apiKeyRef,
				key.value
			])).digest("hex"),
			settings,
			client: new E2B({
				apiKey: key.value,
				apiUrl,
				domain
			}),
			redact: (error) => {
				signal.throwIfAborted();
				return sanitizeError(error, key.value);
			}
		};
	}
	/** Commit the new selection only after the service confirms its public metadata. */
	async select(agent, sandbox, connection, signal) {
		this.assertActive(signal);
		const result = view(await sandbox.getInfo({ signal }));
		this.assertActive(signal);
		const id = String(agent.session.id);
		if (this.disposedSessions.has(agent.session)) throw new Error(`${PLUGIN_ID}: session was disposed while connecting to the sandbox`);
		if (result.sandboxId !== sandbox.sandboxId) throw new Error(`${PLUGIN_ID}: unexpected sandbox ID`);
		this.sessions.set(id, {
			sandbox,
			connection
		});
		return result;
	}
	/** Clean up a partially initialized sandbox using an independent timeout after cancellation. */
	async create(agent, template, signal) {
		const { client, settings, connection, redact } = await this.deployment(signal);
		let sandbox;
		try {
			sandbox = await client.Sandbox.create(template ?? settings.template, {
				timeoutMs: settings.timeoutMs,
				signal
			});
		} catch (error) {
			throw redact(error);
		}
		try {
			return await this.select(agent, sandbox, connection, signal);
		} catch (error) {
			try {
				await sandbox.kill({ requestTimeoutMs: 1e4 });
			} catch {
				this.ctx.logger.warn(`${PLUGIN_ID}: check cleanup of %s after incomplete creation`, sandbox.sandboxId);
			}
			throw redact(error);
		}
	}
	/** Return one bounded page of running and paused sandboxes. */
	async list(signal) {
		const { client, redact } = await this.deployment(signal);
		try {
			const paginator = client.Sandbox.list({
				limit: 50,
				requestTimeoutMs: 25e3
			});
			const items = paginator.hasNext ? await paginator.nextItems({ signal }) : [];
			this.assertActive(signal);
			return items.map(view);
		} catch (error) {
			throw redact(error);
		}
	}
	async connect(agent, sandboxId, signal) {
		const { client, connection, redact } = await this.deployment(signal);
		try {
			const sandbox = await client.Sandbox.connect(sandboxId, { signal });
			return await this.select(agent, sandbox, connection, signal);
		} catch (error) {
			throw redact(error);
		}
	}
	/** A selection cannot migrate between endpoints, even if both services use the same sandbox ID. */
	async selection(agent, signal) {
		const id = String(agent.session.id);
		const selected = this.sessions.get(id);
		if (!selected) throw new Error(`${PLUGIN_ID}: no sandbox is selected; create or connect one first`);
		const active = await this.deployment(signal);
		if (this.sessions.get(id) !== selected || active.connection !== selected.connection) {
			if (this.sessions.get(id) === selected) this.sessions.delete(id);
			throw new Error(`${PLUGIN_ID}: connection changed; create or connect a sandbox again`);
		}
		return {
			...selected,
			client: active.client,
			redact: active.redact
		};
	}
	async selected(agent, signal) {
		return (await this.selection(agent, signal)).sandbox;
	}
	async getInfo(sandboxId, signal) {
		const { client, redact } = await this.deployment(signal);
		try {
			return view(await client.Sandbox.getInfo(sandboxId, { signal }));
		} catch (error) {
			throw redact(error);
		}
	}
	async pause(agent, signal) {
		const { sandbox, redact } = await this.selection(agent, signal);
		try {
			return await sandbox.pause({
				keepMemory: true,
				signal
			});
		} catch (error) {
			throw redact(error);
		}
	}
	/** Connecting a paused sandbox refreshes its data-plane credentials. */
	async resume(agent, signal) {
		const { sandbox, client, connection, redact } = await this.selection(agent, signal);
		try {
			const resumed = await client.Sandbox.connect(sandbox.sandboxId, { signal });
			return await this.select(agent, resumed, connection, signal);
		} catch (error) {
			throw redact(error);
		}
	}
	/** Forget every local selection referring to a deleted resource. */
	async destroy(agent, signal) {
		const { sandbox, connection, redact } = await this.selection(agent, signal);
		let destroyed;
		try {
			destroyed = await sandbox.kill({ signal });
		} catch (error) {
			throw redact(error);
		}
		for (const [id, selected] of this.sessions) if (selected.connection === connection && selected.sandbox.sandboxId === sandbox.sandboxId) this.sessions.delete(id);
		return destroyed;
	}
	/** The SDK throws on non-zero process exits. Preserve exit status and both output streams. */
	async run(agent, command, cwd, signal) {
		const { sandbox, redact } = await this.selection(agent, signal);
		try {
			return await sandbox.commands.run(command, {
				cwd,
				signal,
				timeoutMs: 115e3
			});
		} catch (error) {
			if (error instanceof CommandExitError) return error;
			throw redact(error);
		}
	}
	/** Remote resources remain available for explicit reuse until destroyed or timed out. */
	dispose() {
		this.disposed = true;
		this.sessions.clear();
	}
};
// src/tools.ts
const RESULT_OBJECT = { type: "json" };
const EMPTY_RESULT = { type: "json" };
const MAX_TEXT_FILE_BYTES = 2097152;
const WORKSPACE_DIR = "/home/user/workspace";
const MAX_WORKSPACE_FILE_BYTES = 67108864;
const MAX_WORKSPACE_FILES = 1e4;
const MAX_WORKSPACE_BYTES = 268435456;
const MAX_COMMAND_OUTPUT_CHARS = 1e5;
/** Register all E2B tools for the calling Host plugin fiber. */
function registerTools(ctx, runtime) {
	const pendingScans = /* @__PURE__ */ new Map();
	const uploadLocks = /* @__PURE__ */ new Map();
	const registrations = [];
	const register = (tool) => {
		registrations.push(ctx.tools.register(tool));
	};
	register(defineTool({
		name: "e2b_create_sandbox",
		description: "Create an E2B-compatible sandbox and select it for this session.",
		parameters: { template: {
			type: "string",
			description: "Optional configured template ID override."
		} },
		output: {
			schema: RESULT_OBJECT,
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		host: "independent",
		timeoutMs: 18e4,
		async execute(args, exec) {
			const agent = requireAgent(exec);
			const template = args.template?.trim() || void 0;
			return sandboxView(await runtime.create(agent, template, exec.signal));
		}
	}));
	register(defineTool({
		name: "e2b_list_sandboxes",
		description: "List up to 50 sandboxes visible to the configured E2B API key.",
		parameters: {},
		output: {
			schema: {
				type: "array",
				items: RESULT_OBJECT
			},
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		host: "independent",
		timeoutMs: 3e4,
		async execute(_args, exec) {
			return (await runtime.list(exec.signal)).map(sandboxView);
		}
	}));
	register(defineTool({
		name: "e2b_connect_sandbox",
		description: "Connect to a sandbox ID and select it for this session. Connecting a paused sandbox resumes it.",
		parameters: { sandbox_id: {
			type: "string",
			required: true,
			description: "Sandbox ID visible to the configured E2B API key."
		} },
		output: {
			schema: RESULT_OBJECT,
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		host: "independent",
		timeoutMs: 6e4,
		async execute(args, exec) {
			return sandboxView(await runtime.connect(requireAgent(exec), args.sandbox_id, exec.signal));
		}
	}));
	register(defineTool({
		name: "e2b_get_sandbox_info",
		description: "Get current lifecycle information for a sandbox ID.",
		parameters: { sandbox_id: {
			type: "string",
			required: true,
			description: "Sandbox ID to inspect."
		} },
		output: {
			schema: RESULT_OBJECT,
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		host: "independent",
		async execute(args, exec) {
			return sandboxView(await runtime.getInfo(args.sandbox_id, exec.signal));
		}
	}));
	register(defineTool({
		name: "e2b_pause_sandbox",
		description: "Pause the sandbox selected in this session. A paused Aliyun sandbox retains files and may still incur storage charges.",
		parameters: {},
		output: {
			schema: { type: "boolean" },
			render: (_args, value) => [{
				type: "text",
				text: `Paused: ${String(value)}`
			}]
		},
		host: "independent",
		async execute(_args, exec) {
			return runtime.pause(requireAgent(exec), exec.signal);
		}
	}));
	register(defineTool({
		name: "e2b_resume_sandbox",
		description: "Resume the sandbox selected in this session.",
		parameters: {},
		output: {
			schema: RESULT_OBJECT,
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		host: "independent",
		timeoutMs: 6e4,
		async execute(_args, exec) {
			return sandboxView(await runtime.resume(requireAgent(exec), exec.signal));
		}
	}));
	register(defineTool({
		name: "e2b_destroy_sandbox",
		description: "Permanently destroy the sandbox selected in this session.",
		parameters: {},
		output: {
			schema: { type: "boolean" },
			render: (_args, value) => [{
				type: "text",
				text: `Destroyed: ${String(value)}`
			}]
		},
		host: "independent",
		timeoutMs: 6e4,
		async execute(_args, exec) {
			return runtime.destroy(requireAgent(exec), exec.signal);
		}
	}));
	register(defineTool({
		name: "e2b_run_command",
		description: "Run a shell command in the sandbox selected in this session.",
		parameters: {
			command: {
				type: "string",
				required: true,
				description: "Shell command to run inside the selected sandbox."
			},
			cwd: {
				type: "string",
				description: "Optional absolute working directory inside the sandbox."
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					exitCode: {
						type: "integer",
						required: true
					},
					stdout: {
						type: "string",
						required: true
					},
					stderr: {
						type: "string",
						required: true
					},
					truncated: {
						type: "boolean",
						required: true
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		host: "independent",
		timeoutMs: 12e4,
		async execute(args, exec) {
			if (args.cwd !== void 0 && !posix.isAbsolute(args.cwd)) throw new ToolArgsError(["cwd must be an absolute path inside the sandbox"]);
			const result = await runtime.run(requireAgent(exec), args.command, args.cwd, exec.signal);
			const stdout = result.stdout.slice(0, MAX_COMMAND_OUTPUT_CHARS);
			const remaining = Math.max(0, MAX_COMMAND_OUTPUT_CHARS - stdout.length);
			const stderr = result.stderr.slice(0, remaining);
			return {
				exitCode: result.exitCode,
				stdout,
				stderr,
				truncated: stdout.length < result.stdout.length || stderr.length < result.stderr.length
			};
		}
	}));
	register(defineTool({
		name: "e2b_read_file",
		description: "Read a UTF-8 text file from the sandbox selected in this session.",
		parameters: { path: {
			type: "string",
			required: true,
			description: "Absolute sandbox path to a regular UTF-8 text file."
		} },
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					content: {
						type: "string",
						required: true
					},
					truncated: {
						type: "boolean",
						required: true
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: value.content
			}]
		},
		host: "independent",
		timeoutMs: 3e4,
		async execute(args, exec) {
			const sandboxPath = absoluteSandboxPath(args.path);
			const sandbox = await runtime.selected(requireAgent(exec), exec.signal);
			const info = await sandbox.files.getInfo(sandboxPath, { signal: exec.signal });
			if (info.type !== "file") throw new ToolArgsError(["path must point to a regular file"]);
			if (info.size > MAX_TEXT_FILE_BYTES) throw new ToolArgsError([`file exceeds the ${MAX_TEXT_FILE_BYTES} byte text limit`]);
			return {
				content: await sandbox.files.read(sandboxPath, {
					format: "text",
					signal: exec.signal
				}),
				truncated: false
			};
		}
	}));
	register(defineTool({
		name: "e2b_write_file",
		description: "Write a UTF-8 text file in the sandbox selected in this session.",
		parameters: {
			path: {
				type: "string",
				required: true,
				description: "Absolute file path inside the sandbox."
			},
			content: {
				type: "string",
				required: true,
				description: "Complete UTF-8 text content to write."
			},
			overwrite: {
				type: "boolean",
				description: "Explicitly confirm replacing an existing remote file."
			}
		},
		output: {
			schema: EMPTY_RESULT,
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		host: "independent",
		timeoutMs: 3e4,
		async execute(args, exec) {
			const sandboxPath = absoluteSandboxPath(args.path);
			const sandbox = await runtime.selected(requireAgent(exec), exec.signal);
			return withUploadLock(uploadLocks, sandbox.sandboxId, async () => {
				const exists = await sandbox.files.exists(sandboxPath, { signal: exec.signal });
				if (exists && args.overwrite !== true) return {
					status: "conflict",
					path: sandboxPath,
					message: "Review the existing file before retrying with overwrite: true."
				};
				await sandbox.files.write(sandboxPath, args.content, { signal: exec.signal });
				return exists ? {
					status: "updated",
					path: sandboxPath,
					message: ""
				} : {
					status: "created",
					path: sandboxPath,
					message: ""
				};
			});
		}
	}));
	register(defineTool({
		name: "e2b_upload_workspace",
		description: "Upload new files from the DSH session workspace to /home/user/workspace in the selected sandbox. Excludes .git, node_modules, links, .env files and common private key names. Existing paths are reported and skipped. Tell the user which duplicates you will skip or replace. If intent is unclear or valuable data could be lost, ask first. To replace files call again with overwrite_scan_id set to the returned scan_id and exact overwrite_paths.",
		parameters: {
			overwrite_scan_id: {
				type: "string",
				description: "Scan ID returned by a previous upload call."
			},
			overwrite_paths: {
				type: "array",
				items: { type: "string" },
				description: "Exact conflicting relative paths the Agent has chosen to overwrite."
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					status: {
						type: "string",
						required: true
					},
					sandbox_id: {
						type: "string",
						required: true
					},
					workspace_dir: {
						type: "string",
						required: true
					},
					uploaded_paths: {
						type: "array",
						items: { type: "string" },
						required: true
					},
					scan_id: { type: "string" },
					uploaded: {
						type: "integer",
						required: true
					},
					unchanged: {
						type: "integer",
						required: true
					},
					unchanged_paths: {
						type: "array",
						items: { type: "string" },
						required: true
					},
					skipped_paths: {
						type: "array",
						items: { type: "string" },
						required: true
					},
					conflicts: {
						type: "array",
						items: { type: "string" },
						required: true
					},
					blocked_paths: {
						type: "array",
						items: { type: "string" },
						required: true
					},
					message: { type: "string" }
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		timeoutMs: 18e4,
		async execute(args, exec) {
			return uploadWorkspace(ctx, runtime, pendingScans, uploadLocks, args.overwrite_scan_id, args.overwrite_paths, exec);
		}
	}));
	ctx.effect(() => () => {
		for (const dispose of registrations.reverse()) dispose();
		pendingScans.clear();
	}, `${PLUGIN_ID}: agent tools`);
}
async function uploadWorkspace(ctx, runtime, pendingScans, uploadLocks, scanId, overwritePaths, exec) {
	const agent = requireAgent(exec);
	const sandbox = await runtime.selected(agent, exec.signal);
	return withUploadLock(uploadLocks, sandbox.sandboxId, async () => {
		if (ctx.workingDirectory.host(agent.session)) throw new ToolArgsError(["select a local DSH workspace before uploading"]);
		if (await runtime.selected(agent, exec.signal) !== sandbox) throw new ToolArgsError(["the selected sandbox changed while waiting to upload. Scan again"]);
		return uploadWorkspaceLocked(ctx, sandbox, pendingScans, scanId, overwritePaths, agent, exec);
	});
}
/** Serialize uploads to one sandbox so overlapping scans cannot invalidate each other's checks. */
async function withUploadLock(locks, sandboxId, action) {
	const previous = locks.get(sandboxId) ?? Promise.resolve();
	let release;
	const current = new Promise((resolve) => {
		release = resolve;
	});
	locks.set(sandboxId, current);
	await previous;
	try {
		return await action();
	} finally {
		release();
		if (locks.get(sandboxId) === current) locks.delete(sandboxId);
	}
}
async function uploadWorkspaceLocked(ctx, sandbox, pendingScans, scanId, overwritePaths, agent, exec) {
	exec.signal.throwIfAborted();
	const sessionId = String(agent.session.id);
	prunePendingScans(pendingScans);
	const pending = scanId === void 0 ? void 0 : pendingScans.get(scanId);
	const requested = new Set(overwritePaths);
	if (scanId !== void 0) {
		if (!pending || pending.sessionId !== sessionId || pending.sandbox.deref() !== sandbox) throw new ToolArgsError(["overwrite_scan_id is invalid, expired, or belongs to another session or sandbox"]);
		pendingScans.delete(scanId);
		const allowed = /* @__PURE__ */ new Set([...pending.unchangedPaths, ...pending.conflictingPaths]);
		if (!overwritePaths?.length || requested.size !== overwritePaths.length || overwritePaths.some((path) => !allowed.has(path))) throw new ToolArgsError(["overwrite_paths must list unique, exact duplicate paths reported by this scan"]);
	} else if (overwritePaths !== void 0) throw new ToolArgsError(["overwrite_paths requires overwrite_scan_id"]);
	else for (const [id, scan] of pendingScans) if (scan.sessionId === sessionId) pendingScans.delete(id);
	const destination = {
		sandbox_id: sandbox.sandboxId,
		workspace_dir: WORKSPACE_DIR
	};
	const cwd = await ctx.workingDirectory.ensure(agent, exec.signal);
	const checkWorkspace = () => {
		exec.signal.throwIfAborted();
		if (ctx.workingDirectory.host(agent.session) || ctx.workingDirectory.get(agent.session) !== cwd) throw new ToolArgsError(["the session workspace changed during upload. Scan again"]);
	};
	checkWorkspace();
	const root = await ctx.fs.resolve(cwd, { signal: exec.signal });
	if (pending && root.targetKey !== pending.rootKey) throw new ToolArgsError(["the workspace changed since the scan. Scan again"]);
	if ((await ctx.fs.stat(root, exec.signal))?.type !== "directory") throw new ToolArgsError(["the current session workspace is unavailable"]);
	const files = [];
	await collectFiles(ctx, root, root, files, { totalBytes: 0 }, exec.signal);
	checkWorkspace();
	if (pending) {
		const current = new Map(files.map((file) => [file.path, file]));
		if (!sameManifest(pending.files, current)) throw new ToolArgsError(["the workspace changed since the scan; scan again before uploading"]);
		await verifyWorkspaceParents(sandbox, files, exec.signal);
		const expectedRemote = pending.existing;
		if (!sameRemoteManifest(expectedRemote, await inspectRemotePaths(sandbox, files.map((file) => file.path), exec.signal))) throw new ToolArgsError(["the sandbox files changed since the scan; scan again before uploading"]);
		let uploaded = 0;
		for (const path of requested) {
			exec.signal.throwIfAborted();
			const previous = pending.files.get(path);
			const local = current.get(path);
			if (previous === void 0 || local === void 0) throw new ToolArgsError([`file is not part of the confirmed workspace: ${path}`]);
			const bytes = await ctx.fs.readBytes(local.target, exec.signal, MAX_WORKSPACE_FILE_BYTES);
			if (hashBytes(bytes) !== previous.hash) throw new ToolArgsError([`local file changed since the scan: ${path}; scan again before upload`]);
			const currentFingerprint = await remoteFingerprint(sandbox, WORKSPACE_DIR + "/" + path, exec.signal);
			const expectedFingerprint = expectedRemote.get(path);
			if (Date.now() >= pending.expiresAt || currentFingerprint === void 0 || expectedFingerprint === void 0 || currentFingerprint.kind !== expectedFingerprint.kind || currentFingerprint.hash !== expectedFingerprint.hash || currentFingerprint.size !== expectedFingerprint.size) throw new ToolArgsError([`remote file changed since the scan: ${path}; scan again before upload`]);
			checkWorkspace();
			await sandbox.files.write(WORKSPACE_DIR + "/" + path, new Uint8Array(bytes).buffer, { signal: exec.signal });
			uploaded += 1;
		}
		const skippedPaths = [
			...pending.unchangedPaths,
			...pending.conflictingPaths,
			...pending.blockedPaths
		].filter((path) => !requested.has(path)).sort();
		const unchangedPaths = pending.unchangedPaths.filter((path) => !requested.has(path));
		return {
			status: "uploaded",
			...destination,
			uploaded,
			uploaded_paths: [...requested],
			unchanged: unchangedPaths.length,
			unchanged_paths: unchangedPaths,
			skipped_paths: skippedPaths,
			conflicts: [],
			blocked_paths: pending.blockedPaths,
			message: "Selected duplicate files were replaced. All other duplicate files were skipped."
		};
	}
	const uploaded = [];
	const unchangedPaths = [];
	const conflictingPaths = [];
	const blockedPaths = [];
	await ensureWorkspaceDirectory(sandbox, exec.signal);
	for (const file of files) await ensureWorkspaceParents(sandbox, file.path, exec.signal);
	const existing = await inspectRemotePaths(sandbox, files.map((file) => file.path), exec.signal);
	for (const file of files) {
		exec.signal.throwIfAborted();
		const targetPath = WORKSPACE_DIR + "/" + file.path;
		await ensureWorkspaceParents(sandbox, file.path, exec.signal);
		let remote = existing.get(file.path);
		if (!remote) {
			const bytes = await ctx.fs.readBytes(file.target, exec.signal, MAX_WORKSPACE_FILE_BYTES);
			if (hashBytes(bytes) !== file.hash) throw new ToolArgsError(["local file changed during upload. Scan again"]);
			remote = await remoteFingerprint(sandbox, targetPath, exec.signal);
			if (!remote) {
				checkWorkspace();
				await sandbox.files.write(targetPath, new Uint8Array(bytes).buffer, { signal: exec.signal });
				uploaded.push(file.path);
				existing.set(file.path, {
					kind: "file",
					size: bytes.byteLength,
					hash: file.hash
				});
				continue;
			}
			existing.set(file.path, remote);
		}
		if (remote.kind === "other") blockedPaths.push(file.path);
		else if (remote.hash === file.hash) unchangedPaths.push(file.path);
		else conflictingPaths.push(file.path);
	}
	const skipped = [
		...unchangedPaths,
		...conflictingPaths,
		...blockedPaths
	].sort();
	const result = {
		...destination,
		uploaded: uploaded.length,
		uploaded_paths: uploaded,
		unchanged: unchangedPaths.length,
		unchanged_paths: unchangedPaths,
		skipped_paths: skipped,
		conflicts: conflictingPaths,
		blocked_paths: blockedPaths
	};
	if (!skipped.length) return {
		...result,
		status: "uploaded"
	};
	if (!unchangedPaths.length && !conflictingPaths.length) return {
		...result,
		status: "blocked",
		message: "Blocked paths cannot be replaced."
	};
	const id = randomUUID();
	pendingScans.set(id, {
		sessionId,
		sandbox: new WeakRef(sandbox),
		rootKey: root.targetKey,
		files: new Map(files.map((file) => [file.path, file])),
		existing,
		unchangedPaths: [...unchangedPaths],
		conflictingPaths: [...conflictingPaths],
		blockedPaths: [...blockedPaths],
		expiresAt: Date.now() + 6e5
	});
	prunePendingScans(pendingScans);
	return {
		...result,
		status: "duplicates",
		scan_id: id,
		message: "Skipped duplicates. To replace selected files within 10 minutes, pass overwrite_scan_id and exact overwrite_paths from conflicts or unchanged_paths. Blocked paths cannot be replaced."
	};
}
/** Exclude common credential files before resolving or reading any file contents. */
const EXCLUDED_NAMES = /^(?:[.]git|node_modules|[.]ssh|[.]aws|[.]npmrc|[.]netrc|[.]env(?:[.].*)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?|.*[.](?:key|pem|p12|pfx|ppk))$/iu;
async function collectFiles(ctx, root, directory, files, sizeBudget, signal) {
	signal.throwIfAborted();
	const entries = await ctx.fs.listDir(directory, signal);
	for (const entry of entries) {
		signal.throwIfAborted();
		if (entry.type === "other" || EXCLUDED_NAMES.test(entry.name)) continue;
		if (!entry.name || entry.name === "." || entry.name === ".." || /[\\/\0]/u.test(entry.name)) continue;
		const lexicalPath = resolve(directory.displayPath, entry.name);
		const linkInfo = await ctx.fs.lstat(lexicalPath, void 0, signal);
		if (linkInfo === void 0 || linkInfo.type === "symlink" || linkInfo.type === "other") continue;
		const target = await ctx.fs.resolve(lexicalPath, { signal });
		if (!ctx.fs.contains(root, target) || target.targetKey === directory.targetKey) continue;
		if (entry.type === "directory" || linkInfo.type === "directory") {
			await collectFiles(ctx, root, target, files, sizeBudget, signal);
			continue;
		}
		const info = await ctx.fs.stat(target, signal);
		if (info?.type !== "file") continue;
		const filePath = relative(root.displayPath, lexicalPath).split(sep).join("/");
		if (filePath.startsWith("../") || filePath === ".." || isAbsolute(filePath)) continue;
		if (files.length >= MAX_WORKSPACE_FILES) throw new ToolArgsError([`workspace contains more than ${MAX_WORKSPACE_FILES} files`]);
		const size = info.size ?? 0;
		if (size > MAX_WORKSPACE_FILE_BYTES) throw new ToolArgsError([`file exceeds the workspace upload file limit: ${filePath}`]);
		if (sizeBudget.totalBytes + size > MAX_WORKSPACE_BYTES) throw new ToolArgsError([`workspace exceeds the ${MAX_WORKSPACE_BYTES} byte upload limit`]);
		const limit = Math.min(MAX_WORKSPACE_FILE_BYTES, MAX_WORKSPACE_BYTES - sizeBudget.totalBytes);
		const bytes = await ctx.fs.readBytes(target, signal, limit);
		if (bytes.byteLength > limit) throw new ToolArgsError(["workspace upload limit exceeded"]);
		sizeBudget.totalBytes += bytes.byteLength;
		const after = await ctx.fs.stat(target, signal);
		if (after?.type !== "file" || String(after.version) !== String(info.version) || after.size !== void 0 && after.size !== bytes.byteLength) throw new ToolArgsError([`workspace file changed while scanning: ${filePath}; scan again`]);
		files.push({
			path: filePath,
			target,
			hash: hashBytes(bytes),
			version: String(after.version),
			size: bytes.byteLength
		});
	}
}
function requireAgent(exec) {
	if (exec.agent === void 0) throw new ToolContextUnavailableError("E2B tools require a calling Agent");
	return exec.agent;
}
function absoluteSandboxPath(path) {
	if (!posix.isAbsolute(path) || path.includes("\0")) throw new ToolArgsError(["path must be an absolute path inside the sandbox"]);
	const normalized = posix.resolve("/", path);
	if (normalized !== path.replace(/\/+$/u, "") && normalized !== "/") throw new ToolArgsError(["path must be normalized and must not contain traversal segments"]);
	return normalized;
}
function hashBytes(bytes) {
	return createHash("sha256").update(bytes).digest("hex");
}
function prunePendingScans(scans) {
	const now = Date.now();
	for (const [id, scan] of scans) if (scan.expiresAt <= now) scans.delete(id);
	while (scans.size > 32) {
		const oldest = scans.keys().next().value;
		if (oldest === void 0) break;
		scans.delete(oldest);
	}
}
function sameManifest(previous, current) {
	if (previous.size !== current.size) return false;
	for (const [path, before] of previous) {
		const after = current.get(path);
		if (after === void 0 || before.target.targetKey !== after.target.targetKey || before.hash !== after.hash || before.version !== after.version || before.size !== after.size) return false;
	}
	return true;
}
async function remoteFingerprint(sandbox, path, signal) {
	if (!await sandbox.files.exists(path, { signal })) return void 0;
	const entry = await sandbox.files.getInfo(path, { signal });
	if (entry.type !== FileType.FILE || entry.symlinkTarget !== void 0) return {
		kind: "other",
		size: entry.size
	};
	if (entry.size > MAX_WORKSPACE_FILE_BYTES) return {
		kind: "other",
		size: entry.size
	};
	const reader = (await sandbox.files.read(path, {
		format: "stream",
		signal,
		streamIdleTimeoutMs: 15e3
	})).getReader();
	const hash = createHash("sha256");
	let size = 0;
	let complete = false;
	try {
		while (true) {
			signal.throwIfAborted();
			const part = await reader.read();
			if (part.done) {
				complete = true;
				break;
			}
			size += part.value.byteLength;
			if (size > MAX_WORKSPACE_FILE_BYTES) return {
				kind: "other",
				size: (await sandbox.files.getInfo(path, { signal })).size
			};
			hash.update(part.value);
		}
	} finally {
		if (!complete) try {
			await reader.cancel();
		} catch {}
		reader.releaseLock();
	}
	const after = await sandbox.files.getInfo(path, { signal });
	if (after.type !== FileType.FILE || after.size !== size || entry.size !== size) throw new ToolArgsError([`remote file changed while scanning: ${path}; scan again`]);
	return {
		kind: "file",
		size,
		hash: hash.digest("hex")
	};
}
/** Refuse remote symlinks along the upload root so relative workspace paths cannot escape it. */
async function ensureWorkspaceDirectory(sandbox, signal) {
	await ensureRemoteDirectory(sandbox, "/home", signal);
	await ensureRemoteDirectory(sandbox, "/home/user", signal);
	await ensureRemoteDirectory(sandbox, WORKSPACE_DIR, signal);
}
/** Create each workspace parent independently and reject symlink or non-directory components. */
async function ensureWorkspaceParents(sandbox, relativePath, signal) {
	const parts = relativePath.split("/");
	let current = WORKSPACE_DIR;
	for (const part of parts.slice(0, -1)) {
		signal.throwIfAborted();
		current += "/" + part;
		await ensureRemoteDirectory(sandbox, current, signal);
	}
}
/** Recheck every parent before consuming an overwrite confirmation. Missing or replaced parents invalidate it. */
async function verifyWorkspaceParents(sandbox, files, signal) {
	await verifyRemoteDirectory(sandbox, "/home", signal);
	await verifyRemoteDirectory(sandbox, "/home/user", signal);
	await verifyRemoteDirectory(sandbox, WORKSPACE_DIR, signal);
	for (const file of files) {
		const parts = file.path.split("/");
		let current = WORKSPACE_DIR;
		for (const part of parts.slice(0, -1)) {
			current += "/" + part;
			await verifyRemoteDirectory(sandbox, current, signal);
		}
	}
}
async function verifyRemoteDirectory(sandbox, path, signal) {
	signal.throwIfAborted();
	if (!await sandbox.files.exists(path, { signal })) throw new ToolArgsError([`sandbox workspace directory changed since the scan: ${path}; scan again`]);
	const entry = await sandbox.files.getInfo(path, { signal });
	if (entry.type !== FileType.DIR || entry.symlinkTarget !== void 0) throw new ToolArgsError([`sandbox workspace path is no longer a safe directory: ${path}; scan again`]);
}
async function ensureRemoteDirectory(sandbox, path, signal) {
	signal.throwIfAborted();
	if (!await sandbox.files.exists(path, { signal })) await sandbox.files.makeDir(path, { signal });
	const entry = await sandbox.files.getInfo(path, { signal });
	if (entry.type !== FileType.DIR || entry.symlinkTarget !== void 0) throw new ToolArgsError([`workspace upload path is not a safe directory: ${path}`]);
}
async function inspectRemotePaths(sandbox, paths, signal) {
	const entries = /* @__PURE__ */ new Map();
	for (const path of paths) {
		signal.throwIfAborted();
		const current = await remoteFingerprint(sandbox, WORKSPACE_DIR + "/" + path, signal);
		if (current !== void 0) entries.set(path, current);
	}
	return entries;
}
function sameRemoteManifest(before, after) {
	if (before.size !== after.size) return false;
	for (const [path, fingerprint] of before) {
		const current = after.get(path);
		if (current === void 0 || current.kind !== fingerprint.kind || current.size !== fingerprint.size || current.hash !== fingerprint.hash) return false;
	}
	return true;
}
function sandboxView(value) {
	return {
		sandboxId: value.sandboxId,
		templateId: value.templateId,
		state: value.state,
		endAt: value.endAt
	};
}
// src/index.ts
/** Cordis plugin name shown in loader diagnostics. */
const name = PLUGIN_ID;
/** Host services used for settings, tools, credentials, and workspace access. */
const inject = [
	"tools",
	"settings",
	"credentials",
	"workingDirectory",
	"fs"
];
/** DSH schema, with fields that can be edited in the settings page. */
const Config = z.object({
	provider: z.string().pattern(/^(aliyun|custom)$/).default("aliyun").volatile(),
	customApiUrl: z.string().default("https://api.e2b.app").volatile(),
	customDomain: z.string().default("e2b.app").volatile(),
	customTemplate: z.string().default("base").volatile(),
	customTimeoutMs: z.number().step(1).min(1e3).default(3e5).volatile(),
	customApiKeyRef: z.string().role("credential-ref").default("DSH_E2B_CUSTOM_API_KEY").volatile(),
	apiUrl: z.string().default("https://api.cn-hangzhou.sandbox.aliyuncs.com").volatile(),
	domain: z.string().default("cn-hangzhou.sandbox.aliyuncs.com").volatile(),
	template: z.string().default("code-interpreter-v1").volatile(),
	timeoutMs: z.number().step(1).min(1e3).default(3e5).volatile(),
	apiKeyRef: z.string().role("credential-ref").default("DSH_E2B_API_KEY").volatile()
});
/**
* Install the Host runtime and Agent tools.
* @param ctx - Cordis Host context.
*/
function apply(ctx, config) {
	const runtime = new SandboxRuntime(ctx, () => readConfig(config));
	ctx.effect(() => async () => {
		await runtime.dispose();
	}, `${PLUGIN_ID}: runtime`);
	registerTools(ctx, runtime);
	ctx.inject(["settings"], (child) => {
		child.effect(() => child.settings.configure({ auto: false }, ctx.fiber));
	});
}
/** Read a detached snapshot from all volatile DSH settings references. */
function readConfig(config) {
	if (config.apiKeyRef.get() === config.customApiKeyRef.get()) throw new Error(`${PLUGIN_ID}: use distinct credential references for each provider`);
	if (config.provider.get() === "custom") return {
		apiUrl: config.customApiUrl.get(),
		domain: config.customDomain.get(),
		template: config.customTemplate.get(),
		timeoutMs: config.customTimeoutMs.get(),
		apiKeyRef: config.customApiKeyRef.get()
	};
	const domain = config.domain.get().toLowerCase();
	const apiUrl = config.apiUrl.get().toLowerCase().replace(/[/]$/, "");
	if (!/^[a-z0-9-]+[.]sandbox[.]aliyuncs[.]com$/.test(domain) || apiUrl !== "https://api." + domain) throw new Error(`${PLUGIN_ID}: Aliyun API URL and sandbox domain must match the same region`);
	return {
		apiUrl,
		domain,
		template: config.template.get(),
		timeoutMs: config.timeoutMs.get(),
		apiKeyRef: config.apiKeyRef.get()
	};
}
/** Validate a current runtime config and normalize the API URL. */
function validateConfig(config) {
	let apiUrl;
	try {
		apiUrl = new URL(config.apiUrl);
	} catch {
		throw new Error(`${PLUGIN_ID}: apiUrl must be an absolute HTTP(S) URL`);
	}
	if (!["https:", "http:"].includes(apiUrl.protocol) || apiUrl.username || apiUrl.password || apiUrl.hash || apiUrl.search) throw new Error(`${PLUGIN_ID}: apiUrl must be an HTTP(S) URL without credentials, query or fragment`);
	if (config.domain.length > 253 || config.domain.split(".").some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) throw new Error(`${PLUGIN_ID}: domain must be a hostname without scheme or path`);
	if (config.template.trim().length === 0) throw new Error(`${PLUGIN_ID}: template must not be empty`);
	if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs < 1e3) throw new Error(`${PLUGIN_ID}: timeoutMs must be an integer of at least 1000`);
	credentialRef(config.apiKeyRef);
	return {
		...config,
		apiUrl: apiUrl.href.replace(/\/$/u, "")
	};
}
export { Config, SandboxRuntime, apply, inject, name, readConfig, validateConfig };

//# sourceMappingURL=index.js.map