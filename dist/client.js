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
	const editTimeoutAction = (0, react.useCallback)((value) => {
		props.edit("timeoutAction", value);
	}, [props.edit]);
	const editAutoResume = (0, react.useCallback)((value) => {
		props.edit("autoResume", value);
	}, [props.edit]);
	const editKey = (0, react.useCallback)((value) => {
		props.edit("apiKey", value);
	}, [props.edit]);
	const custom = state.provider === "custom";
	const disabled = !state.writable || state.saving;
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
			state.invalidLifecyclePolicy && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "alert",
				children: props.t("invalidLifecyclePolicy")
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
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SegmentedControl, {
						id: "e2b-timeout-action",
						value: state.timeoutAction.text || "kill",
						label: props.t("timeoutAction"),
						disabled,
						options: [{
							value: "kill",
							label: props.t("timeoutKill")
						}, {
							value: "pause",
							label: props.t("timeoutPause")
						}],
						onChange: editTimeoutAction
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						htmlFor: "e2b-auto-resume",
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							id: "e2b-auto-resume",
							type: "checkbox",
							checked: state.autoResume.text === "true",
							disabled: disabled || state.timeoutAction.text !== "pause",
							onChange: (event) => editAutoResume(String(event.currentTarget.checked))
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: props.t("autoResume") })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: [
						props.t("timeoutActionHint"),
						" ",
						props.t("autoResumeHint")
					] }),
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
const en = {
	"file.close": "Close",
	"file.upload": "Upload file",
	"file.mkdir": "New directory",
	"file.rename": "Rename",
	"file.delete": "Delete",
	"file.preview": "Preview",
	"file.confirmDelete": "Confirm deletion",
	"file.deleteWarning": "Delete this path and its contents?",
	"file.selectPath": "File path in the current workspace",
	"file.name": "New name",
	"file.disconnected": "Watcher disconnected. Refresh to reconnect.",
	"file.selected": "Selected",
	"file.return": "Return to workspace",
	"file.compare": "Compare again",
	"file.confirm": "Confirm selected files",
	"file.skip": "Skip",
	"file.overwrite": "Replace local file with sandbox version",
	"file.new": "New",
	"file.same": "Identical",
	"file.conflict": "Conflict",
	"file.blocked": "Blocked",
	"file.diff": "View differences",
	"file.working": "Processing…",
	"file.unfinished": "Incomplete",
	"file.interrupted": "Interrupted. Check the target before retrying.",
	"file.empty": "Empty file",
	"file.unknown": "Result unknown. Check destination.",
	"file.write": "Save",
	"file.download": "Download",
	"file.unavailable": "Preview unavailable",
	invalidRegion: "Use an Alibaba Cloud HTTPS API URL and sandbox domain in the same region. For other services, use Custom E2B.",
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
	timeoutAction: "When the sandbox times out",
	timeoutActionHint: "Timeout pause depends on service support and may still incur storage charges.",
	timeoutKill: "Destroy",
	timeoutPause: "Pause",
	autoResume: "Resume when a request arrives",
	autoResumeHint: "Available only with pause policy and service support.",
	invalidLifecyclePolicy: "Automatic resume requires the pause timeout policy.",
	apiKey: "API key",
	apiKeyHint: "Stored by DSH credentials. This value is never returned to the browser after saving.",
	apiKeySet: "Configured",
	apiKeyUnset: "Not configured",
	clearKey: "Clear API key",
	overridden: "Overridden",
	reset: "Reset to default",
	"panel.paused": "Paused",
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
	"panel.resumeButton": "Resume sandbox",
	"panel.renewButton": "Renew",
	"panel.confirmDestroy": "Confirm destroy",
	"panel.cancel": "Cancel",
	"panel.destroyButton": "Destroy sandbox",
	"panel.destroyWarning": "Permanently destroy this sandbox?",
	"panel.resuming": "Resuming…",
	"panel.renewTitle": "Renew sandbox",
	"panel.renewForMinutes": "Keep for (minutes)",
	"panel.renewCustomMinutes": "Custom minutes",
	"panel.renewEstimated": "Estimated expiry",
	"panel.renewShortens": "This shortens remaining time",
	"panel.renewExpiryUnknown": "Current expiry cannot be confirmed. Confirm renewal to continue.",
	"panel.confirmShorten": "Confirm shorten",
	"panel.keepCurrent": "Keep current duration",
	"panel.renewConfirm": "Confirm renewal",
	"panel.renewing": "Renewing…",
	"panel.renewed": "Renewed",
	"panel.manageFailed": "The operation failed. Try again later.",
	"panel.busy": "Another operation is in progress.",
	"panel.manageDenied": "The service denied this operation. Check account permissions and whether pause/resume is enabled.",
	"panel.manageRejected": "The service rejected this lifecycle setting. Check the allowed duration, policy and account limits.",
	"panel.manageOffline": "The connection was interrupted. The last confirmed expiry is shown while the sandbox is checked again.",
	"panel.pausedStorage": "Paused sandboxes may incur storage charges under the service provider’s rules.",
	"panel.autoResumeHint": "With automatic resume enabled, a request can wake this sandbox.",
	"panel.resumed": "The sandbox has resumed.",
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
	"panel.files": "Files",
	"panel.fileBack": "Up one directory",
	"panel.fileRefresh": "Refresh files",
	"panel.fileLoading": "Loading directory…",
	"panel.fileDownload": "Download to workspace",
	"panel.fileDownloading": "Downloading…",
	"panel.fileEmpty": "This directory is empty.",
	"panel.fileTarget": "Workspace target",
	"panel.fileConflict": "Target exists. Confirm replacing this exact version.",
	"panel.fileDownloaded": "Saved to the current workspace",
	"panel.fileCancelled": "Cancellation requested. Check the target file before retrying.",
	"panel.fileUnavailable": "Files are unavailable while the sandbox is paused or expired.",
	"panel.fileSymlink": "Symbolic link",
	"panel.noSelectedSandbox": "No sandbox is selected in this session.",
	"panel.duplicates": "Duplicate files found",
	"panel.create": "Create sandbox",
	"panel.connect": "Connect sandbox",
	"panel.list": "List sandboxes",
	"panel.info": "Check sandbox",
	"panel.pause": "Pause sandbox",
	"panel.resume": "Resume sandbox",
	"panel.renew": "Renew sandbox",
	"panel.destroy": "Destroy sandbox",
	"panel.run": "Run command",
	"panel.read": "Read file",
	"panel.write": "Write file",
	"panel.upload": "Upload workspace",
	"panel.other": "E2B operation",
	save: "Save",
	saving: "Saving…",
	saveFailed: "The settings were not accepted. Review them and retry.",
	readOnly: "This deployment stores settings read-only.",
	unavailable: "The Host plugin is not loaded.",
	invalidEndpoint: "Enter an HTTP(S) API URL and a hostname-only sandbox domain.",
	invalidTimeout: "Enter a positive integer of at least 1000."
};
const zh = {
	"file.close": "关闭",
	"file.upload": "上传文件",
	"file.mkdir": "新建目录",
	"file.rename": "重命名",
	"file.delete": "删除",
	"file.preview": "预览",
	"file.confirmDelete": "确认删除",
	"file.deleteWarning": "确认删除以下路径及其内容？",
	"file.selectPath": "当前工作区内的文件相对路径",
	"file.name": "新名称",
	"file.disconnected": "目录监听已断开，请刷新重连。",
	"file.selected": "已选",
	"file.return": "回传工作区",
	"file.compare": "重新比较",
	"file.confirm": "确认回传已选文件",
	"file.skip": "跳过",
	"file.overwrite": "使用沙箱版本覆盖本地",
	"file.new": "新增",
	"file.same": "相同",
	"file.conflict": "冲突",
	"file.blocked": "受阻",
	"file.diff": "查看差异",
	"file.working": "处理中…",
	"file.unfinished": "未完成",
	"file.interrupted": "操作中断，请核对目标后重试。",
	"file.empty": "空文件",
	"file.unknown": "结果未知，请核对目标。",
	"file.write": "保存",
	"file.download": "下载",
	"file.unavailable": "无法预览",
	invalidRegion: "请填写同一地域的阿里云 HTTPS API 地址和沙箱域名。其他服务请选择「自定义 E2B」。",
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
	timeoutAction: "到期处理",
	timeoutActionHint: "到期暂停取决于服务商支持，暂停期间可能仍产生存储费用。",
	timeoutKill: "销毁",
	timeoutPause: "暂停",
	autoResume: "收到请求时自动恢复",
	autoResumeHint: "需同时选择暂停策略，并由服务商支持。",
	invalidLifecyclePolicy: "自动恢复必须与到期暂停策略同时启用。",
	apiKey: "API Key",
	apiKeyHint: "通过 DSH 凭据服务保存。保存后不会向浏览器返回密钥值。",
	apiKeySet: "已配置",
	apiKeyUnset: "未配置",
	clearKey: "清除 API Key",
	overridden: "已覆盖",
	reset: "恢复默认",
	"panel.paused": "已暂停",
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
	"panel.resumeButton": "恢复沙箱",
	"panel.renewButton": "续期",
	"panel.confirmDestroy": "确认销毁",
	"panel.cancel": "取消",
	"panel.destroyButton": "销毁沙箱",
	"panel.destroyWarning": "确定永久销毁以下沙箱吗？",
	"panel.resuming": "正在恢复…",
	"panel.renewTitle": "续期沙箱",
	"panel.renewForMinutes": "从现在起保留（分钟）",
	"panel.renewCustomMinutes": "自定义分钟",
	"panel.renewEstimated": "预计到期",
	"panel.renewShortens": "当前剩余时间将缩短",
	"panel.renewExpiryUnknown": "当前到期时间无法确认，请再次确认后续期。",
	"panel.confirmShorten": "确认缩短",
	"panel.keepCurrent": "保留当前时长",
	"panel.renewConfirm": "确认续期",
	"panel.renewing": "正在续期…",
	"panel.renewed": "已续期",
	"panel.manageFailed": "操作失败，请稍后重试。",
	"panel.busy": "已有操作正在进行。",
	"panel.manageDenied": "服务商拒绝此操作，请检查账号权限和暂停恢复功能的开通状态。",
	"panel.manageRejected": "服务商拒绝此生命周期设置，请检查允许的时长、策略和账号配额。",
	"panel.manageOffline": "连接已中断，当前保留最近确认的到期时间，并继续复查沙箱状态。",
	"panel.pausedStorage": "暂停期间按服务商规则计收存储费用。",
	"panel.autoResumeHint": "启用自动恢复后，收到请求会唤醒此沙箱。",
	"panel.resumed": "沙箱已恢复运行。",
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
	"panel.files": "文件",
	"panel.fileBack": "上级目录",
	"panel.fileRefresh": "刷新文件",
	"panel.fileLoading": "正在读取目录…",
	"panel.fileDownload": "下载到工作区",
	"panel.fileDownloading": "正在下载…",
	"panel.fileEmpty": "此目录为空。",
	"panel.fileTarget": "工作区目标路径",
	"panel.fileConflict": "目标已存在。确认覆盖当前版本。",
	"panel.fileDownloaded": "已保存到当前工作区",
	"panel.fileCancelled": "已请求取消，请检查目标文件后重试。",
	"panel.fileUnavailable": "沙箱暂停或过期时无法读取文件。",
	"panel.fileSymlink": "符号链接",
	"panel.noSelectedSandbox": "当前会话未选择沙箱。",
	"panel.duplicates": "发现重复文件",
	"panel.create": "创建沙箱",
	"panel.connect": "连接沙箱",
	"panel.list": "列出沙箱",
	"panel.info": "查询沙箱",
	"panel.pause": "暂停沙箱",
	"panel.resume": "恢复沙箱",
	"panel.renew": "续期沙箱",
	"panel.destroy": "销毁沙箱",
	"panel.run": "执行命令",
	"panel.read": "读取文件",
	"panel.write": "写入文件",
	"panel.upload": "上传工作区",
	"panel.other": "E2B 操作",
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
		timeoutAction: "timeoutAction",
		autoResume: "autoResume",
		apiKey: "apiKey"
	},
	custom: {
		apiUrl: "customApiUrl",
		domain: "customDomain",
		template: "customTemplate",
		timeoutMs: "customTimeoutMs",
		timeoutAction: "customTimeoutAction",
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
			...(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)(names.timeoutAction),
			parse: (text) => text === "kill" || text === "pause" ? {
				kind: "set",
				value: text
			} : void 0
		},
		{
			field: names.autoResume,
			format: (value) => typeof value === "boolean" ? String(value) : "",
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
				actions.edit(fields[provider][field], text);
				if (field === "timeoutAction" && text === "kill") actions.edit(fields[provider].autoResume, "false");
			},
			reset: (field) => {
				const names = fields[this.provider()];
				actions.resetField(names[field]);
				if (field === "timeoutAction") actions.resetField(names.autoResume);
			},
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
		const invalidOtherPolicy = (this.form.field(other.timeoutAction).text || "kill") === "kill" && this.form.field(other.autoResume).text === "true";
		const invalidOther = invalidOtherPolicy || provider === "custom" && mismatch || Object.values(other).some((name) => this.form.field(name).invalid);
		const apiUrl = this.form.field(names.apiUrl);
		const domain = this.form.field(names.domain);
		const invalidSecret = providers.some((profile) => {
			const key = this.form.field(fields[profile].apiKey).text;
			return key !== "" && (!key.trim() || this.secretRefs.get(profile) !== this.ref(profile) || !this.credentials[this.ref(profile)]?.writable);
		});
		const timeoutAction = this.form.field(names.timeoutAction);
		const autoResume = this.form.field(names.autoResume);
		const invalidLifecyclePolicy = (timeoutAction.text || "kill") === "kill" && autoResume.text === "true";
		return {
			...shell,
			provider,
			invalidOther,
			invalidLifecyclePolicy,
			invalid: shell.invalid || duplicateRef || invalidSecret || mismatch || invalidLifecyclePolicy || invalidOtherPolicy,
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
			timeoutAction,
			autoResume,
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
function action(value) {
	if (value !== "pause" && value !== "resume" && value !== "renew" && value !== "destroy") throw new TypeError("Invalid E2B panel action");
	return value;
}
function timeout(value) {
	if (value === void 0) return 0;
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new TypeError("Invalid E2B lifecycle timeout");
	return value;
}
function relativePath(value) {
	if (typeof value !== "string" || value.includes("\0") || value.includes("\\") || value.startsWith("/")) throw new TypeError("Invalid E2B workspace-relative path");
	if (value !== "" && value.split("/").some((part) => !part || part === "." || part === "..")) throw new TypeError("Invalid E2B workspace-relative path segments");
	return value;
}
function optionalVersion(value) {
	if (value === void 0) return void 0;
	if (typeof value !== "string" || !value) throw new TypeError("Invalid local workspace version");
	return value;
}
function fileBrowseResult(value) {
	const result = value;
	if (!result || ![
		"ok",
		"error",
		"stale"
	].includes(result.status) || typeof result.path !== "string" || !Array.isArray(result.entries)) throw new TypeError("Invalid E2B file browse result");
	for (const item of result.entries) if (!item || typeof item.name !== "string" || typeof item.path !== "string" || ![
		"file",
		"directory",
		"symlink",
		"other"
	].includes(item.kind) || !Number.isSafeInteger(item.size) || item.size < 0 || !Number.isSafeInteger(item.mode) || typeof item.permissions !== "string" || item.modifiedAt !== void 0 && typeof item.modifiedAt !== "string") throw new TypeError("Invalid E2B file entry");
	if (result.error !== void 0 && typeof result.error !== "string") throw new TypeError("Invalid E2B file error");
	return result;
}
function fileDownloadResult(value) {
	const result = value;
	if (!result || ![
		"downloaded",
		"conflict",
		"failed",
		"cancelled",
		"stale"
	].includes(result.status) || typeof result.sourcePath !== "string") throw new TypeError("Invalid E2B file download result");
	if (result.targetPath !== void 0 && typeof result.targetPath !== "string" || result.bytes !== void 0 && (!Number.isSafeInteger(result.bytes) || result.bytes < 0) || result.files !== void 0 && (!Number.isSafeInteger(result.files) || result.files < 0) || result.overwriteVersion !== void 0 && typeof result.overwriteVersion !== "string" || result.message !== void 0 && typeof result.message !== "string") throw new TypeError("Invalid E2B file download result fields");
	return result;
}
function panelResult(value) {
	if (value === "ok" || value === "stale" || value === "failed" || value === "busy" || value === "denied" || value === "rejected" || value === "offline") return value;
	throw new TypeError("Invalid E2B panel result");
}
function parameter(name, typeSymbol, parse = identifier, acceptsUndefined = false) {
	return {
		name,
		wire: name,
		source: "json",
		...acceptsUndefined ? { acceptsUndefined: true } : {},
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
	parameters: [parameter("sessionId", "SessionId")],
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
		parameter("sessionId", "SessionId"),
		parameter("sandboxId", "string"),
		parameter("selectionId", "string"),
		parameter("action", "PanelAction", action),
		parameter("timeoutMs", "number", timeout, true)
	],
	cancellation: { parameter: "signal" },
	result: {
		mode: "strict",
		typeSymbol: "PanelResult",
		create: () => ({ parse: panelResult }),
		decode: panelResult
	}
};
const browseFilesDescriptor = {
	id: PLUGIN_ID + "#e2bSandboxPanel/browseFiles",
	service: panelService,
	namespace: panelService,
	method: "browseFiles",
	invocation: { kind: "direct" },
	parameters: [
		parameter("sessionId", "SessionId"),
		parameter("sandboxId", "string"),
		parameter("selectionId", "string"),
		parameter("path", "string", relativePath)
	],
	cancellation: { parameter: "signal" },
	result: {
		mode: "strict",
		typeSymbol: "FileBrowseResult",
		create: () => ({ parse: fileBrowseResult }),
		decode: fileBrowseResult
	}
};
const downloadFileDescriptor = {
	id: PLUGIN_ID + "#e2bSandboxPanel/downloadFile",
	service: panelService,
	namespace: panelService,
	method: "downloadFile",
	invocation: { kind: "direct" },
	parameters: [
		parameter("sessionId", "SessionId"),
		parameter("sandboxId", "string"),
		parameter("selectionId", "string"),
		parameter("path", "string", relativePath),
		parameter("destinationPath", "string", relativePath),
		parameter("overwriteVersion", "string", optionalVersion, true)
	],
	cancellation: { parameter: "signal" },
	result: {
		mode: "strict",
		typeSymbol: "FileDownloadResult",
		create: () => ({ parse: fileDownloadResult }),
		decode: fileDownloadResult
	}
};
function changeRequest(value) {
	const request = value;
	if (!request || ![
		"mkdir",
		"rename",
		"delete",
		"upload"
	].includes(request.action) || typeof request.value !== "string" || !request.value) throw new TypeError("Invalid file change");
	relativePath(request.path);
	if (request.action === "upload") relativePath(request.value);
	if (request.action === "delete" && (!request.path || request.value !== "/home/user/workspace/" + request.path)) throw new TypeError("Invalid deletion confirmation");
	return request;
}
function selectedPaths(value) {
	if (!Array.isArray(value) || !value.length || value.length > 1e4 || new Set(value).size !== value.length || value.some((item) => !relativePath(item))) throw new TypeError("Invalid file selection");
	return value;
}
function comparison(value) {
	const result = value;
	if (!result || typeof result.scanId !== "string" || typeof result.workspace !== "string" || !Array.isArray(result.items) || result.error !== void 0 && typeof result.error !== "string") throw new TypeError("Invalid file comparison");
	for (const item of result.items) if (!item || !relativePath(item.path) || ![
		"new",
		"conflict",
		"same",
		"blocked"
	].includes(item.status) || item.message !== void 0 && typeof item.message !== "string" || item.difference !== void 0 && typeof item.difference !== "string") throw new TypeError("Invalid comparison item");
	return result;
}
function preview(value) {
	const result = value;
	if (result?.kind === "error" && typeof result.message === "string") return result;
	if (result?.kind === "text" && typeof result.content === "string") return result;
	if (result?.kind === "image" && typeof result.content === "string" && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/]+=*$/u.test(result.content)) return result;
	throw new TypeError("Invalid file preview");
}
function changeResult(value) {
	const result = value;
	if (!result || !["ok", "error"].includes(result.status) || typeof result.message !== "string") throw new TypeError("Invalid file result");
	return result;
}
function notice(value) {
	if (value !== "refresh" && value !== "disconnected") throw new TypeError("Invalid file event");
	return value;
}
function fileDescriptor(method, input, typeSymbol, parse) {
	return {
		id: PLUGIN_ID + "#e2bSandboxPanel/" + method,
		service: panelService,
		namespace: panelService,
		method,
		invocation: { kind: "direct" },
		...method === "watchFiles" ? { mode: "stream" } : {},
		parameters: [...browseFilesDescriptor.parameters.slice(0, 3), input],
		cancellation: { parameter: "signal" },
		result: {
			mode: "strict",
			typeSymbol,
			create: () => ({ parse }),
			decode: parse
		}
	};
}
const panelDescriptors = [
	panelDescriptor,
	manageDescriptor,
	browseFilesDescriptor,
	downloadFileDescriptor,
	fileDescriptor("watchFiles", parameter("path", "string", relativePath), "FileNotice", notice),
	fileDescriptor("previewFile", parameter("path", "string", relativePath), "FilePreview", preview),
	fileDescriptor("changeFile", parameter("change", "FileChange", changeRequest), "ChangeResult", changeResult),
	fileDescriptor("compareFiles", parameter("paths", "string[]", selectedPaths), "Comparison", comparison)
];
// src/client/panel-projection.ts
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
function renewalEstimate(minutesText, endAt, now = Date.now()) {
	const minutes = Number(minutesText);
	const timeoutMs = minutes * 6e4;
	const estimatedEnd = now + timeoutMs;
	const currentExpiry = Date.parse(endAt);
	const expiryUnknown = !Number.isFinite(currentExpiry);
	const valid = Number.isSafeInteger(minutes) && minutes >= 1 && Number.isSafeInteger(timeoutMs) && Number.isFinite(new Date(estimatedEnd).getTime());
	const shortening = valid && !expiryUnknown && estimatedEnd < currentExpiry;
	return {
		timeoutMs,
		estimatedEnd,
		currentExpiry,
		valid,
		shortening,
		confirmationRequired: valid && (expiryUnknown || shortening),
		expiryUnknown
	};
}
const TOOL_LABELS = {
	e2b_create_sandbox: "panel.create",
	e2b_connect_sandbox: "panel.connect",
	e2b_list_sandboxes: "panel.list",
	e2b_get_sandbox_info: "panel.info",
	e2b_pause_sandbox: "panel.pause",
	e2b_resume_sandbox: "panel.resume",
	e2b_renew_sandbox: "panel.renew",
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
	const state = t(sandbox?.state === "running" ? "panel.running" : sandbox?.state === "paused" ? "panel.paused" : "panel.unknown");
	const statusText = activity ? t(STATUS_LABELS[activity.status]) : state;
	const description = [];
	if (sandbox) {
		if (state !== statusText) description.push(state);
		description.push(t(sandbox.provider === "aliyun" ? "aliyun" : "custom"));
		if (sandbox.region) description.push(t("panel.region") + ": " + sandbox.region);
		if (sandbox.templateId) description.push(t("template") + ": " + sandbox.templateId);
		if (sandbox.state === "paused") description.push(t("panel.pausedStorage"), t("panel.autoResumeHint"));
		const expiry = new Date(sandbox.endAt);
		if (Number.isFinite(expiry.getTime())) {
			const local = expiry.toLocaleString(locale, {
				dateStyle: "short",
				timeStyle: "medium",
				hourCycle: "h23"
			});
			description.push(t("panel.endAt") + ": " + local);
		}
	}
	let label = state;
	if (activity) {
		label = panelToolLabel(activity.tool, t);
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
	const operationDuration = activity?.endedAt === void 0 ? void 0 : Math.max(0, activity.endedAt - activity.startedAt);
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
			usage: operationDuration === void 0 ? void 0 : { durationMs: operationDuration }
		}
	}];
}
// src/client/file-compare.tsx
function ComparisonView({ scan, sandboxId, t, confirm, cancel }) {
	const [chosen, setChosen] = (0, react.useState)(() => scan.items.filter((item) => item.status === "new").map((item) => item.path));
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: {
			display: "grid",
			gap: 8
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("file.return") }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: [
				sandboxId,
				" → ",
				scan.workspace
			] }),
			scan.items.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
					style: {
						display: "flex",
						alignItems: "baseline",
						gap: 5
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: chosen.includes(item.path),
							disabled: item.status === "blocked" || item.status === "same",
							onChange: (event) => setChosen(event.target.checked ? [...chosen, item.path] : chosen.filter((path) => path !== item.path))
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
							style: { flex: 1 },
							children: item.path
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t(`file.${item.status}`) })
					]
				}),
				item.status === "conflict" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: { paddingLeft: 22 },
					children: [chosen.includes(item.path) ? t("file.overwrite") : t("file.skip"), item.difference && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("file.diff") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
						style: {
							whiteSpace: "pre-wrap",
							maxHeight: 180,
							overflow: "auto"
						},
						children: item.difference
					})] })]
				}),
				item.message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: item.message
				})
			] }, item.path)),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					flexWrap: "wrap",
					gap: 6
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					disabled: !chosen.length,
					onClick: () => confirm(chosen),
					children: [
						t("file.confirm"),
						" (",
						chosen.length,
						")"
					]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					variant: "outline",
					onClick: cancel,
					children: t("panel.cancel")
				})]
			})
		]
	});
}
// src/client/file-directory.ts
function useDirectory(api, ids, path, t, enabled) {
	const [listing, setListing] = (0, react.useState)();
	const [disconnected, setDisconnected] = (0, react.useState)(false);
	const [revision, setRevision] = (0, react.useState)(0);
	const [session, sandbox, selection] = ids;
	const active = (0, react.useRef)(void 0);
	(0, react.useEffect)(() => {
		if (!enabled) return;
		const watcher = new AbortController();
		setDisconnected(false);
		setListing(void 0);
		async function reload() {
			active.current?.abort();
			const controller = new AbortController();
			active.current = controller;
			try {
				const response = await api.browseFiles(...ids, path, controller.signal);
				if (!response.ok) throw new Error();
				if (!controller.signal.aborted) setListing(response.value);
			} catch {
				if (!controller.signal.aborted) setListing({
					status: "error",
					error: t("file.interrupted"),
					path,
					entries: []
				});
			}
		}
		async function watch() {
			try {
				for await (const notice of api.watchFiles(...ids, path, watcher.signal)) {
					if (watcher.signal.aborted || notice === "disconnected") break;
					await reload();
				}
			} catch {}
			if (!watcher.signal.aborted) setDisconnected(true);
		}
		reload();
		watch();
		return () => {
			watcher.abort();
			active.current?.abort();
		};
	}, [
		session,
		sandbox,
		selection,
		path,
		revision,
		enabled
	]);
	return {
		listing: listing?.path === path ? listing : void 0,
		disconnected,
		refresh: () => setRevision((value) => value + 1)
	};
}
// src/client/files-panel.tsx
const row = {
	display: "flex",
	flexWrap: "wrap",
	alignItems: "center",
	gap: 6
};
const grid = {
	display: "grid",
	gap: 8,
	minWidth: 0
};
const root = "/home/user/workspace/";
function FilesPanel({ state, ...props }) {
	const [open, setOpen] = (0, react.useState)(false);
	const { t } = props;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: {
			...grid,
			borderTop: "1px solid var(--dsw-alias-line-secondary)",
			paddingTop: 8
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: row,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled: !open && state !== "running",
					onClick: () => setOpen(!open),
					children: open ? t("file.close") : t("panel.files")
				}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
					t("panel.files"),
					" · ",
					props.ids[1]
				] })]
			}),
			state !== "running" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "status",
				children: t("panel.fileUnavailable")
			}),
			open && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileBrowser, {
				...props,
				enabled: state === "running"
			})
		]
	});
}
function FileBrowser({ ids, api, t, enabled }) {
	const [path, setPath] = (0, react.useState)("");
	const { listing, refresh, disconnected } = useDirectory(api, ids, path, t, enabled);
	const [selected, setSelected] = (0, react.useState)([]);
	const [action, setAction] = (0, react.useState)();
	const [input, setInput] = (0, react.useState)("");
	const [target, setTarget] = (0, react.useState)("");
	const [version, setVersion] = (0, react.useState)();
	const [preview, setPreview] = (0, react.useState)();
	const [scan, setScan] = (0, react.useState)();
	const [message, setMessage] = (0, react.useState)("");
	const [results, setResults] = (0, react.useState)([]);
	const [progress, setProgress] = (0, react.useState)();
	const request = (0, react.useRef)(void 0);
	const entries = listing?.status === "ok" ? listing.entries : [];
	const single = selected.length === 1 ? entries.find((item) => item.path === selected[0]) : void 0;
	const regular = single?.kind === "file" || single?.kind === "directory";
	const busy = !!progress;
	const parent = path.split("/").slice(0, -1).join("/");
	(0, react.useEffect)(() => {
		if (!enabled) {
			setScan(void 0);
			setVersion(void 0);
			setPreview(void 0);
			setAction(void 0);
		}
		return () => request.current?.abort();
	}, [enabled]);
	function reset() {
		setVersion(void 0);
		setMessage("");
		setResults([]);
		setAction(void 0);
		setPreview(void 0);
		setScan(void 0);
	}
	function navigate(directory) {
		reset();
		setSelected([]);
		setPath(directory);
		if (path === directory) refresh();
	}
	function choose(paths) {
		reset();
		setSelected(paths);
		const item = paths.length === 1 ? entries.find((entry) => entry.path === paths[0]) : void 0;
		setTarget(item?.kind === "directory" ? item.name + ".tar.gz" : item?.path ?? "");
	}
	async function run(task) {
		if (!enabled || request.current) return;
		const controller = new AbortController();
		request.current = controller;
		setMessage("");
		setResults([]);
		setProgress({
			done: 0,
			total: 1
		});
		try {
			await task(controller.signal);
		} catch (error) {
			setMessage(controller.signal.aborted ? t("file.interrupted") : error instanceof Error ? error.message : t("panel.failed"));
		} finally {
			request.current = void 0;
			setProgress(void 0);
		}
	}
	function begin(next) {
		reset();
		setInput(next === "rename" ? single?.name ?? "" : "");
		setAction(next);
	}
	async function applyChange(signal) {
		if (!action) return;
		const source = action === "delete" || action === "rename" ? single?.path : path;
		if (source === void 0) throw new Error(t("panel.stale"));
		const result = await api.changeFile(...ids, {
			action,
			path: source,
			value: action === "delete" ? root + source : input
		}, signal);
		if (!result.ok) throw new Error(t("file.interrupted"));
		if (result.value.status === "error") throw new Error(result.value.message);
		navigate(path);
		setMessage(t("panel.done") + " · " + result.value.message);
	}
	async function showPreview(signal) {
		if (!single) return;
		reset();
		const result = await api.previewFile(...ids, single.path, signal);
		if (!result.ok) throw new Error(t("file.unavailable"));
		signal.throwIfAborted();
		setPreview(result.value);
	}
	async function compare(signal) {
		reset();
		const result = await api.compareFiles(...ids, selected, signal);
		if (!result.ok) throw new Error(t("file.interrupted"));
		if (result.value.error) throw new Error(result.value.error);
		signal.throwIfAborted();
		setScan(result.value);
	}
	async function transfer(paths, signal, comparison) {
		const completed = [];
		setScan(void 0);
		setVersion(void 0);
		setProgress({
			done: 0,
			total: paths.length
		});
		for (const [index, source] of paths.entries()) {
			const item = entries.find((entry) => entry.path === source);
			const destination = comparison ? source : paths.length === 1 ? target : downloadTarget(item, source);
			try {
				signal.throwIfAborted();
				const response = await api.downloadFile(...ids, source, destination, comparison?.scanId ?? version, signal);
				if (!response.ok) throw new Error(t("file.unknown"));
				const value = response.value;
				if (value.status === "conflict" && !comparison && paths.length === 1) {
					signal.throwIfAborted();
					setTarget(value.targetPath ?? destination);
					setVersion(value.overwriteVersion);
					setMessage(t("panel.fileConflict") + " " + destination);
					return;
				}
				if (value.status !== "downloaded") throw new Error(value.message ?? t("panel.failed"));
				completed.push(t("panel.done") + " · " + source + " → " + value.targetPath + " (" + value.bytes + " B)");
				setProgress({
					done: index + 1,
					total: paths.length
				});
				setResults([...completed]);
			} catch (error) {
				setResults([...completed, ...paths.slice(index).map((name) => t("file.unfinished") + " · " + name)]);
				setMessage(signal.aborted ? t("panel.fileCancelled") : error instanceof Error ? error.message : t("file.unknown"));
				return;
			}
		}
	}
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: grid,
		children: [
			enabled && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: [root, path] }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: row,
					children: [
						path && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => navigate(parent),
							children: t("panel.fileBack")
						}),
						["upload", "mkdir"].map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => begin(name),
							children: t(name === "upload" ? "file.upload" : "file.mkdir")
						}, name)),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: busy,
							onClick: () => navigate(path),
							children: t("panel.fileRefresh")
						})
					]
				}),
				disconnected && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t("file.disconnected")
				}),
				!listing && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "status",
					children: t("panel.fileLoading")
				}),
				listing && listing.status !== "ok" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "alert",
					children: listing.error ?? t("panel.stale")
				}),
				listing?.status === "ok" && !entries.length && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: t("panel.fileEmpty") }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: {
						maxHeight: 270,
						overflowY: "auto"
					},
					children: entries.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							...row,
							paddingBlock: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								"aria-label": entry.path,
								checked: selected.includes(entry.path),
								disabled: busy,
								onChange: (event) => choose(event.target.checked ? [...selected, entry.path] : selected.filter((key) => key !== entry.path))
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								disabled: busy,
								onClick: () => entry.kind === "directory" ? navigate(entry.path) : choose([entry.path]),
								style: {
									flex: 1,
									minWidth: 80,
									textAlign: "left",
									border: 0,
									background: "transparent",
									color: "inherit",
									cursor: "pointer",
									overflowWrap: "anywhere"
								},
								children: [entry.kind === "directory" ? "▸ " : entry.kind === "symlink" ? "↪ " : "", entry.name]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: entry.kind === "file" ? entry.size + " B" : entry.kind === "symlink" ? t("panel.fileSymlink") : "—" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: entry.modifiedAt && new Date(entry.modifiedAt).toLocaleString() })
						]
					}, entry.path))
				}),
				selected.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
						t("file.selected"),
						" ",
						selected.length,
						" · ",
						selected.join(", ")
					] }),
					single && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
						single.permissions,
						" · ",
						single.size,
						" B · ",
						single.modifiedAt ?? "—"
					] }),
					!action && !scan && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [regular && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: grid,
						children: [t("panel.fileTarget"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							value: target,
							disabled: busy,
							onChange: (event) => {
								setTarget(event.target.value);
								setVersion(void 0);
								setMessage("");
							}
						})]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: row,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								disabled: busy || single?.kind !== "file",
								onClick: () => void run(showPreview),
								children: t("file.preview")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								disabled: busy || selected.length === 1 && (!regular || !target),
								onClick: () => void run((signal) => transfer(selected, signal)),
								children: version ? t("file.overwrite") : t("file.download")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								disabled: busy,
								onClick: () => void run(compare),
								children: results.length ? t("file.compare") : t("file.return")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								disabled: busy || !regular,
								onClick: () => begin("rename"),
								children: t("file.rename")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								disabled: busy || !regular,
								onClick: () => begin("delete"),
								children: t("file.delete")
							})
						]
					})] })
				] }),
				action && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: grid,
					children: [action === "delete" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						role: "alert",
						children: [
							t("file.deleteWarning"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: [root, selected[0]] })
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: grid,
						children: [t(action === "upload" ? "file.selectPath" : "file.name"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							id: "e2b-file-action",
							disabled: busy,
							value: input,
							onChange: (event) => setInput(event.target.value)
						})]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: row,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							disabled: busy || (action === "delete" ? !regular : !input),
							onClick: () => void run(applyChange),
							children: action === "delete" ? t("file.confirmDelete") : t("file.write")
						}), !busy && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							onClick: reset,
							children: t("panel.cancel")
						})]
					})]
				}),
				preview?.kind === "text" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					style: {
						overflow: "auto",
						maxHeight: 260,
						whiteSpace: "pre-wrap"
					},
					children: preview.content || t("file.empty")
				}),
				preview?.kind === "image" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
					style: {
						maxWidth: "100%",
						maxHeight: 320
					},
					src: preview.content,
					alt: selected[0]
				}),
				preview?.kind === "error" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "alert",
					children: preview.message
				}),
				scan && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ComparisonView, {
					scan,
					sandboxId: ids[1],
					t,
					cancel: reset,
					confirm: (paths) => void run((signal) => transfer(paths, signal, scan))
				}, scan.scanId)
			] }),
			progress && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: row,
				role: "status",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("progress", {
						max: progress.total,
						value: progress.done
					}),
					" ",
					t("file.working"),
					" ",
					progress.done,
					"/",
					progress.total,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						variant: "outline",
						onClick: () => request.current?.abort(),
						children: t("panel.cancel")
					})
				]
			}),
			message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "status",
				children: message
			}),
			results.map((result) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: result }, result))
		]
	});
}
function downloadTarget(item, source) {
	return item?.kind === "directory" ? item.name + ".tar.gz" : source;
}
// src/client/panel-details.tsx
function SandboxStatus({ panelSessionId, usePanel, status }) {
	const state = usePanel(panelSessionId, (frame) => frame?.sandbox?.state) ?? status;
	if (state === "running") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, {
		state: "ongoing",
		size: 14
	});
	if (state === "paused") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconPauseOutlineRegular, { size: 14 });
	if (state === "unknown") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, { state: "warning" });
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, { state: state === "done" ? "done" : state === "failed" ? "error" : "idle" });
}
function SandboxDetails({ panelSessionId, usePanel, manage, browseFiles, downloadFile, watchFiles, previewFile, changeFile, compareFiles, t }) {
	const frame = usePanel(panelSessionId);
	const sandbox = frame?.sandbox;
	const ticking = sandbox?.state === "running" || frame?.activities.some((item) => item.status === "running");
	const [, tick] = (0, react.useState)(0);
	(0, react.useEffect)(() => {
		if (!ticking) return;
		const timer = setInterval(() => tick((value) => value + 1), 1e3);
		return () => clearInterval(timer);
	}, [ticking]);
	if (!frame || frame.sessionId !== panelSessionId) return null;
	if (!sandbox) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		role: "status",
		style: { padding: "4px 6px 8px 30px" },
		children: t("panel.noSelectedSandbox")
	});
	const now = Date.now();
	const selectionId = sandbox.selectionId;
	const current = frame.activities.filter((item) => item.status === "running" && item.sandboxId === sandbox.sandboxId);
	const expiry = Date.parse(sandbox.endAt);
	const rows = [
		["ID", sandbox.sandboxId],
		[t("provider"), t(sandbox.provider === "aliyun" ? "aliyun" : "custom")],
		[t("panel.region"), sandbox.region],
		[t("template"), sandbox.templateId],
		[t("panel.status"), t(sandbox.state === "running" ? "panel.running" : sandbox.state === "paused" ? "panel.paused" : "panel.unknown")],
		[t("panel.remaining"), sandbox.state === "running" ? duration(expiry - now, t) : "—"]
	];
	if (Number.isFinite(expiry)) rows.push([t("panel.endAt"), new Date(expiry).toLocaleString()]);
	if (sandbox.state === "unknown" && sandbox.lastState) rows.push([t("panel.lastState"), t(sandbox.lastState === "running" ? "panel.running" : "panel.paused")]);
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
			sandbox.state === "paused" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("panel.pausedStorage") }),
			sandbox.state === "paused" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("panel.autoResumeHint") }),
			current.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [t("panel.current"), current.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				item.tool === "e2b_run_command" && item.commandPreview ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: ["$ ", item.commandPreview] }) : panelToolLabel(item.tool, t),
				" · ",
				duration(now - item.startedAt, t)
			] }, item.id))] }),
			selectionId && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Controls, {
				t,
				state: sandbox.state,
				endAt: sandbox.endAt,
				id: sandbox.sandboxId,
				run: (action, timeoutMs, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, timeoutMs, signal)
			}, selectionId),
			selectionId && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FilesPanel, {
				ids: [
					frame.sessionId,
					sandbox.sandboxId,
					selectionId
				],
				state: sandbox.state,
				t,
				api: {
					browseFiles,
					downloadFile,
					watchFiles,
					previewFile,
					changeFile,
					compareFiles
				}
			}, frame.sessionId + selectionId)
		]
	});
}
function Controls({ run, state, endAt, t, id }) {
	const lock = (0, react.useRef)(false);
	const [confirmDestroy, setConfirmDestroy] = (0, react.useState)(false);
	const [confirmShortening, setConfirmShortening] = (0, react.useState)(false);
	const [renewOpen, setRenewOpen] = (0, react.useState)(false);
	const [durationChoice, setDurationChoice] = (0, react.useState)("30");
	const [customMinutes, setCustomMinutes] = (0, react.useState)("30");
	const [pending, setPending] = (0, react.useState)();
	const [message, setMessage] = (0, react.useState)();
	const lastConfirmedState = (0, react.useRef)(state);
	(0, react.useEffect)(() => {
		if (state === "running" && lastConfirmedState.current === "paused") setMessage("panel.resumed");
		if (state === "running" || state === "paused") lastConfirmedState.current = state;
	}, [state]);
	const estimate = renewalEstimate(durationChoice === "custom" ? customMinutes : durationChoice, endAt);
	async function submit(action, timeoutMs = 0) {
		if (lock.current) return;
		lock.current = true;
		let completed = false;
		setPending(action);
		setMessage(void 0);
		try {
			const result = await run(action, timeoutMs, AbortSignal.timeout(35e3));
			if (!result.ok) {
				const error = result.error;
				setMessage(error?.code === "remote-access/denied" ? "panel.manageDenied" : "panel.manageOffline");
			} else if (result.value === "failed") setMessage("panel.manageFailed");
			else if (result.value === "busy") setMessage("panel.busy");
			else if (result.value === "stale") setMessage("panel.stale");
			else if (result.value === "denied") setMessage("panel.manageDenied");
			else if (result.value === "rejected") setMessage("panel.manageRejected");
			else if (result.value === "offline") setMessage("panel.manageOffline");
			else if (action === "renew") {
				setMessage("panel.renewed");
				completed = true;
			}
		} catch (error) {
			const code = error?.code;
			setMessage(code === "remote-access/denied" ? "panel.manageDenied" : "panel.manageOffline");
		} finally {
			lock.current = false;
			setPending(void 0);
			if (action === "destroy") setConfirmDestroy(false);
			if (action === "renew" && completed) {
				setRenewOpen(false);
				setConfirmShortening(false);
			}
		}
	}
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		confirmDestroy && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			role: "alert",
			children: [
				t("panel.destroyWarning"),
				" ",
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: id })
			]
		}),
		renewOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			role: "group",
			"aria-label": t("panel.renewTitle"),
			style: {
				display: "grid",
				gap: 6
			},
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
					t("panel.renewTitle"),
					" · ",
					id
				] }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
					t("panel.remaining"),
					": ",
					duration(Date.parse(endAt) - Date.now(), t)
				] }),
				Number.isFinite(estimate.currentExpiry) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
					t("panel.endAt"),
					": ",
					new Date(estimate.currentExpiry).toLocaleString()
				] }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
					htmlFor: "e2b-renew-minutes",
					children: t("panel.renewForMinutes")
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
					id: "e2b-renew-minutes",
					value: durationChoice,
					disabled: !!pending,
					onChange: (event) => {
						setDurationChoice(event.target.value);
						setConfirmShortening(false);
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
							value: "10",
							children: ["10 ", t("panel.minute")]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
							value: "30",
							children: ["30 ", t("panel.minute")]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
							value: "60",
							children: ["1 ", t("panel.hour")]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
							value: "1440",
							children: ["1 ", t("panel.day")]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
							value: "custom",
							children: t("panel.renewCustomMinutes")
						})
					]
				}),
				durationChoice === "custom" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
					htmlFor: "e2b-renew-custom",
					children: t("panel.renewCustomMinutes")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
					id: "e2b-renew-custom",
					type: "number",
					min: "1",
					step: "1",
					value: customMinutes,
					disabled: !!pending,
					onChange: (event) => {
						setCustomMinutes(event.target.value);
						setConfirmShortening(false);
					}
				})] }),
				estimate.valid && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
					t("panel.renewEstimated"),
					": ",
					new Date(estimate.estimatedEnd).toLocaleString()
				] }),
				estimate.shortening && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					role: "alert",
					children: [
						t("panel.renewShortens"),
						" ",
						duration(estimate.currentExpiry - Date.now(), t),
						" → ",
						duration(estimate.timeoutMs, t)
					]
				}),
				estimate.expiryUnknown && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: "alert",
					children: t("panel.renewExpiryUnknown")
				})
			]
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: {
				display: "flex",
				gap: 6,
				flexWrap: "wrap"
			},
			children: [
				state === "running" && !confirmDestroy && !renewOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled: !!pending,
					onClick: () => void submit("pause"),
					children: t(pending === "pause" ? "panel.pausing" : "panel.pauseButton")
				}),
				state === "paused" && !confirmDestroy && !renewOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled: !!pending,
					onClick: () => void submit("resume"),
					children: t(pending === "resume" ? "panel.resuming" : "panel.resumeButton")
				}),
				(state === "running" || state === "paused") && !confirmDestroy && !renewOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled: !!pending,
					onClick: () => setRenewOpen(true),
					children: t("panel.renewButton")
				}),
				renewOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					disabled: !!pending || !estimate.valid || state === "unknown",
					onClick: () => {
						if (estimate.confirmationRequired && !confirmShortening) setConfirmShortening(true);
						else submit("renew", estimate.timeoutMs);
					},
					children: t(pending === "renew" ? "panel.renewing" : estimate.confirmationRequired && confirmShortening ? "panel.confirmShorten" : "panel.renewConfirm")
				}),
				renewOpen && estimate.shortening && !pending && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					onClick: () => {
						setRenewOpen(false);
						setConfirmShortening(false);
					},
					children: t("panel.keepCurrent")
				}),
				(confirmDestroy || renewOpen) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled: !!pending,
					onClick: () => {
						setConfirmDestroy(false);
						setRenewOpen(false);
						setConfirmShortening(false);
					},
					children: t("panel.cancel")
				}),
				!renewOpen && state !== "unknown" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					variant: "outline",
					size: "sm",
					disabled: !!pending,
					style: { color: "var(--dsw-alias-state-error-primary)" },
					onClick: () => confirmDestroy ? void submit("destroy") : setConfirmDestroy(true),
					children: t(pending === "destroy" ? "panel.destroying" : confirmDestroy ? "panel.confirmDestroy" : "panel.destroyButton")
				})
			]
		}),
		message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			role: "status",
			children: t(message)
		})
	] });
}
// src/client/session-panel.ts
function PanelActivityIcon() {
	return (0, react.createElement)(_deepseek_ai_dsh_client_ui_primitives_client.IconTerminalOutlineRegular, { size: 16 });
}
/** Register the E2B activity group and its Session Island icon. */
function registerPanel(ctx, observe) {
	const t = ctx.locale.bind("settings.e2bSandbox");
	const sources = /* @__PURE__ */ new Map();
	const inject = (id) => ({
		keyedHooks: { panel: (key) => sources.get(key) },
		panelSessionId: id,
		manage: (...args) => ctx.remote.e2bSandboxPanel.manage(...args),
		watchFiles: (...args) => ctx.remote.e2bSandboxPanel.watchFiles(...args),
		previewFile: (...args) => ctx.remote.e2bSandboxPanel.previewFile(...args),
		changeFile: (...args) => ctx.remote.e2bSandboxPanel.changeFile(...args),
		compareFiles: (...args) => ctx.remote.e2bSandboxPanel.compareFiles(...args),
		browseFiles: (...args) => ctx.remote.e2bSandboxPanel.browseFiles(...args),
		downloadFile: (...args) => ctx.remote.e2bSandboxPanel.downloadFile(...args)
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
			descriptors: panelDescriptors
		});
		scope.inject(["remote.e2bSandboxPanel"], (client) => {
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