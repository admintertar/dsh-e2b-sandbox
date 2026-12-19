window.__ModuleLoader__.load({id:"dsh-e2b-sandbox",factory: (require) => { const module = { exports: {} }; const exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
let react = require("react");
let _deepseek_ai_dsh_client_ui_primitives_client = require("@deepseek-ai/dsh-client-ui-primitives/client");
let react_jsx_runtime = require("react/jsx-runtime");
// src/client/settings-card.tsx
/** E2B configuration card built from shared DSH settings primitives. */
/** Render the E2B settings form for the active service profile. */
function E2bSettingsCard(props) {
	const state = props.useE2bSettings((snapshot) => snapshot);
	const editUrl = (0, react.useCallback)((value) => {
		props.edit("apiUrl", value);
	}, [props.edit]);
	const editDomain = (0, react.useCallback)((value) => {
		props.edit("domain", value);
	}, [props.edit]);
	const editTemplate = (0, react.useCallback)((value) => {
		props.edit("template", value);
	}, [props.edit]);
	const editTimeout = (0, react.useCallback)((value) => {
		props.edit("timeoutMs", value);
	}, [props.edit]);
	const editKey = (0, react.useCallback)((value) => {
		props.edit("apiKey", value);
	}, [props.edit]);
	const custom = state.provider === "custom";
	const disabled = !state.writable || state.saving;
	const pause = state.onTimeout.text === "pause";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsForm, {
		state,
		labels: {
			unavailable: props.t("unavailable"),
			readOnly: props.t("readOnly"),
			saveFailed: props.t("saveFailed"),
			save: props.t("save"),
			saving: props.t("saving")
		},
		onSave: props.save,
		onDiscard: props.discard,
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SegmentedControl, {
				id: "e2b-provider",
				value: state.provider,
				label: props.t("provider"),
				disabled,
				options: [{
					value: "aliyun",
					label: props.t("aliyun")
				}, {
					value: "custom",
					label: props.t("custom")
				}],
				onChange: props.select
			}),
			state.invalidOther && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "status",
				children: props.t("invalidOther")
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				role: "tabpanel",
				"aria-labelledby": "e2b-provider-" + state.provider,
				id: "e2b-provider-" + state.provider + "-panel",
				style: {
					display: "grid",
					gap: 16,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
						id: "e2b-api-url",
						label: props.t("apiUrl"),
						hint: props.t(custom ? "customUrlHint" : "apiUrlHint"),
						invalidLabel: props.t(custom ? "invalidEndpoint" : "invalidRegion"),
						overriddenLabel: props.t("overridden"),
						resetLabel: props.t("reset"),
						disabled,
						...state.apiUrl,
						onEdit: editUrl,
						onReset: () => props.reset("apiUrl")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
						id: "e2b-domain",
						label: props.t("domain"),
						hint: props.t(custom ? "customDomainHint" : "domainHint"),
						invalidLabel: props.t(custom ? "invalidEndpoint" : "invalidRegion"),
						overriddenLabel: props.t("overridden"),
						resetLabel: props.t("reset"),
						disabled,
						...state.domain,
						onEdit: editDomain,
						onReset: () => props.reset("domain")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
						id: "e2b-template",
						label: props.t("template"),
						hint: props.t(custom ? "customTemplateHint" : "templateHint"),
						invalidLabel: props.t(custom ? "customTemplateHint" : "templateHint"),
						overriddenLabel: props.t("overridden"),
						resetLabel: props.t("reset"),
						disabled,
						...state.template,
						onEdit: editTemplate,
						onReset: () => props.reset("template")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
						id: "e2b-timeout",
						label: props.t("timeoutMs"),
						hint: props.t("timeoutHint"),
						numeric: true,
						invalidLabel: props.t("invalidTimeout"),
						overriddenLabel: props.t("overridden"),
						resetLabel: props.t("reset"),
						disabled,
						...state.timeoutMs,
						onEdit: editTimeout,
						onReset: () => props.reset("timeoutMs")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "grid",
							gap: 8
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: props.t("onTimeout") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SegmentedControl, {
								id: "e2b-on-timeout",
								value: state.onTimeout.text,
								label: props.t("onTimeout"),
								disabled,
								options: [{
									value: "kill",
									label: props.t("timeoutKill")
								}, {
									value: "pause",
									label: props.t("timeoutPause")
								}],
								onChange: (value) => props.edit("onTimeout", value)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								role: "tabpanel",
								id: "e2b-on-timeout-" + state.onTimeout.text + "-panel",
								"aria-labelledby": "e2b-on-timeout-" + state.onTimeout.text,
								style: {
									display: "grid",
									gap: 8
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: props.t("lifecycleHint") }),
									pause && !custom && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: props.t("pauseGuide") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox, {
										label: props.t("autoResume"),
										checked: pause && state.autoResume.text === "true",
										disabled: disabled || !pause,
										onChange: (checked) => props.edit("autoResume", String(checked))
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: props.t("autoResumeHint") })
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsSecretField, {
						id: "e2b-api-key",
						label: props.t("apiKey"),
						hint: props.t("apiKeyHint"),
						text: state.apiKey,
						disabled: disabled || !state.credentialWritable,
						configured: state.credentialConfigured,
						stateLabel: props.t(state.credentialConfigured ? "apiKeySet" : "apiKeyUnset"),
						onEdit: editKey
					}),
					state.credentialConfigured ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "outline",
						size: "sm",
						disabled: disabled || !state.canClear,
						onClick: props.clearKey,
						children: props.t("clearKey")
					}) : null
				]
			}, state.provider)
		]
	});
}
// src/client/files-locales.ts
/** File browser and workspace-return copy. */
const filesEn = {
	"files.open": "Files",
	"files.close": "Close",
	"files.path": "Sandbox path",
	"files.go": "Open directory",
	"files.up": "Parent directory",
	"files.refresh": "Refresh",
	"files.upload": "Upload file",
	"files.mkdir": "New directory",
	"files.name": "Name",
	"files.size": "Size",
	"files.modified": "Modified",
	"files.selected": "Selected",
	"files.preview": "Preview",
	"files.download": "Download",
	"files.return": "Return to workspace",
	"files.rename": "Rename",
	"files.delete": "Delete",
	"files.confirmDelete": "Confirm deletion",
	"files.deleteWarning": "Permanently delete this complete path and its contents?",
	"files.confirmOverwrite": "Confirm replacing this sandbox file",
	"files.save": "Confirm",
	"files.cancel": "Cancel",
	"files.loading": "Reading directory…",
	"files.empty": "This directory is empty.",
	"files.missing": "Directory unavailable. Open its parent or refresh after creating it.",
	"files.failed": "The operation failed. Refresh and retry.",
	"files.disconnected": "Directory updates disconnected. Refresh to reconnect.",
	"files.stale": "Sandbox selection, file content, or workspace changed. Compare again.",
	"files.unsupported": "Preview unavailable for this file. Download to open it.",
	"files.tooLarge": "This file exceeds the operation limit.",
	"files.pending": "Working…",
	"files.ok": "Completed.",
	"files.conflict": "The target already exists. Review it before retrying.",
	"files.canceled": "Canceled. Refresh or compare again before retrying.",
	"files.uploadLimit": "Select one file up to 64 MiB.",
	"files.uploadResult": "Confirmed upload bytes",
	"files.cleanupFailed": "Temporary-file cleanup needs checking. Refresh the directory before retrying.",
	"files.compareTitle": "Return to workspace",
	"files.source": "Source sandbox",
	"files.workspace": "Current session workspace",
	"files.comparing": "Comparing files…",
	"files.new": "New",
	"files.same": "Identical · skip",
	"files.returnConflict": "Different content",
	"files.blocked": "Blocked path",
	"files.overwrite": "Use sandbox version to replace the workspace file",
	"files.diff": "View contents",
	"files.sourceVersion": "Sandbox version",
	"files.targetVersion": "Workspace version",
	"files.binaryDiff": "Content preview is unavailable. Review the file size and path before replacing it.",
	"files.confirmReturn": "Confirm returning selected files",
	"files.compareAgain": "Compare again",
	"files.returnCompleted": "Return completed",
	"files.returnFailed": "Return stopped. Review the results and compare again to retry.",
	"files.completedPaths": "Completed files",
	"files.pendingPaths": "Incomplete files",
	"files.failedPath": "Failed file",
	"files.unconfirmedPaths": "Publication needs checking",
	"files.noFiles": "No files selected.",
	"files.invalidName": "Enter one file or directory name without slashes or traversal segments.",
	"files.mime": "MIME type",
	"files.sha": "SHA-256",
	"files.link": "Symbolic link"
};
const filesZh = {
	"files.open": "文件",
	"files.close": "关闭",
	"files.path": "沙箱路径",
	"files.go": "打开目录",
	"files.up": "上级目录",
	"files.refresh": "刷新",
	"files.upload": "上传文件",
	"files.mkdir": "新建目录",
	"files.name": "名称",
	"files.size": "大小",
	"files.modified": "修改时间",
	"files.selected": "已选",
	"files.preview": "预览",
	"files.download": "下载",
	"files.return": "回传工作区",
	"files.rename": "重命名",
	"files.delete": "删除",
	"files.confirmDelete": "确认删除",
	"files.deleteWarning": "确定永久删除以下完整路径及其内容吗？",
	"files.confirmOverwrite": "确认覆盖以下沙箱文件",
	"files.save": "确认",
	"files.cancel": "取消",
	"files.loading": "目录读取中…",
	"files.empty": "目录暂无文件。",
	"files.missing": "目录不可用。可打开上级目录，或创建后刷新。",
	"files.failed": "操作失败，请刷新后重试。",
	"files.disconnected": "目录监听已断开，请刷新以重新连接。",
	"files.stale": "沙箱选择、文件内容或工作区已变化，请重新比较。",
	"files.unsupported": "此文件暂不支持预览，可下载后打开。",
	"files.tooLarge": "此文件超过本次操作的大小限制。",
	"files.pending": "正在处理…",
	"files.ok": "已完成。",
	"files.conflict": "目标已存在，请查看后重试。",
	"files.canceled": "已取消，请刷新或重新比较后重试。",
	"files.uploadLimit": "请选择不大于 64 MiB 的单个文件。",
	"files.uploadResult": "已确认上传字节",
	"files.cleanupFailed": "临时文件清理需要检查，请刷新目录后重试。",
	"files.compareTitle": "回传到工作区",
	"files.source": "源沙箱",
	"files.workspace": "当前会话工作区",
	"files.comparing": "正在比较文件…",
	"files.new": "新增",
	"files.same": "内容相同 · 跳过",
	"files.returnConflict": "内容不同",
	"files.blocked": "路径受阻",
	"files.overwrite": "使用沙箱版本覆盖本地文件",
	"files.diff": "查看内容",
	"files.sourceVersion": "沙箱版本",
	"files.targetVersion": "工作区版本",
	"files.binaryDiff": "内容暂不支持预览，请核对文件大小与路径后决定是否覆盖。",
	"files.confirmReturn": "确认回传已选文件",
	"files.compareAgain": "重新比较",
	"files.returnCompleted": "回传完成",
	"files.returnFailed": "回传已停止，请核对结果后重新比较以重试。",
	"files.completedPaths": "已完成文件",
	"files.pendingPaths": "未完成文件",
	"files.failedPath": "失败文件",
	"files.unconfirmedPaths": "需要检查写入结果",
	"files.noFiles": "尚未选择文件。",
	"files.invalidName": "请输入单个文件或目录名称，不含路径分隔符和越界片段。",
	"files.mime": "MIME 类型",
	"files.sha": "SHA-256",
	"files.link": "符号链接"
};
// src/client/locales.ts
/** English and Chinese E2B settings copy. */
const en = {
	...filesEn,
	"command.starting": "Starting…",
	"command.current": "Current command",
	"command.full": "View full output",
	"command.output": "Command output",
	"command.close": "Close",
	"command.follow": "Follow latest",
	"command.exit": "Exit code",
	"command.stop": "Stop command",
	"command.stopping": "Stopping…",
	"command.stopped": "Stopped",
	"command.stopFailed": "Stop failed",
	"command.retry": "Retry",
	"command.interrupted": "Output interrupted. Some fragments may be missing.",
	"command.reconnect": "Reconnect",
	"command.truncated": "Earlier output truncated. Showing recent output.",
	"panel.merge": "Merging chunks",
	"panel.verify": "Verifying file",
	"panel.commit": "Updating destination",
	"cli.open": "Local CLI",
	"cli.title": "Connect from your terminal",
	"cli.id": "Sandbox ID",
	"cli.shell": "Shell",
	"cli.install": "Install the CLI once",
	"cli.command": "CLI connection command",
	"cli.keyHint": "Configure E2B_API_KEY on this computer for the same Team. The key stays out of this command.",
	"cli.copyId": "Copy ID",
	"cli.copyCommand": "Copy connection command",
	"cli.copied": "Copied to clipboard.",
	"cli.manual": "Clipboard unavailable. Select and copy the text below.",
	"cli.select": "Select text",
	"cli.paused": "This sandbox is paused. Resume it before connecting.",
	"cli.expired": "This sandbox has expired and can no longer be connected.",
	"cli.expiredLabel": "Expired",
	invalidRegion: "Use an Alibaba Cloud HTTPS API URL and sandbox domain in the same region. For other services, use Custom E2B.",
	onTimeout: "On timeout",
	timeoutKill: "Destroy",
	timeoutPause: "Pause",
	autoResume: "Resume on incoming requests",
	lifecycleHint: "Applies to new sandboxes. Enable pause for your account and template first. Storage fees may apply while paused.",
	autoResumeHint: "Choose Pause to allow requests to wake the sandbox.",
	pauseGuide: "Alibaba Cloud defaults to at least 10 minutes idle before auto-pause, up to 24 hours active and 7 days in deep sleep. Check your quota.",
	"panel.renew": "Renew",
	"panel.renewing": "Renewing…",
	"panel.renewed": "Renewed",
	"panel.confirmRenew": "Confirm renewal",
	"panel.resuming": "Resuming…",
	"panel.storage": "Your provider may charge for storage while paused.",
	"panel.keepFor": "Keep for this long from now",
	"panel.custom": "Custom",
	"panel.minutes": "minutes",
	"panel.estimate": "Estimated expiry",
	"panel.invalidMinutes": "Enter a positive whole number of minutes.",
	"panel.shorten": "This will shorten the remaining time to",
	"panel.confirmShorten": "Confirm shorter time",
	"panel.keep": "Keep current time",
	"panel.review": "The deadline has changed. Review the remaining time before confirming.",
	"panel.limit": "The service rejected this duration. Check the limits for your plan.",
	"panel.denied": "The service denied this operation. Check your API key and permissions.",
	"panel.unsupported": "This feature is unavailable. Check service support and enable it for your account and template.",
	"panel.network": "Connection interrupted. Check the latest status and try again.",
	"panel.unverified": "Could not confirm the change. Check the last verified expiry before retrying.",
	"panel.renewFailed": "Renewal failed. Showing the last verified expiry. Try again.",
	"panel.pauseFailed": "Pause failed. Check pause access for this account and template, then retry.",
	"panel.resumeFailed": "Resume failed. Check pause access for this template and try again.",
	"panel.retry": "Retry",
	title: "E2B Sandbox",
	provider: "Sandbox service",
	aliyun: "Alibaba Cloud",
	custom: "Custom E2B",
	invalidOther: "Check the fields in the other service profile before saving.",
	customUrlHint: "Control API URL for your E2B service.",
	customDomainHint: "Domain used for sandbox hosts, without a scheme.",
	customTemplateHint: "Use a template available on this service.",
	apiUrl: "API URL",
	apiUrlHint: "Aliyun default: https://api.cn-hangzhou.sandbox.aliyuncs.com. The region is encoded in this URL.",
	domain: "Sandbox domain",
	domainHint: "Aliyun default: cn-hangzhou.sandbox.aliyuncs.com. Enter the domain without a scheme.",
	template: "Template ID",
	templateHint: "New sandboxes use this template. Aliyun default: code-interpreter-v1.",
	timeoutMs: "Timeout (ms)",
	timeoutHint: "Default sandbox lifetime. Use a positive integer of at least 1000.",
	apiKey: "API key",
	apiKeyHint: "Stored by DSH credentials. This value is never returned to the browser after saving.",
	apiKeySet: "Configured",
	apiKeyUnset: "Not configured",
	clearKey: "Clear API key",
	overridden: "Overridden",
	reset: "Reset to default",
	"panel.paused": "Paused",
	"panel.expired": "Expired",
	"panel.unknown": "Unable to verify",
	"panel.operations": "operations",
	"panel.status": "Status",
	"panel.remaining": "Time left",
	"panel.current": "Current operation",
	"panel.lastState": "Last verified",
	"panel.retrying": "Checking again automatically…",
	"panel.day": "d",
	"panel.hour": "h",
	"panel.minute": "m",
	"panel.second": "s",
	"panel.pauseButton": "Pause",
	"panel.destroyButton": "Destroy",
	"panel.confirmDestroy": "Confirm destroy",
	"panel.cancel": "Cancel",
	"panel.destroyWarning": "Permanently destroy this sandbox?",
	"panel.manageFailed": "The operation failed. Try again later.",
	"panel.busy": "Another operation is in progress.",
	"panel.stale": "Sandbox selection has changed.",
	"panel.pausing": "Pausing…",
	"panel.destroying": "Destroying…",
	"panel.target": "Target",
	"panel.region": "Region",
	"panel.endAt": "Expires",
	"panel.running": "Running",
	"panel.done": "Completed",
	"panel.failed": "Failed",
	"panel.canceled": "Canceled",
	"panel.duplicates": "Duplicate files found",
	"panel.create": "Create sandbox",
	"panel.connect": "Connect sandbox",
	"panel.list": "List sandboxes",
	"panel.info": "Check sandbox",
	"panel.pause": "Pause sandbox",
	"panel.resume": "Resume sandbox",
	"panel.destroy": "Destroy sandbox",
	"panel.run": "Run command",
	"panel.read": "Read file",
	"panel.write": "Write file",
	"panel.upload": "Upload workspace",
	"panel.other": "E2B operation",
	"panel.moreBackground": "More · Background tasks",
	"panel.backgroundTasks": "Background tasks",
	"panel.backgroundEmpty": "No registered background tasks.",
	"panel.backgroundDisconnected": "Task stream disconnected.",
	"panel.backgroundReconnect": "Reconnect",
	"panel.backgroundWaiting": "Waiting for input",
	"panel.backgroundUnknown": "Unable to verify process identity",
	"panel.backgroundTimedOut": "Timed out",
	"panel.backgroundExit": "Exit code",
	"panel.backgroundHistoryGap": "Earlier output has a gap after reconnect.",
	"panel.backgroundInput": "Standard input",
	"panel.backgroundSend": "Send",
	"panel.backgroundInputSent": "Input sent",
	"panel.backgroundInputFailed": "Input was rejected or the task ended.",
	"panel.backgroundNoInput": "Standard input was not opened for this task.",
	"panel.backgroundStop": "Stop task",
	"panel.backgroundStopped": "Task stopped",
	"panel.backgroundStopFailed": "Task could not be stopped safely.",
	save: "Save",
	saving: "Saving…",
	saveFailed: "The settings were not accepted. Review them and retry.",
	readOnly: "This deployment stores settings read-only.",
	unavailable: "The Host plugin is not loaded.",
	invalidEndpoint: "Enter an HTTP(S) API URL and a hostname-only sandbox domain.",
	invalidTimeout: "Enter a positive integer of at least 1000."
};
const zh = {
	...filesZh,
	"command.starting": "正在启动…",
	"command.current": "当前命令",
	"command.full": "查看完整输出",
	"command.output": "命令输出",
	"command.close": "关闭",
	"command.follow": "跟随最新",
	"command.exit": "退出码",
	"command.stop": "停止命令",
	"command.stopping": "正在停止…",
	"command.stopped": "已停止",
	"command.stopFailed": "停止失败",
	"command.retry": "重试",
	"command.interrupted": "输出连接中断，可能缺失部分片段。",
	"command.reconnect": "重新连接",
	"command.truncated": "已保留最近输出，较早内容已截断。",
	"panel.merge": "合并分块",
	"panel.verify": "校验文件",
	"panel.commit": "更新目标",
	"cli.open": "本机 CLI",
	"cli.title": "从本机终端连接",
	"cli.id": "沙箱 ID",
	"cli.shell": "目标 Shell",
	"cli.install": "首次使用时安装 CLI",
	"cli.command": "CLI 连接命令",
	"cli.keyHint": "请在本机配置同一 Team 的 E2B_API_KEY。密钥不会写入命令。",
	"cli.copyId": "复制 ID",
	"cli.copyCommand": "复制连接命令",
	"cli.copied": "已复制到剪贴板。",
	"cli.manual": "剪贴板不可用，请手动选择并复制下方文本。",
	"cli.select": "选择文本",
	"cli.paused": "沙箱已暂停，请先恢复后再连接。",
	"cli.expired": "沙箱已过期，无法连接。",
	"cli.expiredLabel": "已过期",
	invalidRegion: "请填写同一地域的阿里云 HTTPS API 地址和沙箱域名。其他服务请选择「自定义 E2B」。",
	onTimeout: "到期处理",
	timeoutKill: "销毁",
	timeoutPause: "暂停",
	autoResume: "收到请求时自动恢复",
	lifecycleHint: "仅对新建沙箱生效。请先在服务商控制台为账号和模板开通暂停，暂停期间可能收取存储费用。",
	autoResumeHint: "选择到期暂停后，可启用请求唤醒。",
	pauseGuide: "阿里云默认配额下，自动深休眠至少需空闲 10 分钟，单次活跃最长 24 小时，深休眠最长 7 天。以账号配额为准。",
	"panel.renew": "续期",
	"panel.renewing": "正在续期…",
	"panel.renewed": "已续期",
	"panel.confirmRenew": "确认续期",
	"panel.resuming": "恢复中…",
	"panel.storage": "暂停期间可能按服务商规则收取存储费用。",
	"panel.keepFor": "从现在起保留",
	"panel.custom": "自定义",
	"panel.minutes": "分钟",
	"panel.estimate": "预计到期",
	"panel.invalidMinutes": "请输入有效的正整数分钟数。",
	"panel.shorten": "剩余时间将缩短为从现在起",
	"panel.confirmShorten": "确认缩短",
	"panel.keep": "保留当前时长",
	"panel.review": "到期时间已变化，请核对剩余时间后再确认。",
	"panel.limit": "服务商拒绝了该时长，请检查套餐的时长限制。",
	"panel.denied": "服务商拒绝了该操作，请检查 API Key 及账号权限。",
	"panel.unsupported": "该功能当前不可用，请在服务商控制台检查功能支持情况，并为账号和模板开通。",
	"panel.network": "网络连接中断，请核对最新状态后重试。",
	"panel.unverified": "暂时无法确认变更，请核对最近确认的到期时间后重试。",
	"panel.renewFailed": "续期失败，当前显示最近确认的到期时间，请重试。",
	"panel.pauseFailed": "暂停失败，请检查账号和模板是否已开通暂停后重试。",
	"panel.resumeFailed": "恢复失败，请检查模板的暂停权限后重试。",
	"panel.retry": "重试",
	title: "E2B 沙箱",
	provider: "沙箱服务",
	aliyun: "阿里云极速版",
	custom: "自定义 E2B",
	invalidOther: "请检查另一组服务配置中的无效字段后再保存。",
	customUrlHint: "填写兼容 E2B 的服务 API 地址。",
	customDomainHint: "填写沙箱主机域名，省略协议头。",
	customTemplateHint: "填写该服务提供的沙箱模板 ID。",
	apiUrl: "API URL",
	apiUrlHint: "阿里云默认值为 https://api.cn-hangzhou.sandbox.aliyuncs.com，地域编码在 URL 中。",
	domain: "Sandbox 域名",
	domainHint: "阿里云默认值为 cn-hangzhou.sandbox.aliyuncs.com，请勿填写协议头。",
	template: "模板 ID",
	templateHint: "创建新沙箱时使用此模板，阿里云默认值为 code-interpreter-v1。",
	timeoutMs: "超时时间（毫秒）",
	timeoutHint: "新建沙箱的默认生命周期，须为不小于 1000 的正整数。",
	apiKey: "API Key",
	apiKeyHint: "通过 DSH 凭据服务保存。保存后不会向浏览器返回密钥值。",
	apiKeySet: "已配置",
	apiKeyUnset: "未配置",
	clearKey: "清除 API Key",
	overridden: "已覆盖",
	reset: "恢复默认",
	"panel.paused": "已暂停",
	"panel.expired": "已过期",
	"panel.unknown": "无法确认状态",
	"panel.operations": "项操作",
	"panel.status": "状态",
	"panel.remaining": "剩余时间",
	"panel.current": "当前操作",
	"panel.lastState": "上次确认",
	"panel.retrying": "正在自动重试…",
	"panel.day": "天",
	"panel.hour": "小时",
	"panel.minute": "分",
	"panel.second": "秒",
	"panel.pauseButton": "暂停",
	"panel.destroyButton": "销毁",
	"panel.confirmDestroy": "确认销毁",
	"panel.cancel": "取消",
	"panel.destroyWarning": "确定永久销毁以下沙箱吗？",
	"panel.manageFailed": "操作失败，请稍后重试。",
	"panel.busy": "已有操作正在进行。",
	"panel.stale": "当前沙箱已变更。",
	"panel.pausing": "正在暂停…",
	"panel.destroying": "正在销毁…",
	"panel.target": "操作目标",
	"panel.region": "地域",
	"panel.endAt": "到期时间",
	"panel.running": "运行中",
	"panel.done": "已完成",
	"panel.failed": "失败",
	"panel.canceled": "已取消",
	"panel.duplicates": "发现重复文件",
	"panel.create": "创建沙箱",
	"panel.connect": "连接沙箱",
	"panel.list": "列出沙箱",
	"panel.info": "查询沙箱",
	"panel.pause": "暂停沙箱",
	"panel.resume": "恢复沙箱",
	"panel.destroy": "销毁沙箱",
	"panel.run": "执行命令",
	"panel.read": "读取文件",
	"panel.write": "写入文件",
	"panel.upload": "上传工作区",
	"panel.other": "E2B 操作",
	"panel.moreBackground": "更多 · 后台任务",
	"panel.backgroundTasks": "后台任务",
	"panel.backgroundEmpty": "暂无受管后台任务。",
	"panel.backgroundDisconnected": "任务流已断开。",
	"panel.backgroundReconnect": "重新连接",
	"panel.backgroundWaiting": "等待输入",
	"panel.backgroundUnknown": "无法确认进程身份",
	"panel.backgroundTimedOut": "任务超时",
	"panel.backgroundExit": "退出码",
	"panel.backgroundHistoryGap": "重连后较早输出存在缺口。",
	"panel.backgroundInput": "标准输入",
	"panel.backgroundSend": "发送",
	"panel.backgroundInputSent": "输入已发送",
	"panel.backgroundInputFailed": "输入被拒绝或任务已结束。",
	"panel.backgroundNoInput": "此任务启动时未开启标准输入。",
	"panel.backgroundStop": "停止任务",
	"panel.backgroundStopped": "任务已停止",
	"panel.backgroundStopFailed": "无法安全停止任务。",
	save: "保存",
	saving: "保存中…",
	saveFailed: "设置未被接受，请检查后重试。",
	readOnly: "此部署的设置为只读。",
	unavailable: "Host 插件尚未加载。",
	invalidEndpoint: "请输入 HTTP(S) API URL 和只包含主机名的 Sandbox 域名。",
	invalidTimeout: "请输入不小于 1000 的正整数。"
};
// src/plugin-id.ts
/** Cordis entry ID and DSH settings namespace, matching cordis.patch.yml. */
const PLUGIN_ID = "dsh-e2b-sandbox";
// src/credential-refs.ts
const refFields = {
	aliyun: "apiKeyRef",
	custom: "customApiKeyRef"
};
const defaults = {
	aliyun: "ali_e2b_api_key",
	custom: "custom_e2b_api_key"
};
const legacy = {
	aliyun: "DSH_E2B_API_KEY",
	custom: "DSH_E2B_CUSTOM_API_KEY"
};
/** Only look up a legacy default for a profile without an explicit reference.
* A previous manual override may already claim the other profile's default. */
function credentialRefs(provider, settings) {
	const explicit = settings[refFields[provider]];
	if (explicit !== void 0) return { apiKeyRef: explicit };
	const other = settings[refFields[provider === "aliyun" ? "custom" : "aliyun"]];
	if (other === defaults[provider]) return { apiKeyRef: legacy[provider] };
	if (other === legacy[provider]) return { apiKeyRef: defaults[provider] };
	return {
		apiKeyRef: defaults[provider],
		legacyApiKeyRef: legacy[provider]
	};
}
// src/client/settings-controller.ts
const providers = ["aliyun", "custom"];
const fields = {
	aliyun: {
		apiUrl: "apiUrl",
		domain: "domain",
		template: "template",
		timeoutMs: "timeoutMs",
		onTimeout: "onTimeout",
		autoResume: "autoResume",
		apiKey: "apiKey"
	},
	custom: {
		apiUrl: "customApiUrl",
		domain: "customDomain",
		template: "customTemplate",
		timeoutMs: "customTimeoutMs",
		onTimeout: "customOnTimeout",
		autoResume: "customAutoResume",
		apiKey: "customApiKey"
	}
};
const validRef = (text) => /^[A-Za-z_][A-Za-z0-9_]*$/u.test(text);
function validUrl(text) {
	try {
		const url = new URL(text);
		return /^https?:$/u.test(url.protocol) && !url.username && !url.password && !url.hash && !url.search;
	} catch {
		return false;
	}
}
function textField(field, valid) {
	return {
		...(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)(field),
		parse: (text) => {
			const value = text.trim();
			return value && valid(value) ? {
				kind: "set",
				value
			} : void 0;
		}
	};
}
/** Separate field names let DSH keep edits to both profiles until Save or Discard. */
function profileSpecs(provider) {
	const names = fields[provider];
	return [
		textField(names.apiUrl, validUrl),
		textField(names.domain, (domain) => domain.length <= 253 && domain.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label))),
		textField(names.template, () => true),
		{
			...(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsNumberField)(names.timeoutMs),
			parse: (text) => {
				const value = Number(text);
				return Number.isSafeInteger(value) && value >= 1e3 ? {
					kind: "set",
					value
				} : void 0;
			}
		},
		{
			field: names.onTimeout,
			format: (value) => value === "pause" ? "pause" : "kill",
			parse: (text) => text === "kill" || text === "pause" ? {
				kind: "set",
				value: text
			} : void 0
		},
		{
			field: names.autoResume,
			format: (value) => String(value === true),
			parse: (text) => text === "true" || text === "false" ? {
				kind: "set",
				value: text === "true"
			} : void 0
		}
	];
}
/** Keep drafts in DSH's staged form. Only its credential callbacks receive literal keys. */
var E2bSettingsController = class {
	ctx;
	scope;
	form;
	store;
	unsubscribe;
	secretRefs = /* @__PURE__ */ new Map();
	pinRevision;
	credentials = {};
	generation = 0;
	clearing = false;
	failed = false;
	disposed = false;
	constructor(ctx, scope) {
		this.ctx = ctx;
		this.scope = scope;
		const formScope = {
			getSnapshot: () => scope.getSnapshot(),
			subscribe: (listener) => scope.subscribe(listener),
			mutate: (ops, revision) => {
				const pin = this.pinRevision;
				return scope.mutate(ops, pin && revision === pin.before ? pin.after : revision);
			}
		};
		this.form = new _deepseek_ai_dsh_client_ui_primitives_client.SettingsFormModel(formScope, [(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)("provider"), ...providers.flatMap(profileSpecs)], providers.map((provider) => ({
			field: fields[provider].apiKey,
			write: async (secret) => {
				const ref = this.secretRefs.get(provider);
				if (!ref || !await this.pinReference(provider, ref)) return false;
				const response = await ctx.remote.credentials.set(ref, secret);
				if (response.ok) await this.refresh();
				return response.ok;
			}
		})));
		this.store = this.form.bind(() => this.project());
		this.unsubscribe = scope.subscribe(() => {
			this.refresh();
		});
		ctx.effect(() => ctx.remote.$on("credentials/reference-updated", (ref) => {
			if (this.candidates().includes(ref)) this.refresh();
		}), `${PLUGIN_ID}: credential updates`);
		this.refresh();
	}
	inject() {
		const actions = this.form.actions();
		return {
			hooks: { e2bSettings: this.store },
			select: (provider) => actions.edit("provider", provider),
			edit: (field, text) => {
				const provider = this.provider();
				this.failed = false;
				if (field === "apiKey") this.secretRefs.set(provider, this.ref(provider));
				if (field === "autoResume" && this.form.field(fields[provider].onTimeout).text !== "pause") return;
				if (field === "onTimeout" && text === "kill") actions.edit(fields[provider].autoResume, "false");
				actions.edit(fields[provider][field], text);
			},
			reset: (field) => actions.resetField(fields[this.provider()][field]),
			save: () => {
				if (this.project().invalid || this.clearing) return;
				this.failed = false;
				this.form.save().then(() => {
					if (!this.form.shell().failed) this.pinRevision = void 0;
				});
			},
			discard: () => {
				actions.discard();
				this.pinRevision = void 0;
				this.secretRefs.clear();
				this.failed = false;
				this.refresh();
			},
			clearKey: () => {
				this.clearKey();
			}
		};
	}
	dispose() {
		this.disposed = true;
		this.unsubscribe();
		this.form.dispose();
	}
	provider() {
		return this.form.field("provider").text === "custom" ? "custom" : "aliyun";
	}
	candidates() {
		const settings = this.scope.getSnapshot().value ?? {};
		return providers.flatMap((provider) => Object.values(credentialRefs(provider, settings))).filter(validRef);
	}
	ref(provider) {
		const { apiKeyRef, legacyApiKeyRef } = credentialRefs(provider, this.scope.getSnapshot().value ?? {});
		if (legacyApiKeyRef && !this.credentials[apiKeyRef]?.configured && this.credentials[legacyApiKeyRef]?.configured) return legacyApiKeyRef;
		return apiKeyRef;
	}
	/** Persist the chosen name before writing or clearing. An old credential must never
	* reappear after clearing the new one, even after a Host restart. */
	async pinReference(provider, ref) {
		const { value, writable, revision } = this.scope.getSnapshot();
		if (!value || !writable || this.disposed || ref !== this.ref(provider)) return false;
		if (ref === this.ref(provider === "aliyun" ? "custom" : "aliyun")) return false;
		const field = refFields[provider];
		if (value[field] !== void 0) return value[field] === ref;
		const saved = await this.scope.mutate([{
			op: "set",
			path: [field],
			value: ref
		}], revision);
		const next = this.scope.getSnapshot();
		if (!saved || this.disposed || next.value?.[field] !== ref) return false;
		if (this.clearing && revision !== void 0 && next.revision === revision + 1) {
			const before = this.pinRevision?.after === revision ? this.pinRevision.before : revision;
			this.pinRevision = {
				before,
				after: next.revision
			};
		}
		return true;
	}
	/** Ignore out-of-order replies and only expose metadata matching the displayed reference. */
	async refresh() {
		if (this.disposed) return;
		const generation = ++this.generation;
		const refs = this.candidates();
		let credentials = {};
		try {
			if (refs.length) {
				const response = await this.ctx.remote.credentials.describe([...new Set(refs)]);
				if (response.ok) credentials = response.value;
			}
		} catch {}
		if (this.disposed || generation !== this.generation) return;
		this.credentials = credentials;
		this.store.set(this.project());
	}
	async clearKey() {
		const state = this.project();
		if (!state.canClear || state.saving) return;
		this.clearing = true;
		this.failed = false;
		this.store.set(this.project());
		try {
			const ref = this.ref(state.provider);
			if (!await this.pinReference(state.provider, ref)) {
				this.failed = true;
				return;
			}
			if (!(await this.ctx.remote.credentials.unset(ref)).ok) {
				this.failed = true;
				return;
			}
			this.form.actions().edit(fields[state.provider].apiKey, "");
			this.secretRefs.delete(state.provider);
			await this.refresh();
		} catch {
			this.failed = true;
		} finally {
			this.clearing = false;
			this.store.set(this.project());
		}
	}
	project() {
		const shell = this.form.shell();
		const provider = this.provider();
		const names = fields[provider];
		const ref = this.ref(provider);
		const credential = this.credentials[ref];
		const duplicateRef = ref === this.ref(provider === "custom" ? "aliyun" : "custom");
		const other = fields[provider === "custom" ? "aliyun" : "custom"];
		const aliyunDomain = this.form.field("domain").text.trim().toLowerCase();
		const aliyunUrl = this.form.field("apiUrl").text.trim().toLowerCase().replace(/\/$/u, "");
		const mismatch = !/^[a-z0-9-]+\.sandbox\.aliyuncs\.com$/u.test(aliyunDomain) || aliyunUrl !== "https://api." + aliyunDomain;
		const invalidOther = provider === "custom" && mismatch || Object.values(other).some((name) => this.form.field(name).invalid);
		const apiUrl = this.form.field(names.apiUrl);
		const domain = this.form.field(names.domain);
		const invalidSecret = providers.some((profile) => {
			const key = this.form.field(fields[profile].apiKey).text;
			return key !== "" && (!key.trim() || this.secretRefs.get(profile) !== this.ref(profile) || !this.credentials[this.ref(profile)]?.writable);
		});
		return {
			...shell,
			provider,
			invalidOther,
			invalid: shell.invalid || duplicateRef || invalidSecret || mismatch,
			failed: shell.failed || this.failed,
			saving: shell.saving || this.clearing,
			apiUrl: {
				...apiUrl,
				invalid: apiUrl.invalid || provider === "aliyun" && mismatch
			},
			domain: {
				...domain,
				invalid: domain.invalid || provider === "aliyun" && mismatch
			},
			template: this.form.field(names.template),
			timeoutMs: this.form.field(names.timeoutMs),
			onTimeout: this.form.field(names.onTimeout),
			autoResume: this.form.field(names.autoResume),
			apiKey: this.form.field(names.apiKey).text,
			credentialConfigured: credential?.configured ?? false,
			credentialWritable: !duplicateRef && (credential?.writable ?? false),
			canClear: shell.writable && !duplicateRef && !!credential?.writable && !!credential.configured
		};
	}
};
// src/panel-wire.ts
const panelService = "e2bSandboxPanel";
function identifier(value) {
	if (typeof value !== "string" || !value.trim()) throw new TypeError("Missing E2B panel identifier");
	return value;
}
function validMinutes(minutes) {
	return Number.isSafeInteger(minutes) && minutes > 0 && Number.isFinite(new Date(Date.now() + minutes * 6e4).getTime());
}
function action(value) {
	if (value === "pause" || value === "resume" || value === "destroy") return value;
	const renewal = value;
	if (renewal?.kind === "renew" && validMinutes(renewal.minutes) && (renewal.shortenFrom === void 0 || typeof renewal.shortenFrom === "string")) return renewal;
	throw new TypeError("Invalid E2B panel action");
}
function panelResult(value) {
	if (value === "ok" || value === "stale" || value === "failed" || value === "busy" || value === "shorten" || value === "limit" || value === "denied" || value === "unsupported" || value === "network" || value === "unverified") return value;
	throw new TypeError("Invalid E2B panel result");
}
function taskResult(value) {
	if (!Array.isArray(value)) throw new TypeError("Invalid background task snapshot");
	return value.map((task) => {
		if (!task || typeof task.id !== "string" || typeof task.callId !== "string" || !Number.isFinite(task.startedAt) || typeof task.status !== "string" || typeof task.stdinOpen !== "boolean" || typeof task.identityVerified !== "boolean" || typeof task.historyGap !== "boolean" || !Array.isArray(task.chunks)) throw new TypeError("Invalid background task record");
		return task;
	});
}
function inputValue(value) {
	if (typeof value !== "string" || !value.length || value.length > 16384) throw new TypeError("Invalid background command input");
	return value;
}
function parameter$1(name, typeSymbol, parse = identifier) {
	return {
		name,
		wire: name,
		source: "json",
		codec: {
			mode: "strict",
			typeSymbol,
			create: () => ({ parse })
		}
	};
}
/** Reject incomplete frames before they reach the panel observer. */
function parseSnapshot(value) {
	const frame = value;
	if (!frame || !Number.isSafeInteger(frame.version) || !Array.isArray(frame.activities) || frame.sandbox !== null && typeof frame.sandbox?.sandboxId !== "string") throw new TypeError("Invalid E2B panel snapshot");
	identifier(frame.sessionId);
	return frame;
}
const panelDescriptor = {
	id: PLUGIN_ID + "#e2bSandboxPanel/watch",
	service: panelService,
	namespace: panelService,
	method: "watch",
	mode: "stream",
	invocation: { kind: "direct" },
	parameters: [parameter$1("sessionId", "SessionId")],
	cancellation: { parameter: "signal" },
	result: {
		mode: "strict",
		typeSymbol: "PanelSnapshot",
		create: () => ({ parse: parseSnapshot })
	}
};
const manageDescriptor = {
	id: PLUGIN_ID + "#e2bSandboxPanel/manage",
	service: panelService,
	namespace: panelService,
	method: "manage",
	invocation: { kind: "direct" },
	parameters: [
		parameter$1("sessionId", "SessionId"),
		parameter$1("sandboxId", "string"),
		parameter$1("selectionId", "string"),
		parameter$1("action", "PanelAction", action)
	],
	cancellation: { parameter: "signal" },
	result: {
		mode: "strict",
		typeSymbol: "PanelResult",
		create: () => ({ parse: panelResult }),
		decode: panelResult
	}
};
function parseOutput(value) {
	const frame = value;
	identifier(frame?.sessionId);
	identifier(frame.sandboxId);
	identifier(frame.selectionId);
	if (!Array.isArray(frame.commands)) throw new TypeError("Invalid command output");
	for (const command of frame.commands) {
		identifier(command.id);
		identifier(command.callId);
		if (!Array.isArray(command.chunks) || command.chunks.some((chunk) => !Number.isSafeInteger(chunk.sequence) || typeof chunk.text !== "string" || chunk.stream !== "stdout" && chunk.stream !== "stderr")) throw new TypeError("Invalid command chunk");
	}
	return frame;
}
const target$1 = [
	parameter$1("sessionId", "SessionId"),
	parameter$1("sandboxId", "string"),
	parameter$1("selectionId", "string")
];
const outputDescriptor = {
	...panelDescriptor,
	id: PLUGIN_ID + "#e2bSandboxPanel/output",
	method: "output",
	parameters: target$1,
	result: {
		mode: "strict",
		typeSymbol: "CommandSnapshot",
		create: () => ({ parse: parseOutput })
	}
};
const stopDescriptor = {
	...manageDescriptor,
	id: PLUGIN_ID + "#e2bSandboxPanel/stop",
	method: "stop",
	parameters: [...target$1, parameter$1("id", "string")]
};
const taskTarget = [...target$1];
const panelDescriptors = [
	panelDescriptor,
	manageDescriptor,
	outputDescriptor,
	stopDescriptor,
	{
		...panelDescriptor,
		id: PLUGIN_ID + "#e2bSandboxPanel/tasks",
		method: "tasks",
		mode: "stream",
		parameters: taskTarget,
		result: {
			mode: "strict",
			typeSymbol: "BackgroundTaskView[]",
			create: () => ({ parse: taskResult })
		}
	},
	{
		...manageDescriptor,
		id: PLUGIN_ID + "#e2bSandboxPanel/input",
		method: "input",
		parameters: [
			...target$1,
			parameter$1("id", "string"),
			parameter$1("value", "string", inputValue)
		]
	},
	{
		...manageDescriptor,
		id: PLUGIN_ID + "#e2bSandboxPanel/stopTask",
		method: "stopTask",
		parameters: [...target$1, parameter$1("id", "string")]
	}
];
// src/files-wire.ts
const filesService = "e2bSandboxFiles";
function text(value) {
	if (typeof value !== "string" || value.length === 0 || value.includes("\0")) throw new TypeError("Invalid file parameter");
	return value;
}
function target(value) {
	const item = value;
	return {
		sessionId: text(item?.sessionId),
		sandboxId: text(item?.sandboxId),
		selectionId: text(item?.selectionId)
	};
}
function paths(value) {
	if (!Array.isArray(value) || value.length > 1e3) throw new TypeError("Invalid file paths");
	return value.map(text);
}
function mutation(value) {
	const item = value;
	const path = text(item?.path);
	if (item.kind === "mkdir") return {
		kind: item.kind,
		path
	};
	if (item.kind === "rename") return {
		kind: item.kind,
		path,
		name: text(item.name)
	};
	if (item.kind === "delete") return {
		kind: item.kind,
		path,
		confirmedPath: text(item.confirmedPath)
	};
	throw new TypeError("Invalid file mutation");
}
function upload(value) {
	const item = value;
	const path = text(item?.path);
	if (typeof item.data !== "string" || item.data.length > 94371840) throw new TypeError("Invalid file bytes");
	return {
		path,
		data: item.data,
		...item.scanId === void 0 ? {} : { scanId: text(item.scanId) }
	};
}
function boolean(value) {
	if (typeof value !== "boolean") throw new TypeError("Invalid file flag");
	return value;
}
function record(value) {
	if (!value || typeof value !== "object") throw new TypeError("Invalid file response");
	return value;
}
function parameter(name, parse) {
	return {
		name,
		wire: name,
		source: "json",
		codec: {
			mode: "strict",
			typeSymbol: name,
			create: () => ({ parse })
		}
	};
}
function descriptor(method, parameters, stream = false) {
	return {
		id: PLUGIN_ID + "#e2bSandboxFiles/" + method,
		service: filesService,
		namespace: filesService,
		method,
		...stream ? { mode: "stream" } : {},
		invocation: { kind: "direct" },
		parameters: [parameter("target", target), ...parameters],
		cancellation: { parameter: "signal" },
		result: {
			mode: "strict",
			typeSymbol: method + "Result",
			create: () => ({ parse: record }),
			decode: record
		}
	};
}
const filesDescriptors = [
	descriptor("watch", [parameter("path", text)], true),
	descriptor("read", [parameter("path", text), parameter("preview", boolean)]),
	descriptor("mutate", [parameter("request", mutation)]),
	descriptor("upload", [parameter("request", upload)]),
	descriptor("compare", [parameter("path", text), parameter("paths", paths)]),
	descriptor("apply", [
		parameter("scanId", text),
		parameter("paths", paths),
		parameter("overwritePaths", paths)
	]),
	{
		...descriptor("cancel", [parameter("scanId", text)]),
		result: {
			mode: "strict",
			typeSymbol: "boolean",
			create: () => ({ parse: boolean }),
			decode: boolean
		}
	}
];
// src/client/lifecycle-controls.tsx
const actions = {
	display: "flex",
	gap: 6,
	flexWrap: "wrap"
};
const feedback = {
	stale: "panel.stale",
	busy: "panel.busy",
	shorten: "panel.review",
	limit: "panel.limit",
	denied: "panel.denied",
	unsupported: "panel.unsupported",
	network: "panel.network",
	unverified: "panel.unverified"
};
function LifecycleControls({ run, sandbox, now, t }) {
	const lock = (0, react.useRef)(false);
	const [mode, setMode] = (0, react.useState)();
	const [pending, setPending] = (0, react.useState)();
	const [message, setMessage] = (0, react.useState)();
	const paused = sandbox.state === "paused" || sandbox.state === "unknown" && sandbox.lastState === "paused";
	(0, react.useEffect)(() => {
		setMode(void 0);
		setMessage(void 0);
	}, [paused]);
	async function submit(action) {
		if (lock.current) return;
		lock.current = true;
		setPending(action);
		setMessage(void 0);
		let result = "network";
		try {
			const response = await run(action, AbortSignal.timeout(35e3));
			result = response.ok ? response.value : "failed";
		} catch {} finally {
			lock.current = false;
			setPending(void 0);
		}
		if (result === "ok" || mode === "destroy") setMode(void 0);
		if (result === "ok") {
			if (typeof action === "object") setMessage("panel.renewed");
		} else if (result === "failed") {
			if (typeof action === "object") setMessage("panel.renewFailed");
			else if (action === "resume") setMessage("panel.resumeFailed");
			else if (action === "pause") setMessage("panel.pauseFailed");
			else setMessage("panel.manageFailed");
		} else setMessage(feedback[result]);
	}
	function show(next) {
		setMode(next);
		setMessage(void 0);
	}
	const confirm = mode === "destroy";
	const disabled = !!pending;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		paused && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("panel.storage") }),
		sandbox.state === "running" && mode === "renew" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RenewalForm, {
			t,
			now,
			sandbox,
			disabled,
			cancel: () => show(),
			submit
		}),
		sandbox.state !== "unknown" && mode !== "renew" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [confirm && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			role: "alert",
			children: [
				t("panel.destroyWarning"),
				" ",
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: sandbox.sandboxId })
			]
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: actions,
			children: [
				!confirm && !paused && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled,
					onClick: () => show("renew"),
					children: t("panel.renew")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled,
					onClick: () => void submit("pause"),
					children: t(pending === "pause" ? "panel.pausing" : "panel.pauseButton")
				})] }),
				!confirm && paused && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled,
					onClick: () => void submit("resume"),
					children: [t(pending === "resume" ? "panel.resuming" : "panel.resume"), message && !pending && " · " + t("panel.retry")]
				}),
				confirm && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					disabled,
					onClick: () => show(),
					children: t("panel.cancel")
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled,
					style: { color: "var(--dsw-alias-state-error-primary)" },
					onClick: () => confirm ? void submit("destroy") : show("destroy"),
					children: t(pending === "destroy" ? "panel.destroying" : confirm ? "panel.confirmDestroy" : "panel.destroyButton")
				})
			]
		})] }),
		message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			role: "status",
			children: t(message)
		})
	] });
}
function RenewalForm({ t, sandbox, now, disabled, cancel, submit }) {
	const group = (0, react.useId)();
	const [preset, setPreset] = (0, react.useState)(30);
	const [custom, setCustom] = (0, react.useState)("45");
	const minutes = preset === "custom" ? Number(custom) : preset;
	const valid = validMinutes(minutes);
	const estimate = now + minutes * 6e4;
	const shorter = valid && estimate < Date.parse(sandbox.endAt);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("fieldset", {
		disabled,
		style: {
			display: "grid",
			gap: 8,
			minWidth: 0,
			margin: 0,
			padding: 0,
			border: 0
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("legend", { children: t("panel.keepFor") }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: actions,
				children: [
					10,
					30,
					60
				].map((value) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
					name: group,
					type: "radio",
					checked: preset === value,
					onChange: () => setPreset(value)
				}), value === 60 ? "1 " + t("panel.hour") : value + " " + t("panel.minutes")] }, value))
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					...actions,
					alignItems: "center"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						name: group,
						type: "radio",
						checked: preset === "custom",
						onChange: () => setPreset("custom")
					}), t("panel.custom")] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Input, {
						"aria-label": t("panel.minutes"),
						type: "number",
						min: 1,
						step: 1,
						value: custom,
						style: { width: 76 },
						onFocus: () => setPreset("custom"),
						onChange: (event) => setCustom(event.target.value)
					}),
					t("panel.minutes")
				]
			}),
			valid ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
				t("panel.estimate"),
				" · ",
				new Date(estimate).toLocaleString()
			] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				role: "alert",
				children: t("panel.invalidMinutes")
			}),
			shorter && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				role: "alert",
				children: [
					t("panel.shorten"),
					" ",
					minutes,
					" ",
					t("panel.minutes")
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: actions,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					onClick: cancel,
					children: t(shorter ? "panel.keep" : "panel.cancel")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "primary",
					size: "sm",
					disabled: !valid || disabled,
					onClick: () => submit({
						kind: "renew",
						minutes,
						shortenFrom: shorter ? sandbox.endAt : void 0
					}),
					children: t(disabled ? "panel.renewing" : shorter ? "panel.confirmShorten" : "panel.confirmRenew")
				})]
			})
		]
	});
}
// src/client/command-output.tsx
const labels = {
	starting: "command.starting",
	running: "panel.running",
	stopping: "command.stopping",
	stopped: "command.stopped",
	done: "panel.done",
	failed: "panel.failed",
	canceled: "panel.canceled",
	disconnected: "command.interrupted"
};
function CommandOutput({ sessionId, sandboxId, selectionId, remote, t }) {
	const [commands, setCommands] = (0, react.useState)([]);
	const [disconnected, setDisconnected] = (0, react.useState)(false);
	const [attempt, retry] = (0, react.useState)(0);
	(0, react.useEffect)(() => {
		const owner = new AbortController();
		const { signal } = owner;
		async function watch() {
			setDisconnected(false);
			try {
				for await (const frame of remote.output(sessionId, sandboxId, selectionId, signal)) {
					if (signal.aborted) return;
					if (frame.sessionId !== sessionId || frame.sandboxId !== sandboxId || frame.selectionId !== selectionId) break;
					setCommands(frame.commands);
				}
			} catch {}
			if (!signal.aborted) {
				setCommands([]);
				setDisconnected(true);
			}
		}
		watch();
		return () => owner.abort();
	}, [
		sessionId,
		sandboxId,
		selectionId,
		remote,
		attempt
	]);
	if (disconnected) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		role: "status",
		children: [
			t("command.interrupted"),
			" ",
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
				size: "sm",
				onClick: () => retry((value) => value + 1),
				children: t("command.reconnect")
			})
		]
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: commands.map((command) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CommandRow, {
		command,
		sandboxId,
		t,
		stop: () => remote.stop(sessionId, sandboxId, selectionId, command.id, AbortSignal.timeout(2e4))
	}, command.id)) });
}
function CommandRow({ command, sandboxId, t, stop }) {
	const [open, setOpen] = (0, react.useState)(false);
	const [follow, setFollow] = (0, react.useState)(true);
	const [pending, setPending] = (0, react.useState)(false);
	const [failed, setFailed] = (0, react.useState)(false);
	const log = (0, react.useRef)(null);
	const preview = (0, react.useRef)(null);
	const { chunks, status, exitCode, endedAt, startedAt } = command;
	(0, react.useEffect)(() => {
		if (follow && log.current) log.current.scrollTop = log.current.scrollHeight;
		if (preview.current) preview.current.scrollTop = preview.current.scrollHeight;
	}, [
		chunks,
		follow,
		open
	]);
	async function submit() {
		setPending(true);
		setFailed(false);
		try {
			const result = await stop();
			setFailed(!result.ok || result.value !== "ok" && result.value !== "busy");
		} catch {
			setFailed(true);
		} finally {
			setPending(false);
		}
	}
	const stopping = pending || status === "stopping";
	const control = (status === "running" || status === "stopping") && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [failed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
		role: "alert",
		children: t("command.stopFailed")
	}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
		size: "sm",
		variant: "outline",
		disabled: stopping,
		onClick: () => void submit(),
		children: t(stopping ? "command.stopping" : failed ? "command.retry" : "command.stop")
	})] });
	const summary = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
		command.commandPreview && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: [
			"$ ",
			command.commandPreview,
			" · "
		] }),
		t(labels[status]),
		" · ",
		duration((endedAt ?? Date.now()) - startedAt, t),
		exitCode !== void 0 && " · " + t("command.exit") + " " + exitCode
	] });
	const styles = {
		margin: "4px 0",
		padding: 8,
		borderRadius: 6,
		background: "var(--dsw-alias-fill-secondary, rgba(127,127,127,.09))",
		overflow: "auto",
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		fontSize: 12,
		lineHeight: 1.5
	};
	const error = "var(--dsw-alias-state-error-primary)";
	const truncated = command.truncated || (chunks[0]?.sequence ?? 1) > 1;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: { minWidth: 0 },
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t(endedAt === void 0 ? "command.current" : "command.output") }),
			" · ",
			command.callId,
			summary,
			chunks.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				ref: preview,
				style: {
					...styles,
					maxHeight: 108
				},
				children: chunks.slice(-12).map((chunk) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: { color: chunk.stream === "stderr" ? error : void 0 },
					children: chunk.text
				}, chunk.sequence))
			}),
			truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: t("command.truncated") }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "center",
					gap: 6,
					flexWrap: "wrap"
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					variant: "outline",
					onClick: () => setOpen(true),
					children: t("command.full")
				}), control]
			}),
			open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives_client.Modal, {
				open: true,
				onClose: () => setOpen(false),
				title: t("command.output") + " · " + sandboxId,
				closeLabel: t("command.close"),
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox, {
					checked: follow,
					onChange: setFollow,
					label: t("command.follow")
				}), control] }),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: { overflowWrap: "anywhere" },
						children: command.callId
					}),
					summary,
					truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: t("command.truncated") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
						style: {
							...styles,
							height: "40vh"
						},
						ref: log,
						children: chunks.map((chunk) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								display: "block",
								color: chunk.stream === "stderr" ? error : void 0
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: { opacity: .75 },
								children: [
									new Date(chunk.at).toLocaleTimeString(),
									" ",
									chunk.stream,
									" "
								]
							}), chunk.text]
						}, chunk.sequence))
					}),
					command.stderrTail && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("pre", {
						style: {
							...styles,
							maxHeight: "12vh",
							color: error
						},
						children: ["stderr · ", command.stderrTail]
					})
				]
			})
		]
	});
}
// src/client/file-browser.tsx
/** Session-scoped sandbox browsing and explicit workspace return. */
const initialPath = "/home/user/workspace";
const toolbar = {
	display: "flex",
	flexWrap: "wrap",
	gap: 6,
	alignItems: "center"
};
const surface = {
	display: "grid",
	gap: 10,
	minWidth: 0,
	overflowWrap: "anywhere"
};
const textBox = {
	margin: 0,
	padding: 8,
	maxHeight: "30vh",
	overflow: "auto",
	whiteSpace: "pre-wrap",
	overflowWrap: "anywhere",
	background: "var(--dsw-alias-fill-secondary)",
	borderRadius: 6,
	fontSize: 12
};
/** Decode only data bytes. Downloads always use a local Blob URL. */
function fileBlob(content) {
	const raw = atob(content.data ?? "");
	const bytes = Uint8Array.from(raw, (character) => character.charCodeAt(0));
	return new Blob([bytes], { type: content.mime });
}
/** Release the temporary download URL after the browser has accepted the click. */
function saveFile(content) {
	const url = URL.createObjectURL(fileBlob(content));
	const link = document.createElement("a");
	link.href = url;
	link.download = content.path.split("/").pop() || "download";
	try {
		link.click();
	} finally {
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}
}
function childPath(directory, name) {
	if (!name || name === "." || name === ".." || /[\\/\0]/u.test(name)) return;
	return directory.replace(/\/+$/u, "") + "/" + name;
}
function parentPath(path) {
	return path.replace(/\/+$/u, "").split("/").slice(0, -1).join("/") || "/";
}
function sizeLabel(size) {
	if (size < 1024) return size + " B";
	if (size < 1024 ** 2) return Number((size / 1024).toFixed(1)) + " KiB";
	return Number((size / 1024 ** 2).toFixed(2)) + " MiB";
}
function statusKey(status) {
	if (status === "unsupported") return "files.unsupported";
	if (status === "too-large") return "files.tooLarge";
	if (status === "ok") return "files.ok";
	if (status === "stale") return "files.stale";
	if (status === "conflict") return "files.conflict";
	if (status === "canceled") return "files.canceled";
	return "files.failed";
}
function FileBrowser({ sessionId, sandboxId, selectionId, remote, t }) {
	const [open, setOpen] = (0, react.useState)(false);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
		size: "sm",
		variant: "outline",
		onClick: () => setOpen(true),
		children: t("files.open")
	}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BrowserDialog, {
		sessionId,
		sandboxId,
		selectionId,
		remote,
		t,
		close: () => setOpen(false)
	}, selectionId)] });
}
function BrowserDialog({ sessionId, sandboxId, selectionId, remote, t, close }) {
	const target = (0, react.useMemo)(() => ({
		sessionId,
		sandboxId,
		selectionId
	}), [
		sessionId,
		sandboxId,
		selectionId
	]);
	const [path, setPath] = (0, react.useState)(initialPath);
	const [pathInput, setPathInput] = (0, react.useState)(initialPath);
	const [attempt, refresh] = (0, react.useState)(0);
	const [directory, setDirectory] = (0, react.useState)();
	const [disconnected, setDisconnected] = (0, react.useState)(false);
	const [selected, setSelected] = (0, react.useState)([]);
	const [preview, setPreview] = (0, react.useState)();
	const [message, setMessage] = (0, react.useState)();
	const [busy, setBusy] = (0, react.useState)(false);
	const [editor, setEditor] = (0, react.useState)();
	const [name, setName] = (0, react.useState)("");
	const [uploadConfirm, setUploadConfirm] = (0, react.useState)();
	const [uploadResult, setUploadResult] = (0, react.useState)();
	const [returning, setReturning] = (0, react.useState)(false);
	const input = (0, react.useRef)(null);
	const operation = (0, react.useRef)(null);
	const owner = (0, react.useRef)(null);
	const selection = directory?.entries.filter((entry) => selected.includes(entry.name)) ?? [];
	const one = selection.length === 1 ? selection[0] : void 0;
	const regular = one?.type === "file";
	(0, react.useEffect)(() => {
		const controller = new AbortController();
		owner.current = controller;
		return () => {
			controller.abort();
			operation.current?.abort();
		};
	}, [target]);
	(0, react.useEffect)(() => {
		const controller = new AbortController();
		const { signal } = controller;
		setDirectory(void 0);
		setDisconnected(false);
		setSelected([]);
		setPreview(void 0);
		setEditor(void 0);
		setUploadConfirm(void 0);
		async function watch() {
			try {
				for await (const frame of remote.watch(target, path, signal)) {
					if (signal.aborted) return;
					if (frame.sessionId !== sessionId || frame.sandboxId !== sandboxId || frame.selectionId !== selectionId || frame.path !== path) continue;
					setDirectory(frame);
					setSelected((current) => current.filter((value) => frame.entries.some((entry) => entry.name === value)));
					setPreview(void 0);
				}
			} catch {}
			if (!signal.aborted) setDisconnected(true);
		}
		watch();
		return () => {
			controller.abort();
			operation.current?.abort();
		};
	}, [
		remote,
		target,
		path,
		attempt,
		sessionId,
		sandboxId,
		selectionId
	]);
	function navigate(next) {
		if (busy) return;
		setPath(next);
		setPathInput(next);
		setMessage(void 0);
	}
	async function run(action) {
		if (operation.current) return;
		const controller = new AbortController();
		operation.current = controller;
		setBusy(true);
		setMessage(void 0);
		try {
			await action(controller.signal);
		} catch {
			if (!owner.current?.signal.aborted) setMessage(controller.signal.aborted ? "files.canceled" : "files.failed");
		} finally {
			operation.current = null;
			if (!owner.current?.signal.aborted) setBusy(false);
		}
	}
	async function read(download) {
		if (!one || !regular) return;
		await run(async (signal) => {
			const response = await remote.read(target, one.path, !download, signal);
			if (signal.aborted) return;
			if (!response.ok) {
				setMessage("files.failed");
				return;
			}
			if (response.value.status !== "ok") {
				setMessage(statusKey(response.value.status));
				return;
			}
			if (download) saveFile(response.value);
			else setPreview(response.value);
		});
	}
	async function mutate() {
		if (!editor) return;
		let request;
		if (editor === "mkdir") {
			const destination = childPath(path, name);
			if (!destination) {
				setMessage("files.invalidName");
				return;
			}
			request = {
				kind: "mkdir",
				path: destination
			};
		} else if (!one) return;
		else if (editor === "delete") request = {
			kind: "delete",
			path: one.path,
			confirmedPath: one.path
		};
		else {
			if (!childPath(path, name)) {
				setMessage("files.invalidName");
				return;
			}
			request = {
				kind: "rename",
				path: one.path,
				name
			};
		}
		await run(async (signal) => {
			const response = await remote.mutate(target, request, signal);
			if (signal.aborted) return;
			if (!response.ok) setMessage("files.failed");
			else {
				setMessage(statusKey(response.value.status));
				if (response.value.status === "ok") {
					setEditor(void 0);
					refresh((value) => value + 1);
				}
			}
		});
	}
	async function upload(request) {
		await run(async (signal) => {
			const response = await remote.upload(target, request, signal);
			if (signal.aborted) return;
			if (!response.ok) {
				setMessage("files.failed");
				return;
			}
			const result = response.value;
			setUploadResult(result);
			if (result.status === "confirm" && result.scanId) setUploadConfirm({
				...request,
				scanId: result.scanId
			});
			else {
				setUploadConfirm(void 0);
				setMessage(statusKey(result.status));
				if (result.status === "ok") refresh((value) => value + 1);
			}
		});
	}
	async function selectUpload(file) {
		if (!file) return;
		const destination = childPath(path, file.name);
		if (!destination || file.size > 64 * 1024 ** 2) {
			setMessage("files.uploadLimit");
			return;
		}
		await run(async (signal) => {
			const bytes = new Uint8Array(await file.arrayBuffer());
			signal.throwIfAborted();
			let binary = "";
			for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
			const response = await remote.upload(target, {
				path: destination,
				data: btoa(binary)
			}, signal);
			if (signal.aborted) return;
			if (!response.ok) {
				setMessage("files.failed");
				return;
			}
			const result = response.value;
			setUploadResult(result);
			if (result.status === "confirm" && result.scanId) setUploadConfirm({
				path: destination,
				data: btoa(binary),
				scanId: result.scanId
			});
			else {
				setMessage(statusKey(result.status));
				if (result.status === "ok") refresh((value) => value + 1);
			}
		});
	}
	const directoryMessage = disconnected ? "files.disconnected" : directory?.status === "missing" ? "files.missing" : directory?.status === "stale" ? "files.stale" : directory?.status === "failed" ? "files.failed" : directory?.status === "disconnected" ? "files.disconnected" : !directory ? "files.loading" : void 0;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Modal, {
		open: true,
		onClose: close,
		title: t("files.open") + " · " + sandboxId,
		closeLabel: t("files.close"),
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: surface,
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
					style: toolbar,
					onSubmit: (event) => {
						event.preventDefault();
						navigate(pathInput);
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							"aria-label": t("files.path"),
							value: pathInput,
							onChange: (event) => setPathInput(event.target.value),
							disabled: busy,
							style: {
								flex: "1 1 260px",
								minWidth: 0
							}
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							type: "submit",
							disabled: busy,
							children: t("files.go")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy || path === "/",
							onClick: () => navigate(parentPath(path)),
							children: t("files.up")
						})
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: toolbar,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => input.current?.click(),
							children: t("files.upload")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "file",
							hidden: true,
							ref: input,
							onChange: (event) => {
								selectUpload(event.target.files?.[0]);
								event.target.value = "";
							}
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => {
								setEditor("mkdir");
								setName("");
							},
							children: t("files.mkdir")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => refresh((value) => value + 1),
							children: t("files.refresh")
						})
					]
				}),
				directoryMessage && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t(directoryMessage)
				}),
				directory?.status === "ready" && directory.entries.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: t("files.empty") }),
				!!directory?.entries.length && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: {
						overflow: "auto",
						maxHeight: "35vh"
					},
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
						style: {
							width: "100%",
							borderCollapse: "collapse",
							textAlign: "left"
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("files.name") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("files.size") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("files.modified") })
						] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: directory.entries.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileRow, {
							entry,
							checked: selected.includes(entry.name),
							disabled: busy,
							t,
							select: (checked) => setSelected((current) => checked ? [...current, entry.name] : current.filter((value) => value !== entry.name)),
							open: () => navigate(entry.path)
						}, entry.name)) })]
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
					t("files.selected"),
					" ",
					selection.length
				] }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: toolbar,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy || !regular,
							onClick: () => void read(false),
							children: t("files.preview")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy || !regular,
							onClick: () => void read(true),
							children: t("files.download")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy || !selection.length,
							onClick: () => setReturning(true),
							children: t("files.return")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy || !one,
							onClick: () => {
								setEditor("rename");
								setName(one?.name ?? "");
							},
							children: t("files.rename")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy || !one,
							onClick: () => setEditor("delete"),
							children: t("files.delete")
						})
					]
				}),
				editor && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: surface,
					children: [editor === "delete" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						role: "alert",
						children: [
							t("files.deleteWarning"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: one?.path })
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [
						t(editor === "mkdir" ? "files.mkdir" : "files.rename"),
						" ",
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							value: name,
							onChange: (event) => setName(event.target.value),
							disabled: busy
						})
					] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: toolbar,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							disabled: busy,
							onClick: () => void mutate(),
							children: t(editor === "delete" ? "files.confirmDelete" : "files.save")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => setEditor(void 0),
							children: t("files.cancel")
						})]
					})]
				}),
				uploadConfirm && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: surface,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						role: "alert",
						children: [
							t("files.confirmOverwrite"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: uploadConfirm.path })
						]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: toolbar,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							disabled: busy,
							onClick: () => void upload(uploadConfirm),
							children: t("files.save")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => setUploadConfirm(void 0),
							children: t("files.cancel")
						})]
					})]
				}),
				busy && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: toolbar,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "status",
						children: t("files.pending")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						variant: "outline",
						onClick: () => operation.current?.abort(),
						children: t("files.cancel")
					})]
				}),
				message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t(message)
				}),
				uploadResult && uploadResult.confirmedBytes !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
					t("files.uploadResult"),
					" ",
					uploadResult.confirmedBytes,
					" / ",
					uploadResult.totalBytes ?? "—"
				] }),
				uploadResult?.cleaned === false && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "alert",
					children: t("files.cleanupFailed")
				}),
				preview && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Preview, {
					content: preview,
					t
				}),
				returning && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ReturnDialog, {
					target,
					path,
					paths: selected,
					remote,
					t,
					close: () => setReturning(false)
				})
			]
		})
	});
}
function FileRow({ entry, checked, select, open, disabled, t }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", {
		onDoubleClick: entry.type === "dir" ? open : void 0,
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
				style: { padding: "4px 8px 4px 0" },
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: toolbar,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox, {
							checked,
							onChange: select,
							disabled,
							label: entry.type === "dir" ? entry.name + "/" : entry.name
						}),
						entry.type === "dir" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "ghost",
							disabled,
							onClick: open,
							children: t("files.go")
						}),
						entry.type === "symlink" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("files.link") })
					]
				})
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: entry.type === "file" ? sizeLabel(entry.size) : "—" }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: entry.modifiedAt ? new Date(entry.modifiedAt).toLocaleString() : "—" })
		]
	});
}
function Preview({ content, t }) {
	const [url, setUrl] = (0, react.useState)();
	(0, react.useEffect)(() => {
		if (content.kind !== "image" || content.data === void 0) return;
		const value = URL.createObjectURL(fileBlob(content));
		setUrl(value);
		return () => {
			URL.revokeObjectURL(value);
			setUrl(void 0);
		};
	}, [content]);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: surface,
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: content.path }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
				t("files.mime"),
				" ",
				content.mime,
				" · ",
				sizeLabel(content.size)
			] }),
			content.hash && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: [
				t("files.sha"),
				" ",
				content.hash
			] }),
			content.kind === "text" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				style: textBox,
				children: content.text
			}),
			content.kind === "image" && url && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
				src: url,
				alt: content.path,
				style: {
					maxWidth: "100%",
					maxHeight: "45vh",
					objectFit: "contain"
				}
			}),
			content.kind === "binary" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("files.unsupported") })
		]
	});
}
function ReturnDialog({ target, path, paths, remote, t, close }) {
	const [attempt, retry] = (0, react.useState)(0);
	const [comparison, setComparison] = (0, react.useState)();
	const [selected, setSelected] = (0, react.useState)([]);
	const [result, setResult] = (0, react.useState)();
	const [busy, setBusy] = (0, react.useState)(false);
	const [failed, setFailed] = (0, react.useState)(false);
	const [diff, setDiff] = (0, react.useState)();
	const active = (0, react.useRef)(null);
	const scan = (0, react.useRef)(null);
	(0, react.useEffect)(() => {
		const controller = new AbortController();
		active.current = controller;
		setComparison(void 0);
		setResult(void 0);
		setFailed(false);
		async function compare() {
			try {
				const response = await remote.compare(target, path, paths, controller.signal);
				if (controller.signal.aborted) return;
				if (!response.ok) {
					setFailed(true);
					return;
				}
				scan.current = response.value.scanId;
				setComparison(response.value);
				setSelected(response.value.entries.filter((entry) => entry.status === "new").map((entry) => entry.path));
			} catch {
				if (!controller.signal.aborted) setFailed(true);
			}
		}
		compare();
		return () => {
			controller.abort();
			active.current?.abort();
			if (scan.current) remote.cancel(target, scan.current, AbortSignal.timeout(1e4)).catch(() => {});
			scan.current = null;
		};
	}, [
		remote,
		target,
		path,
		paths,
		attempt
	]);
	async function apply() {
		if (!comparison || busy || selected.length === 0) return;
		const controller = new AbortController();
		active.current = controller;
		setBusy(true);
		setFailed(false);
		const overwrite = comparison.entries.filter((entry) => entry.status === "conflict" && selected.includes(entry.path)).map((entry) => entry.path);
		try {
			const response = await remote.apply(target, comparison.scanId, selected, overwrite, controller.signal);
			if (controller.signal.aborted) return;
			if (response.ok) setResult(response.value);
			else setFailed(true);
		} catch {
			if (!controller.signal.aborted) setFailed(true);
		} finally {
			if (!controller.signal.aborted) {
				setBusy(false);
				scan.current = null;
			}
		}
	}
	async function cancel() {
		if (busy && scan.current) try {
			await remote.cancel(target, scan.current, AbortSignal.timeout(1e4));
		} catch {
			setFailed(true);
		}
		else close();
	}
	const diffEntry = comparison?.entries.find((entry) => entry.path === diff);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Modal, {
		open: true,
		onClose: () => {
			cancel();
		},
		title: t("files.compareTitle"),
		closeLabel: t("files.close"),
		footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
			size: "sm",
			variant: "outline",
			onClick: () => void cancel(),
			children: t("files.cancel")
		}), result || failed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
			size: "sm",
			onClick: () => retry((value) => value + 1),
			children: t("files.compareAgain")
		}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
			size: "sm",
			disabled: !comparison || busy || !selected.length,
			onClick: () => void apply(),
			children: t("files.confirmReturn")
		})] }),
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: surface,
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
					t("files.source"),
					" ",
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: target.sandboxId }),
					" · ",
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: path })
				] }),
				comparison && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
					t("files.workspace"),
					" ",
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: comparison.workspace })
				] }),
				!comparison && !failed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t("files.comparing")
				}),
				failed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "alert",
					children: t("files.returnFailed")
				}),
				comparison && !result && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: {
						overflow: "auto",
						maxHeight: "35vh"
					},
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
						style: {
							width: "100%",
							textAlign: "left"
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("files.name") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("files.size") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("files.return") })
						] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: comparison.entries.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: entry.path }) }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: sizeLabel(entry.size) }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [
								entry.status === "new" || entry.status === "conflict" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox, {
									checked: selected.includes(entry.path),
									disabled: busy || failed,
									label: t(entry.status === "new" ? "files.new" : "files.overwrite"),
									onChange: (checked) => setSelected((current) => checked ? [...current, entry.path] : current.filter((value) => value !== entry.path))
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t(entry.status === "same" ? "files.same" : "files.blocked") }),
								entry.status === "conflict" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: t("files.returnConflict") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => setDiff(entry.path),
									children: t("files.diff")
								})] }),
								entry.reason && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: entry.reason })
							] })
						] }, entry.path)) })]
					})
				}),
				diffEntry && !result && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: surface,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: diffEntry.path }), diffEntry.sourceText !== void 0 && diffEntry.targetText !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("files.sourceVersion") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							style: textBox,
							children: diffEntry.sourceText
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("files.targetVersion") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							style: textBox,
							children: diffEntry.targetText
						})
					] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("files.binaryDiff") })]
				}),
				busy && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t("files.pending")
				}),
				result && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: surface,
					role: "status",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t(result.status === "completed" ? "files.returnCompleted" : result.status === "stale" ? "files.stale" : result.status === "canceled" ? "files.canceled" : "files.returnFailed") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathList, {
							title: t("files.completedPaths"),
							paths: result.completedPaths
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathList, {
							title: t("files.pendingPaths"),
							paths: result.pendingPaths
						}),
						result.failedPath && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
							t("files.failedPath"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: result.failedPath })
						] }),
						!!result.unconfirmedPaths?.length && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathList, {
							title: t("files.unconfirmedPaths"),
							paths: result.unconfirmedPaths
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: result.message })
					]
				})
			]
		})
	});
}
function PathList({ title, paths }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
		title,
		" ",
		paths.length,
		paths.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
			style: {
				margin: "4px 0",
				paddingLeft: 20
			},
			children: paths.map((path) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: path }) }, path))
		})
	] });
}
// src/client/cli-command.ts
/** Quote one literal value for assignment or as one POSIX shell argument. */
function quotePosix(value) {
	return "'" + value.replace(/'/gu, "'\"'\"'") + "'";
}
function connectionCommand(target, shell) {
	if (shell !== "sh" && shell !== "zsh") throw new TypeError("Unsupported local shell");
	return [
		"export E2B_API_URL=" + quotePosix(target.apiUrl),
		"export E2B_DOMAIN=" + quotePosix(target.domain),
		"e2b sandbox connect " + quotePosix(target.sandboxId)
	].join("\n");
}
/** Return false when the host refuses clipboard access so the UI can select the text. */
async function copyText(text, write) {
	try {
		return await write(text);
	} catch {
		return false;
	}
}
// src/client/cli-connection.tsx
function CliConnection({ sandbox, t }) {
	const [open, setOpen] = (0, react.useState)(false);
	const [shell, setShell] = (0, react.useState)("sh");
	const [copied, setCopied] = (0, react.useState)(false);
	const [manualCopy, setManualCopy] = (0, react.useState)(false);
	const [manualText, setManualText] = (0, react.useState)("");
	const [manualKind, setManualKind] = (0, react.useState)("command");
	const manual = (0, react.useRef)(null);
	const resetCopy = (0, react.useRef)(void 0);
	const command = connectionCommand({
		apiUrl: sandbox.apiUrl ?? "",
		domain: sandbox.domain ?? "",
		sandboxId: sandbox.sandboxId
	}, shell);
	const available = sandbox.state === "running" && !!sandbox.apiUrl && !!sandbox.domain;
	(0, react.useEffect)(() => {
		setCopied(false);
		setManualCopy(false);
		setManualText(command);
	}, [command]);
	(0, react.useEffect)(() => () => clearTimeout(resetCopy.current), []);
	async function copy(value) {
		setCopied(false);
		const ok = await copyText(value, _deepseek_ai_dsh_client_ui_primitives_client.writeClipboard);
		setManualCopy(!ok);
		if (ok) {
			setCopied(true);
			clearTimeout(resetCopy.current);
			resetCopy.current = setTimeout(() => setCopied(false), 1500);
		} else {
			setManualText(value);
			setManualKind(value === command ? "command" : "id");
			manual.current?.focus();
			manual.current?.select();
		}
	}
	const statusKey = sandbox.state === "paused" ? "cli.paused" : sandbox.state === "expired" ? "cli.expired" : void 0;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
		variant: "outline",
		size: "sm",
		onClick: () => setOpen(true),
		children: t("cli.open")
	}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Modal, {
		open: true,
		onClose: () => setOpen(false),
		title: t("cli.title"),
		closeLabel: t("panel.cancel"),
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: {
				display: "grid",
				gap: 10,
				minWidth: "min(70vw, 420px)",
				overflowWrap: "anywhere"
			},
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
					style: {
						display: "grid",
						gridTemplateColumns: "auto minmax(0,1fr)",
						gap: "5px 10px",
						margin: 0
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("cli.id") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							style: {
								margin: 0,
								fontFamily: "var(--dsw-font-mono, monospace)"
							},
							children: sandbox.sandboxId
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("provider") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							style: { margin: 0 },
							children: t(sandbox.provider === "aliyun" ? "aliyun" : "custom")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("panel.status") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							style: { margin: 0 },
							children: t(sandbox.state === "paused" ? "panel.paused" : sandbox.state === "expired" ? "panel.expired" : sandbox.state === "running" ? "panel.running" : "panel.unknown")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("apiUrl") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							style: { margin: 0 },
							children: sandbox.apiUrl
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("domain") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							style: { margin: 0 },
							children: sandbox.domain
						})
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
					style: {
						display: "grid",
						gap: 4
					},
					children: [t("cli.shell"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
						value: shell,
						onChange: (event) => setShell(event.target.value),
						style: { font: "inherit" },
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
							value: "sh",
							children: "POSIX sh"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
							value: "zsh",
							children: "zsh"
						})]
					})]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: {
						display: "grid",
						gap: 4
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("cli.install") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "npm install -g @e2b/cli@2.20.0" })]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: { color: "var(--dsw-alias-label-secondary)" },
					children: t("cli.keyHint")
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
					ref: manual,
					readOnly: true,
					value: manualText || command,
					"aria-label": t(manualKind === "id" ? "cli.id" : "cli.command"),
					rows: 5,
					onFocus: (event) => event.currentTarget.select(),
					style: {
						boxSizing: "border-box",
						width: "100%",
						resize: "vertical",
						font: "var(--dsw-font-mono, 12px monospace)",
						whiteSpace: "pre",
						overflow: "auto"
					}
				}),
				statusKey && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t(statusKey)
				}),
				manualCopy && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t("cli.manual")
				}),
				copied && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t("cli.copied")
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: {
						display: "flex",
						gap: 6,
						flexWrap: "wrap"
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							onClick: () => void copy(sandbox.sandboxId),
							children: t("cli.copyId")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							disabled: !available,
							onClick: () => void copy(command),
							children: t("cli.copyCommand")
						}),
						manualCopy && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							onClick: () => manual.current?.select(),
							children: t("cli.select")
						})
					]
				})
			]
		})
	})] });
}
// src/client/panel-details.tsx
function duration(ms, t) {
	if (!Number.isFinite(ms)) return "—";
	const seconds = Math.max(0, Math.floor(ms / 1e3));
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	if (hours >= 24) return Math.floor(hours / 24) + t("panel.day") + hours % 24 + t("panel.hour");
	if (hours) return hours + t("panel.hour") + minutes % 60 + t("panel.minute");
	if (minutes) return minutes + t("panel.minute") + seconds % 60 + t("panel.second");
	return seconds + t("panel.second");
}
function SandboxStatus({ panelSessionId, usePanel, status }) {
	const state = usePanel(panelSessionId, (frame) => frame?.sandbox?.state) ?? status;
	if (state === "running") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, {
		state: "ongoing",
		size: 14
	});
	if (state === "paused") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconPauseOutlineRegular, { size: 14 });
	if (state === "unknown" || state === "expired") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, { state: "warning" });
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, { state: state === "done" ? "done" : state === "failed" ? "error" : "idle" });
}
function SandboxDetails({ panelSessionId, usePanel, manage, commands, background, files, t }) {
	const frame = usePanel(panelSessionId);
	const sandbox = frame?.sandbox;
	const ticking = sandbox?.state === "running" || frame?.activities.some((item) => item.status === "running");
	const [, tick] = (0, react.useState)(0);
	(0, react.useEffect)(() => {
		if (!ticking) return;
		const timer = setInterval(() => tick((value) => value + 1), 1e3);
		return () => clearInterval(timer);
	}, [ticking]);
	if (!sandbox || !frame || frame.sessionId !== panelSessionId) return null;
	const now = Date.now();
	const selectionId = sandbox.selectionId;
	const current = frame.activities.filter((item) => item.status === "running" && item.sandboxId === sandbox.sandboxId && (!selectionId || item.tool !== "e2b_run_command"));
	const expiry = Date.parse(sandbox.endAt);
	const rows = [
		[t("cli.id"), sandbox.sandboxId],
		[t("provider"), t(sandbox.provider === "aliyun" ? "aliyun" : "custom")],
		[t("apiUrl"), sandbox.apiUrl],
		[t("domain"), sandbox.domain],
		[t("panel.region"), sandbox.region],
		[t("template"), sandbox.templateId],
		[t("panel.status"), t(sandbox.state === "running" ? "panel.running" : sandbox.state === "paused" ? "panel.paused" : sandbox.state === "expired" ? "panel.expired" : "panel.unknown")],
		[t("panel.remaining"), sandbox.state === "running" ? duration(expiry - now, t) : "—"]
	];
	if (sandbox.state === "unknown") {
		if (sandbox.lastState) rows.push([t("panel.lastState"), t(sandbox.lastState === "running" ? "panel.running" : "panel.paused")]);
	}
	if (sandbox.state !== "paused" && Number.isFinite(expiry)) rows.push([t("panel.endAt"), new Date(expiry).toLocaleString()]);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: {
			display: "grid",
			gap: 8,
			padding: "4px 6px 8px 30px",
			overflowWrap: "anywhere",
			font: "var(--dsw-font-xs-13)",
			color: "var(--dsw-alias-label-primary)"
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dl", {
				style: {
					display: "grid",
					gridTemplateColumns: "auto minmax(0,1fr)",
					gap: "4px 10px",
					margin: 0
				},
				children: rows.map(([label, value]) => value && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: { display: "contents" },
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", {
						style: { color: "var(--dsw-alias-label-secondary)" },
						children: label
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						style: { margin: 0 },
						children: value
					})]
				}, label))
			}),
			sandbox.state === "unknown" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("panel.retrying") }),
			selectionId && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CommandOutput, {
				sessionId: frame.sessionId,
				sandboxId: sandbox.sandboxId,
				selectionId,
				remote: commands,
				t
			}, "output-" + selectionId),
			current.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [t("panel.current"), current.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				item.tool === "e2b_run_command" && item.commandPreview ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: ["$ ", item.commandPreview] }) : panelToolLabel(item.tool, t),
				" · ",
				duration(now - item.startedAt, t)
			] }, item.id))] }),
			selectionId && sandbox.state === "running" && files && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileBrowser, {
				sessionId: frame.sessionId,
				sandboxId: sandbox.sandboxId,
				selectionId,
				remote: files,
				t
			}, "files-" + selectionId),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CliConnection, {
				sandbox,
				t
			}, selectionId ?? sandbox.sandboxId),
			selectionId && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LifecycleControls, {
				t,
				sandbox,
				now,
				run: (action, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, signal)
			}, selectionId),
			selectionId && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BackgroundTasksPanel, {
				frame,
				sandbox,
				background,
				t
			})
		]
	});
}
function BackgroundTasksPanel({ frame, sandbox, background, t }) {
	const [open, setOpen] = (0, react.useState)(false);
	const [tasks, setTasks] = (0, react.useState)([]);
	const [disconnected, setDisconnected] = (0, react.useState)(false);
	const [attempt, setAttempt] = (0, react.useState)(0);
	(0, react.useEffect)(() => {
		if (!open) return;
		const controller = new AbortController();
		setDisconnected(false);
		(async () => {
			try {
				for await (const next of background.tasks(frame.sessionId, sandbox.sandboxId, sandbox.selectionId, controller.signal)) {
					if (controller.signal.aborted) return;
					setTasks(next);
				}
			} catch {}
			if (!controller.signal.aborted) setDisconnected(true);
		})();
		return () => controller.abort();
	}, [
		open,
		attempt,
		frame.sessionId,
		sandbox.sandboxId,
		sandbox.selectionId,
		background
	]);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: {
			display: "grid",
			gap: 6
		},
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
			variant: "outline",
			size: "sm",
			onClick: () => setOpen((value) => !value),
			children: t("panel.moreBackground")
		}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: {
				display: "grid",
				gap: 8,
				padding: "6px 0"
			},
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("panel.backgroundTasks") }),
				disconnected && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					role: "status",
					children: [
						t("panel.backgroundDisconnected"),
						" ",
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							onClick: () => setAttempt((value) => value + 1),
							children: t("panel.backgroundReconnect")
						})
					]
				}),
				!disconnected && tasks.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("panel.backgroundEmpty") }),
				tasks.map((task) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BackgroundTaskRow, {
					task,
					frame,
					sandbox,
					background,
					t
				}, task.id))
			]
		})]
	});
}
function BackgroundTaskRow({ task, frame, sandbox, background, t }) {
	const [value, setValue] = (0, react.useState)("");
	const [message, setMessage] = (0, react.useState)();
	const active = task.status === "running" || task.status === "waiting" || task.status === "starting";
	const elapsed = (task.endedAt ?? Date.now()) - task.startedAt;
	async function send() {
		setMessage(void 0);
		try {
			const result = await background.input(frame.sessionId, sandbox.sandboxId, sandbox.selectionId, task.id, value, AbortSignal.timeout(15e3));
			setMessage(result.ok && result.value === "ok" ? t("panel.backgroundInputSent") : result.ok && result.value === "unsupported" ? t("panel.backgroundNoInput") : result.ok && result.value === "unverified" ? t("panel.backgroundUnknown") : t("panel.backgroundInputFailed"));
			if (result.ok && result.value === "ok") setValue("");
		} catch {
			setMessage(t("panel.backgroundInputFailed"));
		}
	}
	async function stop() {
		setMessage(void 0);
		try {
			const result = await background.stopTask(frame.sessionId, sandbox.sandboxId, sandbox.selectionId, task.id, AbortSignal.timeout(2e4));
			setMessage(result.ok && result.value === "ok" ? t("panel.backgroundStopped") : result.ok && result.value === "unverified" ? t("panel.backgroundUnknown") : t("panel.backgroundStopFailed"));
		} catch {
			setMessage(t("panel.backgroundStopFailed"));
		}
	}
	const status = task.status === "waiting" ? t("panel.backgroundWaiting") : task.status === "unknown" ? t("panel.backgroundUnknown") : task.status === "timed-out" ? t("panel.backgroundTimedOut") : task.status;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
		style: {
			display: "grid",
			gap: 4,
			padding: 8,
			borderRadius: 6,
			background: "var(--dsw-alias-fill-secondary, rgba(127,127,127,.09))"
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: task.commandPreview ?? task.callId }),
				" · ",
				status,
				" · ",
				duration(elapsed, t)
			] }),
			task.exitCode !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				t("panel.backgroundExit"),
				" ",
				task.exitCode
			] }),
			task.historyGap && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "status",
				children: t("panel.backgroundHistoryGap")
			}),
			task.chunks.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				style: {
					maxHeight: 120,
					overflow: "auto",
					whiteSpace: "pre-wrap",
					margin: 0
				},
				children: task.chunks.slice(-12).map((chunk) => chunk.text).join("")
			}),
			active && task.stdinOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					gap: 6
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Input, {
					"aria-label": t("panel.backgroundInput"),
					value,
					onChange: (event) => setValue(event.target.value)
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					disabled: !value,
					onClick: () => void send(),
					children: t("panel.backgroundSend")
				})]
			}),
			active && !task.stdinOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("panel.backgroundNoInput") }),
			active && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
				size: "sm",
				variant: "outline",
				onClick: () => void stop(),
				children: t("panel.backgroundStop")
			}),
			message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				role: "status",
				children: message
			})
		]
	});
}
// src/client/session-panel.ts
const TOOL_LABELS = {
	e2b_create_sandbox: "panel.create",
	e2b_connect_sandbox: "panel.connect",
	e2b_list_sandboxes: "panel.list",
	e2b_get_sandbox_info: "panel.info",
	e2b_pause_sandbox: "panel.pause",
	e2b_resume_sandbox: "panel.resume",
	e2b_destroy_sandbox: "panel.destroy",
	e2b_run_command: "panel.run",
	e2b_read_file: "panel.read",
	e2b_write_file: "panel.write",
	e2b_upload_workspace: "panel.upload"
};
const STATUS_LABELS = {
	running: "panel.running",
	done: "panel.done",
	failed: "panel.failed",
	canceled: "panel.canceled"
};
/** Translate a known E2B tool name without exposing command arguments or file contents. */
function panelToolLabel(tool, t) {
	return t((Object.hasOwn(TOOL_LABELS, tool) ? TOOL_LABELS[tool] : void 0) ?? "panel.other");
}
function shortId(id) {
	return id.length > 14 ? id.slice(0, 6) + "…" + id.slice(-5) : id;
}
/** Only one row per Session. Host expires the transient result after four seconds. */
function panelItems(snapshot, t, locale) {
	if (!snapshot) return [];
	const { sandbox, activities } = snapshot;
	const visible = activities.filter((item) => !sandbox || !item.sandboxId || item.sandboxId === sandbox.sandboxId || item.tool === "e2b_connect_sandbox" || item.tool === "e2b_get_sandbox_info");
	const running = visible.filter((item) => item.status === "running");
	const active = running.find((item) => item.sandboxId === sandbox?.sandboxId) ?? running[0];
	const activity = active ?? visible[0];
	if (!activity && !sandbox) return [];
	const state = t(sandbox?.state === "running" ? "panel.running" : sandbox?.state === "paused" ? "panel.paused" : sandbox?.state === "expired" ? "panel.expired" : "panel.unknown");
	const statusText = activity ? t(STATUS_LABELS[activity.status]) : state;
	const description = [];
	if (sandbox) {
		if (state !== statusText) description.push(state);
		description.push(t(sandbox.provider === "aliyun" ? "aliyun" : "custom"));
		if (sandbox.apiUrl) description.push(t("apiUrl") + ": " + sandbox.apiUrl);
		if (sandbox.domain) description.push(t("domain") + ": " + sandbox.domain);
		if (sandbox.templateId) description.push(t("template") + ": " + sandbox.templateId);
		if (sandbox.state !== "paused" && Number.isFinite(Date.parse(sandbox.endAt))) {
			const local = new Date(sandbox.endAt).toLocaleString(locale, {
				dateStyle: "short",
				timeStyle: "medium",
				hourCycle: "h23"
			});
			description.push(t("panel.endAt") + ": " + local);
		}
		if (sandbox.region) description.push(t("panel.region") + ": " + sandbox.region);
	}
	let label = state;
	if (activity) {
		label = panelToolLabel(activity.tool, t);
		if (activity.upload) {
			const { phase, confirmed, total } = activity.upload;
			if (phase === "transfer") {
				const percent = total ? Math.floor(100 * confirmed / total) : 0;
				const size = total < 1024 ** 2 ? confirmed + " / " + total + " B" : Number((confirmed / 1024 ** 2).toFixed(2)) + " / " + Number((total / 1024 ** 2).toFixed(2)) + " MiB";
				label += " · " + size + " · " + percent + "%";
			} else label += " · " + t(`panel.${phase}`);
		}
		if (activity.outcome === "duplicates") label = t("panel.duplicates");
		else if (running.length > 1) label += " · " + running.length + " " + t("panel.operations");
		else if (!active) label += " · " + statusText;
		if (activity.sandboxId && activity.sandboxId !== sandbox?.sandboxId) description.push(t("panel.target") + ": " + activity.sandboxId);
	}
	const target = sandbox?.sandboxId ?? activity?.sandboxId;
	if (sandbox && activity?.sandboxId && activity.sandboxId !== sandbox.sandboxId) label += " (" + shortId(activity.sandboxId) + ")";
	const startedAt = Date.parse(sandbox?.startedAt ?? "");
	const stoppedAt = sandbox?.state === "paused" ? Date.parse(sandbox.pausedAt ?? "") : NaN;
	const elapsed = (sandbox?.state === "running" ? Date.now() : stoppedAt) - startedAt;
	const duration$1 = activity?.endedAt === void 0 ? void 0 : Math.max(0, activity.endedAt - activity.startedAt);
	return [{
		id: "current",
		status: activity?.status ?? "inactive",
		text: target ? shortId(target) + " · " + label : label,
		time: sandbox ? duration(elapsed, t) : null,
		action: sandbox ? { kind: "expand" } : void 0,
		details: {
			title: sandbox?.sandboxId ?? target ?? label,
			statusText,
			description,
			usage: duration$1 === void 0 ? void 0 : { durationMs: duration$1 }
		}
	}];
}
function PanelActivityIcon() {
	return (0, react.createElement)(_deepseek_ai_dsh_client_ui_primitives_client.IconTerminalOutlineRegular, { size: 16 });
}
/** Register the E2B activity group and its Session Island icon. */
function registerPanel(ctx, observe) {
	const t = ctx.locale.bind("settings.e2bSandbox");
	const sources = /* @__PURE__ */ new Map();
	const commands = {
		output: (...args) => ctx.remote.e2bSandboxPanel.output(...args),
		stop: (...args) => ctx.remote.e2bSandboxPanel.stop(...args)
	};
	const background = {
		tasks: (...args) => ctx.remote.e2bSandboxPanel.tasks(...args),
		input: (...args) => ctx.remote.e2bSandboxPanel.input(...args),
		stopTask: (...args) => ctx.remote.e2bSandboxPanel.stopTask(...args)
	};
	const files = ctx.remote?.e2bSandboxFiles;
	const inject = (id) => ({
		commands,
		background,
		files,
		keyedHooks: { panel: (key) => sources.get(key) },
		panelSessionId: id,
		manage: (...args) => ctx.remote.e2bSandboxPanel.manage(...args)
	});
	ctx.slots.inject("conversation.session.panel.activity.item.status", () => ctx.slots.register({
		name: "conversation.session.panel.activity.item.status",
		key: "e2b-sandbox",
		inject
	}, SandboxStatus));
	ctx.slots.inject("conversation.session.panel.activity.item.content", () => ctx.slots.register({
		name: "conversation.session.panel.activity.item.content",
		key: "e2b-sandbox",
		locale: "settings.e2bSandbox",
		inject
	}, SandboxDetails));
	ctx.inject(["sessionPanelActivities"], (scope) => {
		scope.effect(() => scope.sessionPanelActivities.register({
			id: "e2b-sandbox",
			order: 350,
			title: () => t("title"),
			showOnIsland: true,
			observe: (sessionId) => {
				const source = observe(String(sessionId));
				let cachedSource;
				let cachedLocale = -1;
				let cached = [];
				const read = () => {
					const next = source.getSnapshot();
					const { revision: localeRevision, active } = ctx.locale.getSnapshot();
					if (next !== cachedSource || localeRevision !== cachedLocale) {
						cachedSource = next;
						cachedLocale = localeRevision;
						cached = next?.sessionId === String(sessionId) ? panelItems(next, t, active) : [];
					}
					return cached;
				};
				return {
					getSnapshot: read,
					subscribe: (listener) => {
						sources.set(String(sessionId), source);
						let timer;
						function syncTimer() {
							const frame = source.getSnapshot();
							const ticking = frame?.sandbox?.state === "running" && !!frame.sandbox.startedAt;
							if (ticking && !timer) timer = setInterval(() => {
								cachedLocale = -1;
								listener();
							}, 1e3);
							if (!ticking) {
								clearInterval(timer);
								timer = void 0;
							}
						}
						const offSource = source.subscribe(() => {
							syncTimer();
							listener();
						});
						syncTimer();
						const offLocale = ctx.locale.subscribe(listener);
						return () => {
							clearInterval(timer);
							sources.delete(String(sessionId));
							offSource();
							offLocale();
						};
					}
				};
			}
		}), PLUGIN_ID + ": session panel activity");
	});
	ctx.slots.inject("conversation.session.panel.activity.icon", () => ctx.slots.register({
		name: "conversation.session.panel.activity.icon",
		key: "e2b-sandbox"
	}, PanelActivityIcon));
}
// src/client/panel-source.ts
function panelSource(remote, id) {
	const listeners = /* @__PURE__ */ new Set();
	let latest;
	let owner;
	let retry;
	let delay = 500;
	function publish(snapshot) {
		if (snapshot === latest) return;
		latest = snapshot;
		for (const notify of listeners) notify();
	}
	/** A late frame cannot overwrite a newer stream or keep a disconnected island active. */
	async function connect(signal) {
		try {
			for await (const value of remote.watch(id, signal)) {
				if (signal.aborted) return;
				const frame = parseSnapshot(value);
				if (frame.sessionId !== id || frame.version <= (latest?.version ?? -1)) continue;
				delay = 500;
				publish(frame);
			}
		} catch (error) {
			if (signal.aborted) return;
			if (error?.code === "remote-access/denied") {
				publish(void 0);
				return;
			}
		}
		if (signal.aborted) return;
		publish(void 0);
		if (!signal.aborted) retry = setTimeout(() => {
			connect(signal);
		}, delay);
		delay = Math.min(15e3, delay * 2);
	}
	return {
		getSnapshot: () => latest,
		subscribe(listener) {
			listeners.add(listener);
			if (!owner) {
				owner = new AbortController();
				connect(owner.signal);
			}
			return () => {
				listeners.delete(listener);
				if (listeners.size) return;
				clearTimeout(retry);
				owner?.abort();
				owner = void 0;
				latest = void 0;
			};
		}
	};
}
// src/client/index.ts
const NS = "settings.e2bSandbox";
const inject = [
	"slots",
	"locale",
	"remote",
	"remote.credentials",
	"configForms"
];
/** Register the E2B settings card after Agent presets for an active Host configuration. */
function apply(ctx) {
	const t = ctx.locale.bind(NS);
	ctx.effect(() => ctx.locale.register(NS, {
		en,
		zh
	}), `${PLUGIN_ID}: dictionaries`);
	ctx.inject(["sessionPanelActivities"], async (scope) => {
		await scope.remote.$mount({
			package: PLUGIN_ID,
			descriptors: [...panelDescriptors, ...filesDescriptors]
		});
		scope.inject(["remote.e2bSandboxPanel", "remote.e2bSandboxFiles"], (client) => {
			registerPanel(client, (id) => panelSource(client.remote.e2bSandboxPanel, id));
		});
	});
	const controller = new E2bSettingsController(ctx, ctx.configForms.get(PLUGIN_ID));
	ctx.effect(() => () => {
		controller.dispose();
	}, `${PLUGIN_ID}: form subscriptions`);
	ctx.effect(() => ctx.configForms.whileServed([PLUGIN_ID], () => ctx.slots.inject("settings.section", () => ctx.slots.register({
		name: "settings.section",
		id: PLUGIN_ID,
		order: 21,
		label: () => t("title"),
		locale: NS,
		inject: () => controller.inject()
	}, E2bSettingsCard))), `${PLUGIN_ID}: settings page`);
}
exports.NS = NS;
exports.apply = apply;
exports.inject = inject;

return module.exports; }});
//# sourceMappingURL=client.js.map