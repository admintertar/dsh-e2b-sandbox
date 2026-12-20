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
	const editManagementAccessKeyId = (0, react.useCallback)((value) => {
		props.editManagement("accessKeyId", value);
	}, [props.editManagement]);
	const editManagementAccessKeySecret = (0, react.useCallback)((value) => {
		props.editManagement("accessKeySecret", value);
	}, [props.editManagement]);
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
					!custom && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
						id: "e2b-project-id",
						label: props.t("projectId"),
						hint: props.t("projectIdHint"),
						invalidLabel: props.t("invalidProjectId"),
						overriddenLabel: props.t("overridden"),
						resetLabel: props.t("reset"),
						disabled,
						...state.projectId,
						onEdit: (value) => props.edit("projectId", value),
						onReset: () => props.reset("projectId")
					}),
					!custom && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
							htmlFor: "e2b-environment",
							children: props.t("environment")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
							id: "e2b-environment",
							rows: 4,
							value: state.environment.text,
							disabled,
							placeholder: props.t("environmentHint"),
							onChange: (event) => props.edit("environment", event.currentTarget.value)
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
							id: "e2b-cpu-count",
							label: props.t("cpuCount"),
							hint: props.t("sizeHint"),
							numeric: true,
							invalidLabel: props.t("invalidSize"),
							overriddenLabel: props.t("overridden"),
							resetLabel: props.t("reset"),
							disabled,
							...state.cpuCount,
							onEdit: (value) => props.edit("cpuCount", value),
							onReset: () => props.reset("cpuCount")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
							id: "e2b-memory-mb",
							label: props.t("memoryMB"),
							hint: props.t("sizeHint"),
							numeric: true,
							invalidLabel: props.t("invalidSize"),
							overriddenLabel: props.t("overridden"),
							resetLabel: props.t("reset"),
							disabled,
							...state.memoryMB,
							onEdit: (value) => props.edit("memoryMB", value),
							onReset: () => props.reset("memoryMB")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							htmlFor: "e2b-internet-access",
							style: {
								display: "flex",
								alignItems: "center",
								gap: 8
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: "e2b-internet-access",
								type: "checkbox",
								checked: state.allowInternetAccess.text === "true",
								disabled,
								onChange: (event) => props.edit("allowInternetAccess", String(event.currentTarget.checked))
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: props.t("allowInternetAccess") })]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
							id: "e2b-allow-out",
							label: props.t("allowOut"),
							hint: props.t("networkTargetsHint"),
							invalidLabel: props.t("networkTargetsHint"),
							overriddenLabel: props.t("overridden"),
							resetLabel: props.t("reset"),
							disabled,
							...state.allowOut,
							onEdit: (value) => props.edit("allowOut", value),
							onReset: () => props.reset("allowOut")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsValueField, {
							id: "e2b-deny-out",
							label: props.t("denyOut"),
							hint: props.t("networkTargetsHint"),
							invalidLabel: props.t("networkTargetsHint"),
							overriddenLabel: props.t("overridden"),
							resetLabel: props.t("reset"),
							disabled,
							...state.denyOut,
							onEdit: (value) => props.edit("denyOut", value),
							onReset: () => props.reset("denyOut")
						})
					] }),
					custom && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						role: "status",
						children: props.t("customCapabilitiesUnknown")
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
					}) : null,
					!custom && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("fieldset", {
						style: {
							display: "grid",
							gap: 10,
							minWidth: 0
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("legend", { children: props.t("managementCredentialTitle") }),
							[
								"monitoringTeamId",
								"slsProject",
								"slsLogstore"
							].map((field) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								style: {
									display: "grid",
									gap: 4
								},
								children: [props.t(field), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: state.observation[field].text,
									disabled,
									onChange: (event) => props.editObservation(field, event.currentTarget.value)
								})]
							}, field)),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [props.t("slsSandboxIdField"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								value: state.observation.slsSandboxIdField.text,
								disabled,
								onChange: (event) => props.editObservation("slsSandboxIdField", event.currentTarget.value),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "",
									children: props.t("apiKeyUnset")
								}), [
									"sandboxID",
									"sandboxId",
									"sandbox_id"
								].map((key) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", { children: key }, key))]
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: props.t("slsHint") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsSecretField, {
								id: "e2b-management-access-key-id",
								label: props.t("managementAccessKeyId"),
								hint: props.t("managementCredentialHint"),
								text: state.managementAccessKeyId,
								disabled: disabled || !state.managementAccessKeyIdWritable,
								configured: state.managementAccessKeyIdConfigured,
								stateLabel: props.t(state.managementAccessKeyIdConfigured ? "apiKeySet" : "apiKeyUnset"),
								onEdit: editManagementAccessKeyId
							}),
							state.managementAccessKeyIdConfigured && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								variant: "outline",
								size: "sm",
								disabled: disabled || !state.managementAccessKeyIdWritable,
								onClick: () => props.clearManagement("accessKeyId"),
								children: props.t("clearManagementCredential")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.SettingsSecretField, {
								id: "e2b-management-access-key-secret",
								label: props.t("managementAccessKeySecret"),
								hint: props.t("managementCredentialHint"),
								text: state.managementAccessKeySecret,
								disabled: disabled || !state.managementAccessKeySecretWritable,
								configured: state.managementAccessKeySecretConfigured,
								stateLabel: props.t(state.managementAccessKeySecretConfigured ? "apiKeySet" : "apiKeyUnset"),
								onEdit: editManagementAccessKeySecret
							}),
							state.managementAccessKeySecretConfigured && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								variant: "outline",
								size: "sm",
								disabled: disabled || !state.managementAccessKeySecretWritable,
								onClick: () => props.clearManagement("accessKeySecret"),
								children: props.t("clearManagementCredential")
							})
						]
					})
				]
			}, state.provider)
		]
	});
}
// src/client/observability-copy.ts
/** Observability copy stays independent of the shared settings and panel entry points. */
const observationEn = {
	"obs.title": "More · monitoring, history and usage",
	"obs.metrics": "Monitoring",
	"obs.logs": "Historical logs",
	"obs.usage": "Usage",
	"obs.range": "Interval [start, end)",
	"obs.last30m": "Last 30 minutes",
	"obs.last6h": "Last 6 hours",
	"obs.last24h": "Last 24 hours",
	"obs.custom": "Custom UTC interval",
	"obs.start": "Start (UTC)",
	"obs.end": "End (UTC)",
	"obs.invalidRange": "Choose a valid interval. Usage is limited to 7 days.",
	"obs.usageRange": "Usage requires completed UTC hours. Recent totals may be delayed.",
	"obs.query": "Query",
	"obs.keyword": "Keyword",
	"obs.anyKeyword": "Any",
	"obs.loading": "Querying…",
	"obs.source": "Source",
	"obs.queriedAt": "Queried at",
	"obs.scope": "Scope",
	"obs.allocation": "Allocated · Sandbox metadata",
	"obs.current": "Latest sample",
	"obs.cpuChart": "Last 12 samples",
	"obs.period": "Average interval (s)",
	"obs.missingTotals": "Totals unavailable",
	"obs.memory": "Memory",
	"obs.disk": "Disk",
	"obs.required": "Required capability",
	"obs.ready": "Available",
	"obs.empty": "No matching data",
	"obs.not-configured": "Not configured",
	"obs.permission-denied": "Permission denied",
	"obs.unsupported": "Unsupported / unverified",
	"obs.failed": "Query failed",
	"obs.truncated": "Results may be incomplete. Narrow the interval or keyword.",
	"obs.remoteFailed": "Unable to query. Check session access and connection.",
	"obs.aggregateDisclaimer": "Aggregated usage does not represent an individual sandbox bill.",
	"obs.allocationUnavailable": "Allocation metadata is incomplete",
	"obs.usageChart": "Aggregate totals",
	"obs.missing": "Missing fields in latest sample",
	"obs.noSample": "No sample available",
	"obs.noQuery": "Choose an interval and query this source.",
	"obs.columns": "Dimension / usage / total / unit"
};
const observationZh = {
	"obs.title": "更多 · 监控、历史日志与用量",
	"obs.metrics": "资源监控",
	"obs.logs": "历史日志",
	"obs.usage": "用量",
	"obs.range": "查询区间 [开始, 结束)",
	"obs.last30m": "最近 30 分钟",
	"obs.last6h": "最近 6 小时",
	"obs.last24h": "最近 24 小时",
	"obs.custom": "自定义 UTC 区间",
	"obs.start": "开始（UTC）",
	"obs.end": "结束（UTC）",
	"obs.invalidRange": "请选择有效的查询区间。用量区间最多 7 天。",
	"obs.usageRange": "用量仅查询已结束的 UTC 整点小时，最近累计值可能延迟。",
	"obs.query": "查询",
	"obs.keyword": "关键词",
	"obs.anyKeyword": "不限",
	"obs.loading": "正在查询…",
	"obs.source": "数据来源",
	"obs.queriedAt": "查询时间",
	"obs.scope": "范围",
	"obs.allocation": "分配规格 · Sandbox 元数据",
	"obs.current": "最新样本",
	"obs.cpuChart": "最近 12 个采样点",
	"obs.period": "平均周期（秒）",
	"obs.missingTotals": "缺少累计值",
	"obs.memory": "内存",
	"obs.disk": "磁盘",
	"obs.required": "所需能力",
	"obs.ready": "可用",
	"obs.empty": "无匹配数据",
	"obs.not-configured": "未配置",
	"obs.permission-denied": "权限不足",
	"obs.unsupported": "不支持或尚未验证",
	"obs.failed": "查询失败",
	"obs.truncated": "结果可能不完整，请缩小时间范围或调整关键词。",
	"obs.remoteFailed": "无法查询，请检查会话访问权限和连接状态。",
	"obs.aggregateDisclaimer": "聚合用量不代表任何单个沙箱的精确账单。",
	"obs.allocationUnavailable": "分配规格元数据不完整",
	"obs.usageChart": "聚合累计用量",
	"obs.missing": "最新样本缺少字段",
	"obs.noSample": "暂无可用采样",
	"obs.noQuery": "选择时间区间后查询此数据源。",
	"obs.columns": "维度 / 用量项 / 累计值 / 单位"
};
// src/client/locales.ts
/** English and Chinese E2B settings copy. */
const en = {
	...observationEn,
	managementCredentialTitle: "Alibaba Cloud monitoring and usage",
	managementCredentialHint: "Optional RAM credentials for read-only monitoring, SLS and Team usage. Stored separately in DSH credentials.",
	managementAccessKeyId: "AccessKey ID",
	managementAccessKeySecret: "AccessKey Secret",
	clearManagementCredential: "Clear credential",
	monitoringTeamId: "Team ID for monitoring and usage",
	slsProject: "SLS project",
	slsLogstore: "SLS logstore",
	slsSandboxIdField: "Trusted SLS sandbox ID index",
	slsHint: "Choose the ID field populated by your collector. Keyword searches also require a message index.",
	"panel.background": "Manage background tasks",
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
	projectId: "Project marker",
	projectIdHint: "Non-secret metadata used to find this project’s sandboxes.",
	invalidProjectId: "Use a project marker no longer than 256 characters.",
	cpuCount: "CPU count",
	memoryMB: "Memory (MiB)",
	sizeHint: "Positive integer. The service validates availability and quota.",
	invalidSize: "Enter a positive integer.",
	environment: "Environment variables",
	environmentHint: "One NAME=value per line. For secrets, use NAME=@credential:DSH_REFERENCE.",
	allowInternetAccess: "Allow public internet access",
	allowOut: "Allowed outbound targets",
	denyOut: "Denied outbound targets",
	networkTargetsHint: "Comma- or space-separated hostnames, IP addresses or CIDR ranges. The service validates the targets.",
	customCapabilitiesUnknown: "Capabilities for this custom service are unverified. Template availability is checked when creating a sandbox. Size and network controls are hidden.",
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
	"panel.selectSandbox": "Choose sandbox",
	"panel.allStates": "All states",
	"panel.projectFilter": "Project marker",
	"panel.search": "Search",
	"panel.loadMore": "Load more",
	"panel.createFromPreset": "Create from saved preset",
	save: "Save",
	saving: "Saving…",
	saveFailed: "The settings were not accepted. Review them and retry.",
	readOnly: "This deployment stores settings read-only.",
	unavailable: "The Host plugin is not loaded.",
	invalidEndpoint: "Enter an HTTP(S) API URL and a hostname-only sandbox domain.",
	invalidTimeout: "Enter a positive integer of at least 1000."
};
const zh = {
	...observationZh,
	managementCredentialTitle: "阿里云监控与用量",
	managementCredentialHint: "按需配置监控、SLS 与 Team 用量的只读 RAM 凭据，由 DSH 独立保存。",
	managementAccessKeyId: "AccessKey ID",
	managementAccessKeySecret: "AccessKey Secret",
	clearManagementCredential: "清除凭据",
	monitoringTeamId: "监控与用量 Team ID",
	slsProject: "SLS Project",
	slsLogstore: "SLS Logstore",
	slsSandboxIdField: "可信沙箱 ID 索引",
	slsHint: "选取由采集器写入的精确沙箱 ID 字段。关键词搜索还需 message 索引。",
	"panel.background": "管理后台任务",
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
	projectId: "项目标记",
	projectIdHint: "仅用于查找项目沙箱的非敏感 metadata。",
	invalidProjectId: "项目标记不能超过 256 个字符。",
	cpuCount: "CPU 数量",
	memoryMB: "内存（MiB）",
	sizeHint: "填写正整数，可用规格和配额由服务校验。",
	invalidSize: "请输入正整数。",
	environment: "环境变量",
	environmentHint: "每行一个 NAME=value。敏感值使用 NAME=@credential:DSH_REFERENCE 引用 DSH 凭据。",
	allowInternetAccess: "允许访问公网",
	allowOut: "允许出站目标",
	denyOut: "拒绝出站目标",
	networkTargetsHint: "以逗号或空格分隔主机名、IP 地址或 CIDR 网段，服务将校验目标。",
	customCapabilitiesUnknown: "自定义服务的能力尚未验证。创建时由服务检查模板可用性，暂不开放规格和网络配置。",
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
	"panel.selectSandbox": "选择沙箱",
	"panel.allStates": "所有状态",
	"panel.projectFilter": "项目标记",
	"panel.search": "查询",
	"panel.loadMore": "加载更多",
	"panel.createFromPreset": "按已保存预设创建",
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
// src/observability/refs.ts
const aliyunManagementRefs = {
	accessKeyId: "ali_e2b_management_access_key_id",
	accessKeySecret: "ali_e2b_management_access_key_secret"
};
function isManagementRef(ref) {
	return Object.values(aliyunManagementRefs).some((name) => name === ref);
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
		projectId: "projectId",
		environment: "environment",
		cpuCount: "cpuCount",
		memoryMB: "memoryMB",
		allowInternetAccess: "allowInternetAccess",
		allowOut: "allowOut",
		denyOut: "denyOut",
		apiKey: "apiKey"
	},
	custom: {
		apiUrl: "customApiUrl",
		domain: "customDomain",
		template: "customTemplate",
		timeoutMs: "customTimeoutMs",
		timeoutAction: "customTimeoutAction",
		autoResume: "customAutoResume",
		projectId: "customProjectId",
		environment: "customEnvironment",
		cpuCount: "customCpuCount",
		memoryMB: "customMemoryMB",
		allowInternetAccess: "customAllowInternetAccess",
		allowOut: "customAllowOut",
		denyOut: "customDenyOut",
		apiKey: "customApiKey"
	}
};
const managementFields = {
	accessKeyId: "aliyunManagementAccessKeyId",
	accessKeySecret: "aliyunManagementAccessKeySecret"
};
const observationFields = [
	"monitoringTeamId",
	"slsProject",
	"slsLogstore",
	"slsSandboxIdField"
];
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
		textField(names.projectId, (value) => value.length <= 256),
		(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)(names.environment),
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
		},
		{
			...(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsNumberField)(names.cpuCount),
			parse: (text) => {
				const value = Number(text);
				return Number.isSafeInteger(value) && value >= 1 ? {
					kind: "set",
					value
				} : void 0;
			}
		},
		{
			...(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsNumberField)(names.memoryMB),
			parse: (text) => {
				const value = Number(text);
				return Number.isSafeInteger(value) && value >= 1 ? {
					kind: "set",
					value
				} : void 0;
			}
		},
		{
			field: names.allowInternetAccess,
			format: (value) => typeof value === "boolean" ? String(value) : "",
			parse: (text) => text === "true" || text === "false" ? {
				kind: "set",
				value: text === "true"
			} : void 0
		},
		(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)(names.allowOut),
		(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)(names.denyOut)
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
		this.form = new _deepseek_ai_dsh_client_ui_primitives_client.SettingsFormModel(formScope, [
			(0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)("provider"),
			...providers.flatMap(profileSpecs),
			...observationFields.map((name) => (0, _deepseek_ai_dsh_client_ui_primitives_client.settingsTextField)(name))
		], [...providers.map((provider) => ({
			field: fields[provider].apiKey,
			write: async (secret) => {
				const ref = this.secretRefs.get(provider);
				if (!ref || !await this.pinReference(provider, ref)) return false;
				const response = await ctx.remote.credentials.set(ref, secret);
				if (response.ok) await this.refresh();
				return response.ok;
			}
		})), ...["accessKeyId", "accessKeySecret"].map((field) => ({
			field: managementFields[field],
			write: async (secret) => {
				const ref = aliyunManagementRefs[field];
				if (this.secretRefs.get(managementFields[field]) !== ref || !this.credentials[ref]?.writable) return false;
				const response = await ctx.remote.credentials.set(ref, secret);
				if (response.ok) await this.refresh();
				return response.ok;
			}
		}))]);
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
			},
			editObservation: (field, text) => actions.edit(field, text),
			editManagement: (field, text) => {
				const configField = managementFields[field];
				this.failed = false;
				this.secretRefs.set(configField, aliyunManagementRefs[field]);
				actions.edit(configField, text);
			},
			clearManagement: (field) => {
				this.clearManagement(field);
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
		return [...providers.flatMap((provider) => Object.values(credentialRefs(provider, settings))), ...Object.values(aliyunManagementRefs)].filter(validRef);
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
		if (isManagementRef(ref) || !value || !writable || this.disposed || ref !== this.ref(provider)) return false;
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
	async clearManagement(field) {
		const ref = aliyunManagementRefs[field];
		const info = this.credentials[ref];
		if (this.provider() !== "aliyun" || !this.form.shell().writable || this.form.shell().saving || !info?.configured || !info.writable || this.clearing) return;
		this.clearing = true;
		this.failed = false;
		this.store.set(this.project());
		try {
			if (!(await this.ctx.remote.credentials.unset(ref)).ok) {
				this.failed = true;
				return;
			}
			this.form.actions().edit(managementFields[field], "");
			this.secretRefs.delete(managementFields[field]);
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
		const managementId = this.credentials[aliyunManagementRefs.accessKeyId];
		const managementSecret = this.credentials[aliyunManagementRefs.accessKeySecret];
		const duplicateRef = isManagementRef(ref) || ref === this.ref(provider === "custom" ? "aliyun" : "custom");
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
		const invalidManagementSecret = ["accessKeyId", "accessKeySecret"].some((field) => {
			const formField = managementFields[field];
			const ref = aliyunManagementRefs[field];
			return this.form.field(formField).text !== "" && (this.secretRefs.get(formField) !== ref || !this.credentials[ref]?.writable);
		});
		const timeoutAction = this.form.field(names.timeoutAction);
		const autoResume = this.form.field(names.autoResume);
		const invalidLifecyclePolicy = (timeoutAction.text || "kill") === "kill" && autoResume.text === "true";
		return {
			...shell,
			provider,
			invalidOther,
			invalidLifecyclePolicy,
			invalid: shell.invalid || duplicateRef || invalidSecret || invalidManagementSecret || mismatch || invalidLifecyclePolicy || invalidOtherPolicy,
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
			projectId: this.form.field(names.projectId),
			cpuCount: this.form.field(names.cpuCount),
			memoryMB: this.form.field(names.memoryMB),
			allowInternetAccess: this.form.field(names.allowInternetAccess),
			allowOut: this.form.field(names.allowOut),
			denyOut: this.form.field(names.denyOut),
			environment: this.form.field(names.environment),
			timeoutAction,
			autoResume,
			apiKey: this.form.field(names.apiKey).text,
			credentialConfigured: credential?.configured ?? false,
			credentialWritable: !duplicateRef && (credential?.writable ?? false),
			canClear: shell.writable && !duplicateRef && !!credential?.writable && !!credential.configured,
			observation: {
				monitoringTeamId: this.form.field("monitoringTeamId"),
				slsProject: this.form.field("slsProject"),
				slsLogstore: this.form.field("slsLogstore"),
				slsSandboxIdField: this.form.field("slsSandboxIdField")
			},
			managementAccessKeyId: this.form.field(managementFields.accessKeyId).text,
			managementAccessKeySecret: this.form.field(managementFields.accessKeySecret).text,
			managementAccessKeyIdConfigured: managementId?.configured ?? false,
			managementAccessKeySecretConfigured: managementSecret?.configured ?? false,
			managementAccessKeyIdWritable: managementId?.writable ?? false,
			managementAccessKeySecretWritable: managementSecret?.writable ?? false
		};
	}
};
// src/observability/wire.ts
function validRange(range) {
	return Number.isSafeInteger(range?.start) && Number.isSafeInteger(range.end) && range.start >= 0 && range.end > range.start && range.end <= 864e13;
}
function observationRequest(value) {
	const input = value;
	if (!input || ![
		"metrics",
		"logs",
		"usage"
	].includes(input.kind) || !validRange(input.range) || input.range.end > Date.now() + 6e4 || typeof input.keyword !== "string" || input.keyword.length > 256 || input.kind !== "logs" && input.keyword || Object.keys(input).some((key) => ![
		"kind",
		"range",
		"keyword"
	].includes(key))) throw new TypeError("Invalid E2B observability query");
	const { start, end } = input.range;
	if (input.kind === "usage" && (start % 36e5 || end % 36e5 || end > Date.now() || end - start > 6048e5)) throw new TypeError("Invalid usage interval");
	return {
		kind: input.kind,
		range: {
			start,
			end
		},
		keyword: input.keyword
	};
}
function numeric(value) {
	return value === void 0 || typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function strings(value) {
	return value === void 0 || Array.isArray(value) && value.every((item) => typeof item === "string");
}
function observationResult(value) {
	const result = value;
	if (!result || ![
		"ready",
		"empty",
		"not-configured",
		"permission-denied",
		"unsupported",
		"failed"
	].includes(result.status) || typeof result.source !== "string" || !validRange(result.range) || typeof result.queriedAt !== "string" || !Number.isFinite(Date.parse(result.queriedAt)) || result.message !== void 0 && typeof result.message !== "string" || result.requiredCapability !== void 0 && typeof result.requiredCapability !== "string") throw new TypeError("Invalid E2B observability response");
	if (result.kind === "usage") {
		if ("sandboxId" in result || !strings(result.missingUsageNames) || result.aggregateScope !== void 0 && typeof result.aggregateScope !== "string" || result.measurements !== void 0 && (!Array.isArray(result.measurements) || !result.measurements.every((item) => item?.dimension === "teamID" && result.aggregateScope === "Team " + item.dimensionValue && typeof item.usageName === "string" && typeof item.unit === "string" && numeric(item.total)))) throw new TypeError("Invalid usage response");
		return result;
	}
	if (typeof result.sandboxId !== "string" || !result.sandboxId) throw new TypeError("Missing sandbox ID");
	const inRange = (time) => typeof time === "string" && Date.parse(time) >= result.range.start && Date.parse(time) < result.range.end;
	if (result.kind === "logs" && typeof result.keyword === "string" && typeof result.truncated === "boolean" && Array.isArray(result.logs) && result.logs.every((item) => inRange(item?.timestamp) && typeof item.level === "string" && typeof item.message === "string")) return result;
	if (result.kind === "metrics" && numeric(result.allocation?.cpuCount) && numeric(result.allocation?.memoryMB) && numeric(result.periodSeconds) && strings(result.missingFields) && Array.isArray(result.samples) && result.samples.every((item) => inRange(item?.timestamp) && Object.entries(item).every(([key, field]) => key === "timestamp" || numeric(field)))) return result;
	throw new TypeError("Invalid sandbox observation");
}
// src/panel-wire.ts
const panelService = "e2bSandboxPanel";
function identifier$1(value) {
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
function panelResult(value) {
	if (value === "ok" || value === "stale" || value === "failed" || value === "busy" || value === "denied" || value === "rejected" || value === "offline") return value;
	throw new TypeError("Invalid E2B panel result");
}
function listFilter(value) {
	if (!value || typeof value !== "object") throw new TypeError("Invalid E2B sandbox list filter");
	const filter = value;
	if (filter.state !== void 0 && filter.state !== "running" && filter.state !== "paused") throw new TypeError("Invalid E2B sandbox state filter");
	for (const field of [
		"nextToken",
		"template",
		"projectId"
	]) if (filter[field] !== void 0 && typeof filter[field] !== "string") throw new TypeError("Invalid E2B sandbox filter");
	return filter;
}
function sandboxView(value) {
	const sandbox = value;
	if (!sandbox || typeof sandbox.sandboxId !== "string" || typeof sandbox.templateId !== "string" || typeof sandbox.state !== "string" || typeof sandbox.endAt !== "string" || sandbox.cpuCount !== void 0 && typeof sandbox.cpuCount !== "number" || sandbox.memoryMB !== void 0 && typeof sandbox.memoryMB !== "number") throw new TypeError("Invalid E2B sandbox view");
	if (sandbox.network !== void 0) {
		const network = sandbox.network;
		if (!network || !Array.isArray(network.allowOut) || !network.allowOut.every((item) => typeof item === "string") || !Array.isArray(network.denyOut) || !network.denyOut.every((item) => typeof item === "string") || !Array.isArray(network.credentialRuleHosts) || !network.credentialRuleHosts.every((item) => typeof item === "string") || typeof network.credentialRuleCount !== "number" || network.proxy !== null && typeof network.proxy !== "string" || network.allowInternetAccess !== null && typeof network.allowInternetAccess !== "boolean") throw new TypeError("Invalid E2B sandbox network summary");
	}
	return sandbox;
}
function sandboxListPage(value) {
	const page = value;
	if (!page || !Array.isArray(page.items) || page.nextToken !== void 0 && typeof page.nextToken !== "string") throw new TypeError("Invalid E2B sandbox list page");
	return {
		...page,
		items: page.items.map(sandboxView)
	};
}
function parameter$1(name, typeSymbol, parse = identifier$1, acceptsUndefined = false) {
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
	identifier$1(frame.sessionId);
	return frame;
}
const panelDescriptors = [
	{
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
	},
	{
		id: PLUGIN_ID + "#e2bSandboxPanel/manage",
		service: panelService,
		namespace: panelService,
		method: "manage",
		invocation: { kind: "direct" },
		parameters: [
			parameter$1("sessionId", "SessionId"),
			parameter$1("sandboxId", "string"),
			parameter$1("selectionId", "string"),
			parameter$1("action", "PanelAction", action),
			parameter$1("timeoutMs", "number", timeout, true)
		],
		cancellation: { parameter: "signal" },
		result: {
			mode: "strict",
			typeSymbol: "PanelResult",
			create: () => ({ parse: panelResult }),
			decode: panelResult
		}
	},
	{
		id: PLUGIN_ID + "#e2bSandboxPanel/list",
		service: panelService,
		namespace: panelService,
		method: "list",
		invocation: { kind: "direct" },
		parameters: [parameter$1("sessionId", "SessionId"), parameter$1("filter", "SandboxListFilter", listFilter)],
		cancellation: { parameter: "signal" },
		result: {
			mode: "strict",
			typeSymbol: "SandboxListPage",
			create: () => ({ parse: sandboxListPage }),
			decode: sandboxListPage
		}
	},
	{
		id: PLUGIN_ID + "#e2bSandboxPanel/connect",
		service: panelService,
		namespace: panelService,
		method: "connect",
		invocation: { kind: "direct" },
		parameters: [parameter$1("sessionId", "SessionId"), parameter$1("sandboxId", "string")],
		cancellation: { parameter: "signal" },
		result: {
			mode: "strict",
			typeSymbol: "SandboxView",
			create: () => ({ parse: sandboxView }),
			decode: sandboxView
		}
	},
	{
		id: PLUGIN_ID + "#e2bSandboxPanel/create",
		service: panelService,
		namespace: panelService,
		method: "create",
		invocation: { kind: "direct" },
		parameters: [parameter$1("sessionId", "SessionId")],
		cancellation: { parameter: "signal" },
		result: {
			mode: "strict",
			typeSymbol: "SandboxView",
			create: () => ({ parse: sandboxView }),
			decode: sandboxView
		}
	},
	{
		id: PLUGIN_ID + "#e2bSandboxPanel/observe",
		service: panelService,
		namespace: panelService,
		method: "observe",
		invocation: { kind: "direct" },
		parameters: [
			parameter$1("sessionId", "SessionId"),
			parameter$1("sandboxId", "string"),
			parameter$1("selectionId", "string"),
			parameter$1("request", "ObservationRequest", observationRequest)
		],
		cancellation: { parameter: "signal" },
		result: {
			mode: "strict",
			typeSymbol: "ObservationResult",
			create: () => ({ parse: observationResult }),
			decode: observationResult
		}
	}
];
// src/tasks/wire.ts
const taskService = "e2bSandboxTasks";
const states = /* @__PURE__ */ new Set([
	"starting",
	"running",
	"stopping",
	"completed",
	"failed",
	"timed_out",
	"stopped",
	"disconnected",
	"invalid",
	"expired"
]);
function identifier(value) {
	if (typeof value !== "string" || !value.trim() || value.length > 512 || value.includes("\0")) throw new TypeError("Invalid task identifier");
	return value;
}
function taskRef(value) {
	if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(identifier(value))) throw new TypeError("Invalid task reference");
	return value;
}
function parseAction(value) {
	if (value === "connect" || value === "wait" || value === "sendStdin" || value === "kill") return value;
	throw new TypeError("Invalid background task action");
}
function parseInput(value) {
	if (typeof value !== "string" || new TextEncoder().encode(value).byteLength > 16384) throw new TypeError("Invalid stdin data");
	return value;
}
function parseWait(value) {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 25e3) throw new TypeError("Invalid wait timeout");
	return value;
}
function parseOutput(value) {
	const frame = value;
	taskRef(frame?.taskRef);
	if (typeof frame.stdout !== "string" || typeof frame.stderr !== "string" || frame.stdout.length + frame.stderr.length > 24e3 || typeof frame.ended !== "boolean" || typeof frame.historyGap !== "boolean" || !Number.isSafeInteger(frame.nextSequence) || frame.nextSequence < 0) throw new TypeError("Invalid background output frame");
	return frame;
}
function parseTask(value) {
	taskRef(value?.taskRef);
	identifier(value.sandboxId);
	if (value.kind !== "command" || !states.has(value.status) || typeof value.command !== "string" || value.command.length > 8192 || typeof value.stdinEnabled !== "boolean" || !Number.isFinite(value.elapsedMs) || !Number.isFinite(value.startedAt) || !Number.isSafeInteger(value.taskTimeoutMs) || typeof value.sandboxEndAt !== "string" || typeof value.historyGap !== "boolean") throw new TypeError("Invalid background task");
}
function parseList(value) {
	const frame = value;
	if (!Array.isArray(frame?.tasks) || frame.tasks.length > 16 || !Array.isArray(frame.issues) || frame.issues.some((issue) => typeof issue?.reason !== "string")) throw new TypeError("Invalid background task list");
	frame.tasks.forEach(parseTask);
	return frame;
}
function parseResult(value) {
	const result = value;
	parseTask(result?.task);
	if (result.output && parseOutput(result.output).taskRef !== result.task.taskRef) throw new TypeError("Output target changed");
	if (result.waitTimedOut !== void 0 && typeof result.waitTimedOut !== "boolean") throw new TypeError("Invalid task wait result");
	const cleanup = result.cleanup;
	if (cleanup && (typeof cleanup.portsVerified !== "boolean" || !Array.isArray(cleanup.ports) || !Array.isArray(cleanup.others) || cleanup.ports.some((item) => !Number.isSafeInteger(item.port) || item.port < 1 || item.port > 65535 || ![
		"closed",
		"listening",
		"unverified"
	].includes(item.state)) || cleanup.others.some((item) => !states.has(item.status) || !taskRef(item.taskRef)))) throw new TypeError("Invalid task cleanup result");
	return result;
}
function parameter(name, typeSymbol, parse = identifier) {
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
const selection = [
	parameter("sessionId", "SessionId"),
	parameter("sandboxId", "string"),
	parameter("selectionId", "string")
];
const target = [...selection, parameter("taskRef", "string", taskRef)];
const descriptor = {
	namespace: taskService,
	service: taskService,
	invocation: { kind: "direct" },
	cancellation: { parameter: "signal" }
};
const taskDescriptors = [
	{
		...descriptor,
		id: PLUGIN_ID + "#e2bSandboxTasks/list",
		method: "list",
		parameters: selection,
		result: {
			mode: "strict",
			typeSymbol: "TaskListResult",
			create: () => ({ parse: parseList }),
			decode: parseList
		}
	},
	{
		...descriptor,
		id: PLUGIN_ID + "#e2bSandboxTasks/manage",
		method: "manage",
		parameters: [
			...target,
			parameter("action", "TaskAction", parseAction),
			parameter("input", "string", parseInput),
			parameter("waitTimeoutMs", "number", parseWait)
		],
		result: {
			mode: "strict",
			typeSymbol: "TaskResult",
			create: () => ({ parse: parseResult }),
			decode: parseResult
		}
	},
	{
		...descriptor,
		id: PLUGIN_ID + "#e2bSandboxTasks/watch",
		method: "watch",
		mode: "stream",
		parameters: target,
		result: {
			mode: "strict",
			typeSymbol: "TaskOutputFrame",
			create: () => ({ parse: parseOutput })
		}
	}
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
	e2b_background_task: "panel.background",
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
// src/client/background-tasks.tsx
const WAIT_TIMEOUT_MS = 2e4;
const copy = {
	zh: {
		title: "后台任务",
		refresh: "刷新",
		close: "关闭",
		loading: "正在加载任务…",
		empty: "此沙箱暂无受管后台任务",
		details: "任务详情",
		view: "查看",
		running: "运行中",
		stopping: "正在停止…",
		completed: "已完成",
		failed: "失败",
		timed_out: "任务超时",
		stopped: "已停止",
		disconnected: "连接中断，状态待核实",
		invalid: "目标失效",
		expired: "沙箱已到期",
		starting: "启动中",
		elapsed: "已用",
		taskDeadline: "任务时限",
		unlimited: "不限时",
		waitDeadline: "本次等待上限",
		sandboxLifetime: "沙箱剩余",
		cwd: "工作目录",
		exitCode: "退出码",
		connect: "重新连接",
		wait: "等待结果",
		cancelWait: "取消等待",
		kill: "停止任务",
		input: "标准输入",
		send: "发送一行",
		noInput: "当前任务未开启标准输入",
		overflow: "每行最多 16 KiB，包含换行符",
		historyGap: "较早输出存在缺口",
		ptyHint: "此处显示普通命令进程，PTY 会话请使用“打开终端”。",
		ports: "停止后端口核验",
		portsVerified: "端口已核验",
		portsUnknown: "端口状态未核实",
		others: "其它任务",
		listening: "仍在监听",
		closed: "已关闭",
		unverified: "未核实",
		records: "部分任务记录无法核实，历史可能有缺口。",
		identity_unconfirmed: "无法确认此进程身份，请刷新任务列表。",
		connection_lost: "连接中断，任务状态待核实。",
		sandbox_expired: "沙箱已到期。",
		result_unavailable: "退出结果暂不可用。",
		denied: "当前会话无权访问这些任务。",
		requestFailed: "任务状态待核实，请刷新后重试。",
		sent: "输入已发送。",
		waitEnded: "本次等待已超时，后台任务仍可继续运行。"
	},
	en: {
		title: "Background tasks",
		refresh: "Refresh",
		close: "Close",
		loading: "Loading tasks…",
		empty: "No managed background tasks in this sandbox",
		details: "Task details",
		view: "View",
		running: "Running",
		stopping: "Stopping…",
		completed: "Completed",
		failed: "Failed",
		timed_out: "Task timed out",
		stopped: "Stopped",
		disconnected: "Disconnected, status unverified",
		invalid: "Invalid target",
		expired: "Sandbox expired",
		starting: "Starting",
		elapsed: "Elapsed",
		taskDeadline: "Task limit",
		unlimited: "Unlimited",
		waitDeadline: "Current wait limit",
		sandboxLifetime: "Sandbox time left",
		cwd: "Working directory",
		exitCode: "Exit code",
		connect: "Reconnect",
		wait: "Wait for result",
		cancelWait: "Cancel wait",
		kill: "Stop task",
		input: "Standard input",
		send: "Send line",
		noInput: "Standard input is disabled for this task",
		overflow: "16 KiB maximum per line including newline",
		historyGap: "Earlier output is missing",
		ptyHint: "This list shows regular command processes. Use Open terminal for PTY sessions.",
		ports: "Post-stop port check",
		portsVerified: "Ports verified",
		portsUnknown: "Port status unverified",
		others: "Other tasks",
		listening: "Still listening",
		closed: "Closed",
		unverified: "Unverified",
		records: "Some task records could not be verified. History may have gaps.",
		identity_unconfirmed: "Process identity unconfirmed. Refresh the task list.",
		connection_lost: "Disconnected. Task status needs verification.",
		sandbox_expired: "Sandbox expired.",
		result_unavailable: "Exit result is unavailable.",
		denied: "This session cannot access these tasks.",
		requestFailed: "Task status is unverified. Refresh and try again.",
		sent: "Input sent.",
		waitEnded: "This wait timed out. The background task can continue running."
	}
};
/** A fresh scope releases previous requests, output subscriptions, and drafts before displaying another selection. */
function BackgroundTasks(props) {
	const scope = JSON.stringify([
		props.sessionId,
		props.sandboxId,
		props.selectionId
	]);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TaskBrowser, { ...props }, scope);
}
function TaskBrowser({ sessionId, sandboxId, selectionId, endAt, remote, renderOutput, onClose, locale = "zh" }) {
	const text = copy[locale];
	const [list, setList] = (0, react.useState)();
	const [selectedRef, setSelectedRef] = (0, react.useState)();
	const [pending, setPending] = (0, react.useState)();
	const [message, setMessage] = (0, react.useState)();
	const [input, setInput] = (0, react.useState)("");
	const [cleanup, setCleanup] = (0, react.useState)();
	const [now, setNow] = (0, react.useState)(Date.now());
	const listing = (0, react.useRef)(void 0);
	const action = (0, react.useRef)(void 0);
	const denied = message === "denied";
	const client = (0, react.useRef)(remote);
	(0, react.useEffect)(() => {
		client.current = remote;
	}, [remote]);
	const selected = list?.tasks.find((task) => task.taskRef === selectedRef);
	const format = (ms) => duration(ms, (key) => (locale === "zh" ? zh : en)[key]);
	const elapsed = (task) => task.status === "running" ? Math.max(task.elapsedMs, now - task.startedAt) : task.elapsedMs;
	function cancelAction() {
		action.current?.abort();
		action.current = void 0;
		setPending(void 0);
	}
	function select(ref) {
		cancelAction();
		setSelectedRef(ref);
		setInput("");
		setCleanup(void 0);
		setMessage(void 0);
	}
	function failed(error) {
		if (error?.code === "remote-access/denied") {
			select();
			setList(void 0);
			setMessage("denied");
		} else setMessage("requestFailed");
	}
	async function refresh() {
		if (listing.current || action.current || denied) return;
		const request = new AbortController();
		listing.current = request;
		try {
			const result = await client.current.list(sessionId, sandboxId, selectionId, request.signal);
			if (request.signal.aborted) return;
			if (!result.ok) return failed(result.error);
			if (result.value.tasks.some((task) => task.sandboxId !== sandboxId || task.kind !== "command")) return failed(void 0);
			setList(result.value);
			setMessage((value) => value === "requestFailed" ? void 0 : value);
		} catch (error) {
			if (!request.signal.aborted) failed(error);
		} finally {
			if (listing.current === request) listing.current = void 0;
		}
	}
	(0, react.useEffect)(() => {
		if (denied) return;
		refresh();
		const poll = setInterval(() => void refresh(), 2e3);
		const clock = setInterval(() => setNow(Date.now()), 1e3);
		return () => {
			clearInterval(poll);
			clearInterval(clock);
			listing.current?.abort();
			listing.current = void 0;
			action.current?.abort();
			action.current = void 0;
		};
	}, [denied]);
	(0, react.useEffect)(() => {
		if (selectedRef && !selected) select();
	}, [selectedRef, selected]);
	async function act(operation, value = "") {
		if (!selected || action.current || denied) return;
		listing.current?.abort();
		listing.current = void 0;
		const request = new AbortController();
		action.current = request;
		setPending(operation);
		setMessage(void 0);
		try {
			const result = await client.current.manage(sessionId, sandboxId, selectionId, selected.taskRef, operation, value, operation === "wait" ? WAIT_TIMEOUT_MS : 0, request.signal);
			if (request.signal.aborted) return;
			if (!result.ok) return failed(result.error);
			const { task, waitTimedOut, cleanup } = result.value;
			if (task.taskRef !== selected.taskRef || task.sandboxId !== sandboxId || task.kind !== "command") return failed(void 0);
			setList((current) => current && {
				...current,
				tasks: current.tasks.map((item) => item.taskRef === task.taskRef ? task : item)
			});
			if (waitTimedOut) setMessage("waitEnded");
			if (operation === "sendStdin" && task.status === "running" && !task.message) {
				setMessage("sent");
				setInput("");
			}
			setCleanup(cleanup);
		} catch (error) {
			if (!request.signal.aborted) failed(error);
		} finally {
			if (action.current === request) {
				action.current = void 0;
				setPending(void 0);
			}
		}
	}
	const inputLine = input + "\n";
	const oversized = new TextEncoder().encode(inputLine).length > 16384;
	const running = selected?.status === "running" && message !== "requestFailed";
	const canSend = running && selected?.stdinEnabled && !!input && !oversized && !pending;
	const row = {
		display: "flex",
		gap: 6,
		alignItems: "center",
		flexWrap: "wrap"
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		"aria-label": text.title,
		style: {
			display: "grid",
			gap: 8,
			minWidth: 0,
			overflowWrap: "anywhere"
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
				style: row,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", {
						style: { flex: 1 },
						children: [
							text.title,
							" · ",
							sandboxId
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						variant: "outline",
						disabled: !!pending,
						onClick: () => denied ? setMessage(void 0) : void refresh(),
						children: text.refresh
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						variant: "ghost",
						onClick: onClose,
						children: text.close
					})
				]
			}),
			!list && !message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				role: "status",
				children: text.loading
			}),
			message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				role: "status",
				children: text[message]
			}),
			!!list?.issues.length && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				role: "alert",
				children: text.records
			}),
			list?.tasks.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: text.empty }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "list",
				style: {
					display: "grid",
					gap: 6,
					maxHeight: 240,
					overflowY: "auto"
				},
				children: list?.tasks.map((task) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					role: "listitem",
					style: {
						display: "grid",
						gridTemplateColumns: "minmax(0,1fr) auto",
						gap: 6
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "grid",
							minWidth: 0
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
							style: {
								overflow: "hidden",
								textOverflow: "ellipsis",
								whiteSpace: "nowrap"
							},
							children: task.command
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							"PID ",
							task.pid ?? "—",
							" · ",
							text[task.status],
							" · ",
							format(elapsed(task))
						] })]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						variant: "outline",
						"aria-pressed": task.taskRef === selectedRef,
						onClick: () => select(task.taskRef),
						children: text.view
					})]
				}, task.taskRef))
			}),
			selected && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
				style: {
					display: "grid",
					gap: 6,
					minWidth: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						style: row,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
							text.details,
							" · PID ",
							selected.pid ?? "—"
						] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							role: "status",
							children: pending === "kill" ? text.stopping : text[selected.status]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
						style: {
							whiteSpace: "pre-wrap",
							overflowWrap: "anywhere"
						},
						children: selected.command
					}),
					selected.cwd && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
						text.cwd,
						" · ",
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: selected.cwd })
					] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
						text.elapsed,
						" ",
						format(elapsed(selected)),
						selected.exitCode !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							" · ",
							text.exitCode,
							" ",
							selected.exitCode
						] })
					] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
						text.taskDeadline,
						" ",
						selected.taskTimeoutMs ? format(selected.taskTimeoutMs) : text.unlimited,
						" · ",
						text.waitDeadline,
						" ",
						format(WAIT_TIMEOUT_MS),
						" · ",
						text.sandboxLifetime,
						" ",
						format(Date.parse(endAt) - now)
					] }),
					selected.message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "alert",
						children: text[selected.message]
					}),
					selected.status === "invalid" && !selected.message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "alert",
						children: text.identity_unconfirmed
					}),
					selected.historyGap && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "status",
						children: text.historyGap
					}),
					renderOutput(selected.taskRef),
					running && selected.stdinEnabled && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: row,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							"aria-label": text.input,
							placeholder: text.input,
							value: input,
							maxLength: 16384,
							disabled: !!pending,
							style: {
								minWidth: 0,
								flex: 1
							},
							onChange: (event) => setInput(event.target.value),
							onKeyDown: (event) => {
								if (event.key === "Enter" && !event.nativeEvent.isComposing && canSend) {
									event.preventDefault();
									act("sendStdin", inputLine);
								}
							}
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							size: "sm",
							variant: "outline",
							disabled: !canSend,
							onClick: () => void act("sendStdin", inputLine),
							children: text.send
						})]
					}), oversized && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						role: "alert",
						children: text.overflow
					})] }),
					!selected.stdinEnabled && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: text.noInput }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: row,
						children: [
							(running || selected.status === "disconnected" || selected.status === "starting") && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								disabled: !!pending,
								onClick: () => void act("connect"),
								children: text.connect
							}),
							pending === "wait" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								onClick: cancelAction,
								children: text.cancelWait
							}),
							running && pending !== "wait" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								disabled: !!pending,
								onClick: () => void act("wait"),
								children: text.wait
							}),
							running && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
								size: "sm",
								variant: "outline",
								disabled: !!pending,
								onClick: () => void act("kill"),
								children: pending === "kill" ? text.stopping : text.kill
							})
						]
					}),
					cleanup && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						role: "status",
						style: {
							display: "grid",
							gap: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
								text.ports,
								" · ",
								cleanup.portsVerified ? text.portsVerified : text.portsUnknown
							] }),
							cleanup.ports.map((port) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
								port.port,
								" · ",
								text[port.state]
							] }, port.port)),
							cleanup.others.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: text.others }),
							cleanup.others.map((other) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
								other.taskRef,
								" · ",
								text[other.status]
							] }, other.taskRef))
						]
					})
				]
			}, selected.taskRef),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				style: { color: "var(--dsw-alias-label-secondary)" },
				children: text.ptyHint
			})
		]
	});
}
// src/client/task-menu.tsx
function TaskMenu(props) {
	const [view, setView] = (0, react.useState)("closed");
	const chinese = props.locale === "zh";
	if (view === "tasks" && props.tasksEnabled !== false) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BackgroundTasks, {
		...props,
		onClose: () => setView("closed"),
		renderOutput: (taskRef) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TaskOutput, {
			...props,
			taskRef
		}, taskRef)
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: {
			display: "flex",
			flexWrap: "wrap",
			gap: 6
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
				variant: "outline",
				size: "sm",
				onClick: () => setView(view === "closed" ? "more" : "closed"),
				children: chinese ? "更多 ⋯" : "More ⋯"
			}),
			view === "more" && props.tasksEnabled !== false && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
				variant: "outline",
				size: "sm",
				onClick: () => setView("tasks"),
				children: chinese ? "后台任务" : "Background tasks"
			}),
			view === "more" && props.children
		]
	});
}
/** Resubscribe to bounded snapshots after the stream deadline. Closing the panel only aborts that stream. */
function TaskOutput({ sessionId, sandboxId, selectionId, taskRef, remote, locale }) {
	const [frame, setFrame] = (0, react.useState)();
	const [disconnected, setDisconnected] = (0, react.useState)(false);
	const [gap, setGap] = (0, react.useState)(false);
	(0, react.useEffect)(() => {
		const owner = new AbortController();
		let retry;
		let backoff = 1e3;
		async function subscribe() {
			try {
				for await (const next of remote.watch(sessionId, sandboxId, selectionId, taskRef, owner.signal)) {
					if (owner.signal.aborted || next.taskRef !== taskRef) return;
					setFrame(next);
					setDisconnected(false);
					backoff = 1e3;
					if (next.ended) return;
				}
			} catch (error) {
				if (owner.signal.aborted) return;
				if (error?.code === "remote-access/denied") {
					setFrame(void 0);
					setDisconnected(true);
					return;
				}
			}
			if (owner.signal.aborted) return;
			setDisconnected(true);
			setGap(true);
			retry = setTimeout(() => void subscribe(), backoff);
			backoff = Math.min(15e3, backoff * 2);
		}
		subscribe();
		return () => {
			owner.abort();
			clearTimeout(retry);
		};
	}, [
		sessionId,
		sandboxId,
		selectionId,
		taskRef,
		remote
	]);
	const chinese = locale === "zh";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		"aria-label": chinese ? "任务输出" : "Task output",
		style: { minWidth: 0 },
		children: [
			disconnected && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "status",
				children: chinese ? "输出连接中断，正在重连…" : "Output interrupted, reconnecting…"
			}),
			(gap || frame?.historyGap) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "status",
				children: chinese ? "较早输出存在缺口" : "Earlier output may be missing"
			}),
			frame && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					maxHeight: 240,
					overflow: "auto",
					background: "var(--dsw-alias-bg-secondary)",
					padding: 8
				},
				children: [["stdout", "stderr"].map((stream) => frame[stream] && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: stream }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					style: {
						whiteSpace: "pre-wrap",
						overflowWrap: "anywhere",
						margin: "4px 0"
					},
					children: frame[stream]
				})] }, stream)), !frame.stdout && !frame.stderr && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: chinese ? "暂无输出" : "No output yet" })]
			})
		]
	});
}
// src/client/sandbox-selector.tsx
/** Session sandbox picker with service-filtered pages and safe explicit selection. */
function failureMessage(error, fallback) {
	if (error instanceof Error) return error.message;
	const message = error?.message;
	return typeof message === "string" ? message : fallback;
}
function SandboxSelector({ sessionId, list, connect, create, t }) {
	const [open, setOpen] = (0, react.useState)(false);
	const [state, setState] = (0, react.useState)("");
	const [projectId, setProjectId] = (0, react.useState)("");
	const [items, setItems] = (0, react.useState)([]);
	const [nextToken, setNextToken] = (0, react.useState)();
	const [pending, setPending] = (0, react.useState)(false);
	const [message, setMessage] = (0, react.useState)("");
	async function load(append) {
		if (pending) return;
		setPending(true);
		setMessage("");
		const filter = {
			...append && nextToken ? { nextToken } : {},
			...state ? { state } : {},
			...projectId.trim() ? { projectId: projectId.trim() } : {}
		};
		try {
			const result = await list(sessionId, filter, AbortSignal.timeout(3e4));
			if (!result.ok) throw new Error(failureMessage(result.error, t("panel.manageOffline")));
			const page = result.value;
			setItems((current) => append ? [...current, ...page.items] : page.items);
			setNextToken(page.nextToken);
		} catch (error) {
			setMessage(failureMessage(error, t("panel.manageOffline")));
		} finally {
			setPending(false);
		}
	}
	async function choose(sandboxId) {
		if (pending) return;
		setPending(true);
		setMessage("");
		try {
			const result = await connect(sessionId, sandboxId, AbortSignal.timeout(6e4));
			if (!result.ok) throw new Error(failureMessage(result.error, t("panel.manageOffline")));
			setOpen(false);
		} catch (error) {
			setMessage(failureMessage(error, t("panel.manageOffline")));
		} finally {
			setPending(false);
		}
	}
	async function createFromPreset() {
		if (pending) return;
		setPending(true);
		setMessage("");
		try {
			const result = await create(sessionId, AbortSignal.timeout(18e4));
			if (!result.ok) throw new Error(failureMessage(result.error, t("panel.manageOffline")));
			setOpen(false);
		} catch (error) {
			setMessage(failureMessage(error, t("panel.manageOffline")));
		} finally {
			setPending(false);
		}
	}
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: {
			display: "grid",
			gap: 6
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
				variant: "outline",
				size: "sm",
				disabled: pending,
				onClick: () => {
					const next = !open;
					setOpen(next);
					if (next) load(false);
				},
				children: t("panel.selectSandbox")
			}),
			open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				role: "group",
				"aria-label": t("panel.selectSandbox"),
				style: {
					display: "grid",
					gap: 6
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
						htmlFor: "e2b-sandbox-state",
						children: t("panel.status")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
						id: "e2b-sandbox-state",
						value: state,
						disabled: pending,
						onChange: (event) => setState(event.target.value),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "",
								children: t("panel.allStates")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "running",
								children: t("panel.running")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "paused",
								children: t("panel.paused")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
						htmlFor: "e2b-project-filter",
						children: t("panel.projectFilter")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						id: "e2b-project-filter",
						value: projectId,
						disabled: pending,
						onChange: (event) => setProjectId(event.target.value)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						disabled: pending,
						onClick: () => void load(false),
						children: t("panel.search")
					}),
					items.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							display: "flex",
							gap: 8,
							alignItems: "center"
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								flex: 1,
								overflowWrap: "anywhere"
							},
							children: [
								item.sandboxId,
								" · ",
								item.templateId,
								" · ",
								item.state
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
							variant: "outline",
							size: "sm",
							disabled: pending,
							onClick: () => void choose(item.sandboxId),
							children: t("panel.connect")
						})]
					}, item.sandboxId)),
					nextToken && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						variant: "outline",
						size: "sm",
						disabled: pending,
						onClick: () => void load(true),
						children: t("panel.loadMore")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						disabled: pending,
						onClick: () => void createFromPreset(),
						children: t("panel.createFromPreset")
					})
				]
			}),
			message && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "alert",
				children: message
			})
		]
	});
}
// src/client/observability-result.tsx
const mono = {
	margin: 0,
	overflowX: "auto",
	fontFamily: "var(--dsw-font-mono)"
};
function ObservationResultView({ result, t }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: {
			display: "grid",
			gap: 8,
			minWidth: 0,
			font: "var(--dsw-font-xs-13)"
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
				style: {
					display: "grid",
					gridTemplateColumns: "auto minmax(0,1fr)",
					gap: "3px 10px",
					margin: 0
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("obs.source") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						style: { margin: 0 },
						children: result.source
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("obs.queriedAt") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						style: { margin: 0 },
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("time", {
							dateTime: result.queriedAt,
							children: formatUtc(result.queriedAt)
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("obs.scope") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						style: { margin: 0 },
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: result.kind === "usage" ? result.aggregateScope ?? "—" : result.sandboxId })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("obs.range") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", {
						style: { margin: 0 },
						children: [
							formatUtc(result.range.start),
							" – ",
							formatUtc(result.range.end)
						]
					})
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				role: result.status === "ready" || result.status === "empty" ? "status" : "alert",
				children: [
					statusText(result.status, t),
					" ",
					result.message
				]
			}),
			result.kind === "metrics" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MetricsView, {
				result,
				t
			}),
			result.kind === "logs" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LogsView, {
				result,
				t
			}),
			result.kind === "usage" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					role: "note",
					children: t("obs.aggregateDisclaimer")
				}),
				!!result.missingUsageNames?.length && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
					role: "status",
					children: [
						t("obs.missingTotals"),
						"　",
						result.missingUsageNames.join(", ")
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					"aria-label": t("obs.usageChart"),
					style: mono,
					children: t("obs.usageChart") + "\n" + t("obs.columns") + "\n" + (result.measurements?.map((item) => item.dimension + "=" + item.dimensionValue + "  " + item.usageName + "  " + (item.total ?? "—") + " " + item.unit).join("\n") || "—")
				})
			] }),
			result.requiredCapability && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: [
				t("obs.required"),
				"　",
				result.requiredCapability
			] })
		]
	});
}
function MetricsView({ result, t }) {
	const latest = result.samples.at(-1);
	const native = result.periodSeconds !== void 0;
	const memory = (sample) => native ? percent(sample?.memoryPercent) : metricBytes(sample?.memoryUsedBytes, sample?.memoryTotalBytes);
	const disk = (sample) => native ? percent(sample?.diskPercent) : metricBytes(sample?.diskUsedBytes, sample?.diskTotalBytes);
	const graph = result.samples.slice(-12).map((sample) => [
		formatUtc(sample.timestamp),
		percent(sample.cpuPercent).padStart(7),
		memory(sample),
		disk(sample)
	].join(" │ ")).join("\n");
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: {
			display: "grid",
			gap: 6
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				t("obs.allocation"),
				"　",
				result.allocation?.cpuCount ?? "—",
				" vCPU　",
				result.allocation?.memoryMB === void 0 ? "—" : result.allocation.memoryMB.toLocaleString() + " MiB",
				result.allocationUnavailable ? " · " + t("obs.allocationUnavailable") : ""
			] }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				t("obs.current"),
				"　",
				latest ? formatUtc(latest.timestamp) : t("obs.noSample")
			] }),
			native && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				t("obs.period"),
				"　",
				result.periodSeconds
			] }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				"CPU ",
				percent(latest?.cpuPercent),
				"　",
				t("obs.memory"),
				" ",
				memory(latest),
				"　",
				t("obs.disk"),
				" ",
				disk(latest)
			] }),
			!!result.missingFields?.length && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				role: "status",
				children: [
					t("obs.missing"),
					"　",
					result.missingFields.join(", ")
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				"aria-label": t("obs.cpuChart"),
				style: mono,
				children: [
					t("obs.cpuChart"),
					"CPU",
					t("obs.memory"),
					t("obs.disk")
				].join(" │ ") + "\n" + (graph || "—")
			})
		]
	});
}
function LogsView({ result, t }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: {
			display: "grid",
			gap: 4
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
				t("obs.keyword"),
				"　",
				result.keyword || t("obs.anyKeyword")
			] }),
			result.truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "status",
				children: t("obs.truncated")
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				"aria-label": t("obs.logs"),
				style: {
					...mono,
					maxHeight: 260,
					whiteSpace: "pre-wrap"
				},
				children: result.logs.length > 0 ? result.logs.map((log) => formatUtc(log.timestamp) + " │ " + log.level.padEnd(7) + " " + log.message).join("\n") : formatUtc(result.queriedAt) + " │ " + statusText(result.status, t)
			})
		]
	});
}
function metricBytes(value, total) {
	return (value === void 0 ? "—" : formatBytes(value)) + " / " + (total === void 0 ? "—" : formatBytes(total));
}
function formatBytes(value) {
	return (value / 1024 ** 3).toFixed(2) + " GiB";
}
function percent(value) {
	return value === void 0 ? "—" : value.toFixed(1) + "%";
}
function formatUtc(value) {
	const date = new Date(value);
	return Number.isFinite(date.getTime()) ? date.toISOString().replace("T", " ").replace("Z", " UTC") : "—";
}
function statusText(status, t) {
	return t("obs." + status);
}
// src/client/observability-range.ts
function observationRange(kind, duration, start, end, now) {
	const endTime = duration === -1 ? Date.parse(end.endsWith("Z") ? end : end + "Z") : kind === "usage" ? Math.floor(now / 36e5) * 36e5 : Math.floor(now / 1e3) * 1e3;
	const startTime = duration === -1 ? Date.parse(start.endsWith("Z") ? start : start + "Z") : endTime - duration;
	if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || startTime < 0 || startTime >= endTime || endTime > now) return void 0;
	if (kind === "usage" && (endTime - startTime > 6048e5 || startTime % 36e5 || endTime % 36e5 || endTime > Math.floor(now / 36e5) * 36e5)) return void 0;
	return {
		start: startTime,
		end: endTime
	};
}
// src/client/observability-panel.tsx
function ObservabilityPanel({ sessionId, sandboxId, selectionId, observe, t }) {
	const [tab, setTab] = (0, react.useState)("metrics");
	const [rangeMs, setRangeMs] = (0, react.useState)(18e5);
	const [start, setStart] = (0, react.useState)("");
	const [end, setEnd] = (0, react.useState)("");
	const [keyword, setKeyword] = (0, react.useState)("");
	const [result, setResult] = (0, react.useState)();
	const [resultScope, setResultScope] = (0, react.useState)("");
	const scope = JSON.stringify([
		sessionId,
		sandboxId,
		selectionId
	]);
	const [pending, setPending] = (0, react.useState)(false);
	const [failed, setFailed] = (0, react.useState)(false);
	const [invalid, setInvalid] = (0, react.useState)(false);
	const request = (0, react.useRef)(void 0);
	function clear() {
		request.current?.abort();
		request.current = void 0;
		setPending(false);
		setFailed(false);
		setInvalid(false);
		setResult(void 0);
	}
	(0, react.useEffect)(() => {
		clear();
		return () => {
			request.current?.abort();
			request.current = void 0;
		};
	}, [
		sessionId,
		sandboxId,
		selectionId
	]);
	async function query() {
		clear();
		const range = observationRange(tab, rangeMs, start, end, Date.now());
		if (!range) {
			setInvalid(true);
			return;
		}
		const controller = new AbortController();
		request.current = controller;
		setPending(true);
		try {
			const response = await observe(sessionId, sandboxId, selectionId, {
				kind: tab,
				range,
				keyword: tab === "logs" ? keyword.trim() : ""
			}, AbortSignal.any([controller.signal, AbortSignal.timeout(3e4)]));
			if (request.current !== controller || controller.signal.aborted) return;
			if (!response.ok || response.value.kind !== tab || response.value.kind !== "usage" && response.value.sandboxId !== sandboxId) setFailed(true);
			else {
				setResult(response.value);
				setResultScope(scope);
			}
		} catch {
			if (request.current === controller && !controller.signal.aborted) setFailed(true);
		} finally {
			if (request.current === controller) {
				request.current = void 0;
				setPending(false);
			}
		}
	}
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: {
			display: "grid",
			minWidth: 0,
			width: "100%",
			gap: 10,
			padding: "8px 0 4px"
		},
		"aria-label": t("obs.title"),
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				role: "tablist",
				"aria-label": t("obs.title"),
				style: {
					display: "flex",
					gap: 6,
					flexWrap: "wrap"
				},
				children: [
					"metrics",
					"logs",
					"usage"
				].map((kind) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
					size: "sm",
					variant: "outline",
					role: "tab",
					"aria-selected": tab === kind,
					onClick: () => {
						clear();
						setTab(kind);
						if (kind === "usage" && rangeMs > 0 && rangeMs < 36e5) setRangeMs(216e5);
					},
					children: t(kind === "metrics" ? "obs.metrics" : kind === "logs" ? "obs.logs" : "obs.usage")
				}, kind))
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					alignItems: "end",
					gap: 8,
					flexWrap: "wrap"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "grid",
							gap: 3
						},
						children: [t("obs.range"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							"aria-label": t("obs.range"),
							value: rangeMs,
							onChange: (event) => {
								clear();
								setRangeMs(Number(event.target.value));
							},
							children: [
								tab !== "usage" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: 18e5,
									children: t("obs.last30m")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: 216e5,
									children: t("obs.last6h")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: 864e5,
									children: t("obs.last24h")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: -1,
									children: t("obs.custom")
								})
							]
						})]
					}),
					rangeMs === -1 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [t("obs.start"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						type: "datetime-local",
						"aria-label": t("obs.start"),
						value: start,
						placeholder: "YYYY-MM-DDTHH:mmZ",
						onChange: (event) => {
							clear();
							setStart(event.target.value);
						}
					})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [t("obs.end"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						type: "datetime-local",
						"aria-label": t("obs.end"),
						value: end,
						placeholder: "YYYY-MM-DDTHH:mmZ",
						onChange: (event) => {
							clear();
							setEnd(event.target.value);
						}
					})] })] }),
					tab === "logs" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "grid",
							gap: 3
						},
						children: [t("obs.keyword"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							"aria-label": t("obs.keyword"),
							value: keyword,
							maxLength: 256,
							onChange: (event) => {
								clear();
								setKeyword(event.target.value);
							}
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
						size: "sm",
						variant: "outline",
						disabled: pending,
						onClick: () => void query(),
						children: pending ? t("obs.loading") : t("obs.query")
					})
				]
			}),
			tab === "usage" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("obs.usageRange") }),
			invalid && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "alert",
				children: t("obs.invalidRange")
			}),
			failed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "alert",
				children: t("obs.remoteFailed")
			}),
			pending && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "status",
				children: t("obs.loading")
			}),
			!result && !failed && !pending && !invalid && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "status",
				children: t("obs.noQuery")
			}),
			resultScope === scope && result?.kind === tab && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ObservationResultView, {
				result,
				t
			})
		]
	});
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
function SandboxDetails({ panelSessionId, usePanel, manage, list, connect, create, observe, taskRemote, taskLocale, t }) {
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
		style: { padding: "4px 6px 8px 30px" },
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SandboxSelector, {
			sessionId: frame.sessionId,
			list,
			connect,
			create,
			t
		})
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
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SandboxSelector, {
				sessionId: frame.sessionId,
				list,
				connect,
				create,
				t
			}),
			selectionId && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Controls, {
				t,
				state: sandbox.state,
				endAt: sandbox.endAt,
				id: sandbox.sandboxId,
				run: (action, timeoutMs, signal) => manage(frame.sessionId, sandbox.sandboxId, selectionId, action, timeoutMs, signal)
			}, selectionId),
			selectionId && taskRemote && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TaskMenu, {
				sessionId: frame.sessionId,
				sandboxId: sandbox.sandboxId,
				selectionId,
				endAt: sandbox.endAt,
				remote: taskRemote,
				locale: taskLocale(),
				tasksEnabled: sandbox.state === "running",
				children: observe && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ObservabilityPanel, {
					sessionId: frame.sessionId,
					sandboxId: sandbox.sandboxId,
					selectionId,
					observe,
					t
				})
			}, "tasks-" + selectionId)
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
		list: (...args) => ctx.remote.e2bSandboxPanel.list(...args),
		connect: (...args) => ctx.remote.e2bSandboxPanel.connect(...args),
		create: (...args) => ctx.remote.e2bSandboxPanel.create(...args),
		observe: (...args) => ctx.remote.e2bSandboxPanel.observe(...args),
		taskRemote: {
			list: (...args) => ctx.remote.e2bSandboxTasks.list(...args),
			manage: (...args) => ctx.remote.e2bSandboxTasks.manage(...args),
			watch: (...args) => ctx.remote.e2bSandboxTasks.watch(...args)
		},
		taskLocale: () => ctx.locale.getSnapshot().active.startsWith("zh") ? "zh" : "en"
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
			descriptors: [...panelDescriptors, ...taskDescriptors]
		});
		scope.inject(["remote.e2bSandboxPanel", "remote.e2bSandboxTasks"], (client) => {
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