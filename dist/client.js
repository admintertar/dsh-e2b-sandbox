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
// src/client/locales.ts
const en = {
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
	save: "Save",
	saving: "Saving…",
	saveFailed: "The settings were not accepted. Review them and retry.",
	readOnly: "This deployment stores settings read-only.",
	unavailable: "The Host plugin is not loaded.",
	invalidEndpoint: "Enter an HTTP(S) API URL and a hostname-only sandbox domain.",
	invalidTimeout: "Enter a positive integer of at least 1000.",
	"panel.ptyConnected": "Connected",
	"panel.ptyDisconnected": "Disconnected",
	"panel.ptyRelease": "Return control",
	"panel.ptyTakeControl": "Take control",
	"panel.ptyClose": "Close terminal",
	"panel.ptyInput": "PTY input",
	"panel.ptyInputHint": "Type or paste input",
	"panel.ptyReadOnly": "Read-only observation",
	"panel.ptyUserControl": "You control input",
	"panel.ptyAgentControl": "Agent controls input",
	"panel.ptyEmpty": "No terminals. Open a terminal to start an interactive shell.",
	"panel.ptyOpenFailed": "Could not open a terminal.",
	"panel.ptyControlDenied": "Input control is already held or unavailable.",
	"panel.ptyControlStale": "Input control expired. Request control again."
};
const zh = {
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
	save: "保存",
	saving: "保存中…",
	saveFailed: "设置未被接受，请检查后重试。",
	readOnly: "此部署的设置为只读。",
	unavailable: "Host 插件尚未加载。",
	invalidEndpoint: "请输入 HTTP(S) API URL 和只包含主机名的 Sandbox 域名。",
	invalidTimeout: "请输入不小于 1000 的正整数。",
	"panel.ptyConnected": "已连接",
	"panel.ptyDisconnected": "已断开",
	"panel.ptyRelease": "交还控制",
	"panel.ptyTakeControl": "申请接管",
	"panel.ptyClose": "关闭终端",
	"panel.ptyInput": "PTY 输入",
	"panel.ptyInputHint": "输入或粘贴内容",
	"panel.ptyReadOnly": "只读观察",
	"panel.ptyUserControl": "当前由你控制输入",
	"panel.ptyAgentControl": "当前由 Agent 控制输入",
	"panel.ptyEmpty": "暂无终端。打开终端后启动交互 Shell。",
	"panel.ptyOpenFailed": "无法打开终端。",
	"panel.ptyControlDenied": "输入控制已被占用或不可用。",
	"panel.ptyControlStale": "输入控制已失效，请重新申请接管。"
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
function identifier$1(value) {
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
function parameter$1(name, typeSymbol, parse = identifier$1) {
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
	identifier$1(frame.sessionId);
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
	identifier$1(frame?.sessionId);
	identifier$1(frame.sandboxId);
	identifier$1(frame.selectionId);
	if (!Array.isArray(frame.commands)) throw new TypeError("Invalid command output");
	for (const command of frame.commands) {
		identifier$1(command.id);
		identifier$1(command.callId);
		if (!Array.isArray(command.chunks) || command.chunks.some((chunk) => !Number.isSafeInteger(chunk.sequence) || typeof chunk.text !== "string" || chunk.stream !== "stdout" && chunk.stream !== "stderr")) throw new TypeError("Invalid command chunk");
	}
	return frame;
}
const target$1 = [
	parameter$1("sessionId", "SessionId"),
	parameter$1("sandboxId", "string"),
	parameter$1("selectionId", "string")
];
const panelDescriptors = [
	panelDescriptor,
	manageDescriptor,
	{
		...panelDescriptor,
		id: PLUGIN_ID + "#e2bSandboxPanel/output",
		method: "output",
		parameters: target$1,
		result: {
			mode: "strict",
			typeSymbol: "CommandSnapshot",
			create: () => ({ parse: parseOutput })
		}
	},
	{
		...manageDescriptor,
		id: PLUGIN_ID + "#e2bSandboxPanel/stop",
		method: "stop",
		parameters: [...target$1, parameter$1("id", "string")]
	}
];
// src/pty-wire.ts
const ptyService = "e2bSandboxPty";
function identifier(value, label) {
	if (typeof value !== "string" || !value.trim()) throw new TypeError("Missing PTY " + label);
	return value;
}
function integer(value, label, minimum = 0) {
	if (!Number.isSafeInteger(value) || value < minimum) throw new TypeError("Invalid PTY " + label);
	return value;
}
function encodeBytes(data) {
	if (!(data instanceof Uint8Array)) throw new TypeError("PTY data must be bytes");
	return Buffer.from(data).toString("base64");
}
function decodeBytes(value) {
	if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new TypeError("Invalid PTY byte stream");
	return new Uint8Array(Buffer.from(value, "base64"));
}
function encodeSnapshot(snapshot) {
	return {
		...snapshot,
		controller: snapshot.controller
	};
}
function decodeSnapshot(value) {
	const frame = value;
	identifier(frame?.sessionId, "session");
	identifier(frame?.sandboxId, "sandbox");
	identifier(frame?.ptyId, "id");
	integer(frame.pid, "pid");
	integer(frame.cols, "columns", 1);
	integer(frame.rows, "rows", 1);
	integer(frame.sequence, "sequence");
	if (![
		"connecting",
		"running",
		"disconnected",
		"exited",
		"closed",
		"invalid"
	].includes(String(frame.state))) throw new TypeError("Invalid PTY state");
	if (![
		"agent",
		"user",
		"none"
	].includes(String(frame.controller))) throw new TypeError("Invalid PTY controller");
	if (typeof frame.connected !== "boolean" || typeof frame.createdAt !== "string" || typeof frame.updatedAt !== "string") throw new TypeError("Invalid PTY snapshot");
	if (frame.cwd !== void 0 && typeof frame.cwd !== "string") throw new TypeError("Invalid PTY cwd");
	return frame;
}
function encodeFrame(frame) {
	return frame.type === "data" ? {
		type: "data",
		sequence: integer(frame.sequence, "sequence"),
		data: encodeBytes(frame.data)
	} : {
		type: "state",
		snapshot: encodeSnapshot(frame.snapshot)
	};
}
function decodeFrame(value) {
	const frame = value;
	if (frame?.type === "data") return {
		type: "data",
		sequence: integer(frame.sequence, "sequence", 1),
		data: decodeBytes(frame.data)
	};
	if (frame?.type === "state") return {
		type: "state",
		snapshot: decodeSnapshot(frame.snapshot)
	};
	throw new TypeError("Invalid PTY frame");
}
function target(sessionId, sandboxId, ptyId) {
	return {
		sessionId: identifier(sessionId, "session"),
		sandboxId: identifier(sandboxId, "sandbox"),
		ptyId: identifier(ptyId, "id")
	};
}
function lease(value) {
	const input = value;
	return {
		...target(input?.sessionId, input?.sandboxId, input?.ptyId),
		source: identifier(input?.source, "control source"),
		token: identifier(input?.token, "control lease"),
		generation: integer(input?.generation, "control generation")
	};
}
function parameter(name, typeSymbol, parse = (value) => identifier(value, name)) {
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
const stringParameter = (name) => parameter(name, "string");
const snapshot = (value) => decodeSnapshot(value);
const snapshots = (value) => {
	if (!Array.isArray(value)) throw new TypeError("Invalid PTY snapshots");
	return value.map(snapshot);
};
const openOptions = (value) => {
	const input = value;
	const cols = integer(input?.cols, "columns", 1), rows = integer(input?.rows, "rows", 1);
	if (input?.ptyId !== void 0) identifier(input.ptyId, "id");
	if (input?.cwd !== void 0 && typeof input.cwd !== "string") throw new TypeError("Invalid PTY cwd");
	return {
		...input,
		cols,
		rows
	};
};
const result = (value) => {
	if (![
		"ok",
		"stale",
		"failed",
		"busy",
		"denied",
		"network",
		"not-found",
		"invalid"
	].includes(String(value))) throw new TypeError("Invalid PTY result");
	return value;
};
const control = (value) => lease(value);
const source = (value) => value === "agent" || value === "user" ? value : (() => {
	throw new TypeError("Invalid PTY source");
})();
const selection = [...[stringParameter("sessionId"), stringParameter("sandboxId")], stringParameter("selectionId")];
const ptyTarget = [...selection, stringParameter("ptyId")];
const descriptor = (id, method, parameters, output, mode) => ({
	id: "dsh-e2b-sandbox#" + id,
	service: ptyService,
	namespace: ptyService,
	method,
	mode,
	invocation: { kind: "direct" },
	parameters,
	cancellation: { parameter: "signal" },
	result: output
});
const snapshotResult = {
	mode: "strict",
	typeSymbol: "PtySnapshot",
	create: () => ({ parse: snapshot })
};
const snapshotsResult = {
	mode: "strict",
	typeSymbol: "PtySnapshots",
	create: () => ({ parse: snapshots })
};
const resultResult = {
	mode: "strict",
	typeSymbol: "PtyResult",
	create: () => ({ parse: result }),
	decode: result
};
const leaseResult = {
	mode: "strict",
	typeSymbol: "PtyControlLease",
	create: () => ({ parse: control })
};
const frameResult = {
	mode: "strict",
	typeSymbol: "PtyFrame",
	create: () => ({ parse: (value) => encodeFrame(decodeFrame(value)) })
};
const ptyDescriptors = [
	descriptor("list", "list", selection, snapshotsResult),
	descriptor("open", "open", [...selection, parameter("options", "PtyOpenOptions", openOptions)], snapshotResult),
	descriptor("reconnect", "reconnect", ptyTarget, snapshotResult),
	descriptor("watch", "watch", [
		stringParameter("sessionId"),
		stringParameter("sandboxId"),
		stringParameter("selectionId"),
		stringParameter("ptyId")
	], frameResult, "stream"),
	descriptor("input", "input", [
		...selection,
		stringParameter("ptyId"),
		parameter("control", "PtyControlLease", control),
		parameter("data", "string")
	], resultResult),
	descriptor("resize", "resize", [
		...ptyTarget,
		parameter("cols", "number", (value) => integer(value, "columns", 1)),
		parameter("rows", "number", (value) => integer(value, "rows", 1))
	], snapshotResult),
	descriptor("requestControl", "requestControl", [
		...selection,
		stringParameter("ptyId"),
		parameter("source", "PtyControlSource", source)
	], leaseResult),
	descriptor("releaseControl", "releaseControl", [
		...selection,
		stringParameter("ptyId"),
		parameter("control", "PtyControlLease", control)
	], resultResult),
	descriptor("disconnect", "disconnect", ptyTarget, snapshotResult),
	descriptor("close", "close", ptyTarget, resultResult)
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
// src/client/pty-terminal.tsx
/** Compact interactive PTY tabs for the sandbox details drawer. */
function resultValue(value) {
	return value?.ok ? value.value : void 0;
}
function tabLabel(snapshot, index) {
	return "PTY " + (index + 1) + " · " + (snapshot.pid || "—");
}
function PtyTerminal({ remote, sessionId, sandboxId, selectionId, t }) {
	const [tabs, setTabs] = (0, react.useState)([]);
	const [active, setActive] = (0, react.useState)();
	const [output, setOutput] = (0, react.useState)("");
	const [lease, setLease] = (0, react.useState)();
	const [notice, setNotice] = (0, react.useState)();
	const watchOwner = (0, react.useRef)(void 0);
	const current = tabs.find((item) => item.ptyId === active);
	async function refresh() {
		const next = resultValue(await remote.list(sessionId, sandboxId, selectionId, AbortSignal.timeout(1e4)).catch(() => void 0)) ?? [];
		setTabs(next);
		setActive((value) => value && next.some((item) => item.ptyId === value) ? value : next[0]?.ptyId);
	}
	(0, react.useEffect)(() => {
		refresh();
		return () => watchOwner.current?.abort();
	}, [
		sessionId,
		sandboxId,
		selectionId
	]);
	(0, react.useEffect)(() => {
		watchOwner.current?.abort();
		setOutput("");
		setLease(void 0);
		if (!current) return;
		const owner = new AbortController();
		watchOwner.current = owner;
		(async () => {
			try {
				for await (const frame of remote.watch(sessionId, sandboxId, selectionId, current.ptyId, owner.signal)) {
					if (owner.signal.aborted) return;
					const decoded = decodeFrame(frame);
					if (decoded.type === "data") setOutput((value) => value + new TextDecoder().decode(decoded.data));
					else setTabs((value) => value.map((item) => item.ptyId === decoded.snapshot.ptyId ? decoded.snapshot : item));
				}
			} catch {
				if (!owner.signal.aborted) setNotice("panel.ptyDisconnected");
			}
		})();
		return () => owner.abort();
	}, [
		current?.ptyId,
		remote,
		sandboxId,
		selectionId,
		sessionId
	]);
	async function open() {
		const next = resultValue(await remote.open(sessionId, sandboxId, selectionId, {
			cols: 120,
			rows: 32,
			cwd: "/workspace"
		}, AbortSignal.timeout(15e3)).catch(() => void 0));
		if (!next) return setNotice("panel.ptyOpenFailed");
		setTabs((value) => [...value.filter((item) => item.ptyId !== next.ptyId), next]);
		setActive(next.ptyId);
		setNotice(void 0);
	}
	async function takeControl() {
		if (!current) return;
		const next = resultValue(await remote.requestControl(sessionId, sandboxId, selectionId, current.ptyId, "user", AbortSignal.timeout(1e4)).catch(() => void 0));
		if (next) setLease(next);
		else setNotice("panel.ptyControlDenied");
	}
	async function release() {
		if (!current || !lease) return;
		await remote.releaseControl(sessionId, sandboxId, selectionId, current.ptyId, lease, AbortSignal.timeout(1e4)).catch(() => void 0);
		setLease(void 0);
	}
	async function send(data) {
		if (!current || !lease) return;
		const response = await remote.input(sessionId, sandboxId, selectionId, current.ptyId, lease, encodeBytes(data), AbortSignal.timeout(1e4)).catch(() => void 0);
		if (!response?.ok || response.value !== "ok") {
			setLease(void 0);
			setNotice("panel.ptyControlStale");
		}
	}
	async function close() {
		if (!current) return;
		await remote.close(sessionId, sandboxId, selectionId, current.ptyId, AbortSignal.timeout(1e4)).catch(() => void 0);
		setTabs((value) => value.filter((item) => item.ptyId !== current.ptyId));
		setActive(void 0);
		setLease(void 0);
	}
	function keyDown(event) {
		if (event.ctrlKey && event.key.toLowerCase() === "c") {
			event.preventDefault();
			send(new Uint8Array([3]));
		} else if (event.key === "Enter") {
			event.preventDefault();
			send(new TextEncoder().encode("\r"));
		} else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
			event.preventDefault();
			send(new TextEncoder().encode(event.key));
		}
	}
	function paste(event) {
		event.preventDefault();
		send(new TextEncoder().encode(event.clipboardData.getData("text")));
	}
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: {
			display: "grid",
			gap: 6,
			marginTop: 8,
			fontFamily: "var(--dsw-font-mono, monospace)"
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					gap: 4,
					flexWrap: "wrap",
					alignItems: "center"
				},
				children: [tabs.map((item, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					variant: item.ptyId === active ? "primary" : "outline",
					onClick: () => setActive(item.ptyId),
					children: [tabLabel(item, index), " ×"]
				}, item.ptyId)), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					variant: "outline",
					onClick: () => void open(),
					children: "+"
				})]
			}),
			current ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: {
						display: "flex",
						gap: 6,
						flexWrap: "wrap",
						alignItems: "center",
						fontSize: 12
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: current.connected ? "● " + t("panel.ptyConnected") : t("panel.ptyDisconnected") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["PID ", current.pid] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: current.cwd ?? "/workspace" }),
						lease ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							onClick: () => void release(),
							children: t("panel.ptyRelease")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							onClick: () => void takeControl(),
							children: t("panel.ptyTakeControl")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							onClick: () => void close(),
							children: t("panel.ptyClose")
						})
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					style: {
						margin: 0,
						minHeight: 120,
						maxHeight: 260,
						overflow: "auto",
						padding: 8,
						whiteSpace: "pre-wrap",
						background: "var(--dsw-alias-fill-tertiary)"
					},
					children: output
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
					"aria-label": t("panel.ptyInput"),
					disabled: !lease || current.state !== "running",
					onKeyDown: keyDown,
					onPaste: paste,
					placeholder: lease ? t("panel.ptyInputHint") : t("panel.ptyReadOnly"),
					rows: 2,
					style: {
						fontFamily: "inherit",
						resize: "vertical"
					}
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					style: { fontSize: 12 },
					children: [
						t(lease ? "panel.ptyUserControl" : "panel.ptyAgentControl"),
						" · ",
						current.cols,
						"×",
						current.rows,
						" · seq ",
						current.sequence
					]
				})
			] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				style: { fontSize: 12 },
				children: t("panel.ptyEmpty")
			}),
			notice && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				role: "status",
				children: t(notice)
			})
		]
	});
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
	if (state === "unknown") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, { state: "warning" });
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.StateDot, { state: state === "done" ? "done" : state === "failed" ? "error" : "idle" });
}
function SandboxDetails({ panelSessionId, usePanel, manage, commands, pty, t }) {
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
		["ID", sandbox.sandboxId],
		[t("provider"), t(sandbox.provider === "aliyun" ? "aliyun" : "custom")],
		[t("panel.region"), sandbox.region],
		[t("template"), sandbox.templateId],
		[t("panel.status"), t(sandbox.state === "running" ? "panel.running" : sandbox.state === "paused" ? "panel.paused" : "panel.unknown")],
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
			selectionId && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LifecycleControls, {
				t,
				sandbox,
				now,
				run: (action, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, signal)
			}, selectionId),
			selectionId && pty && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PtyTerminal, {
				remote: pty,
				sessionId: frame.sessionId,
				sandboxId: sandbox.sandboxId,
				selectionId,
				t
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
	const state = t(sandbox?.state === "running" ? "panel.running" : sandbox?.state === "paused" ? "panel.paused" : "panel.unknown");
	const statusText = activity ? t(STATUS_LABELS[activity.status]) : state;
	const description = [];
	if (sandbox) {
		if (state !== statusText) description.push(state);
		description.push(t(sandbox.provider === "aliyun" ? "aliyun" : "custom"));
		if (sandbox.region) description.push(t("panel.region") + ": " + sandbox.region);
		if (sandbox.templateId) description.push(t("template") + ": " + sandbox.templateId);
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
function registerPanel(ctx, observe, pty) {
	const t = ctx.locale.bind("settings.e2bSandbox");
	const sources = /* @__PURE__ */ new Map();
	const commands = {
		output: (...args) => ctx.remote.e2bSandboxPanel.output(...args),
		stop: (...args) => ctx.remote.e2bSandboxPanel.stop(...args)
	};
	const inject = (id) => ({
		commands,
		keyedHooks: { panel: (key) => sources.get(key) },
		panelSessionId: id,
		manage: (...args) => ctx.remote.e2bSandboxPanel.manage(...args),
		pty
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
			descriptors: [...panelDescriptors, ...ptyDescriptors]
		});
		scope.inject(["remote.e2bSandboxPanel", "remote.e2bSandboxPty"], (client) => {
			registerPanel(client, (id) => panelSource(client.remote.e2bSandboxPanel, id), client.remote.e2bSandboxPty);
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