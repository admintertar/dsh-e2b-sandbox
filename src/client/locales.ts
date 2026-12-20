/** English and Chinese E2B settings copy. */

export type E2bSettingsKey =
  | 'panel.background'
  | 'invalidRegion'
  | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint'
  | 'timeoutMs' | 'timeoutHint' | 'timeoutAction' | 'timeoutActionHint' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'invalidLifecyclePolicy'
  | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey'
  | 'projectId' | 'projectIdHint' | 'invalidProjectId' | 'cpuCount' | 'memoryMB' | 'sizeHint' | 'invalidSize'
  | 'environment' | 'environmentHint'
  | 'allowInternetAccess' | 'allowOut' | 'denyOut' | 'networkTargetsHint' | 'customCapabilitiesUnknown'
  | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt'
  | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying'
  | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second'
  | 'panel.pauseButton' | 'panel.resumeButton' | 'panel.renewButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning'
  | 'panel.resuming' | 'panel.renewTitle' | 'panel.renewForMinutes' | 'panel.renewCustomMinutes' | 'panel.renewEstimated' | 'panel.renewShortens' | 'panel.renewExpiryUnknown' | 'panel.confirmShorten' | 'panel.keepCurrent' | 'panel.renewConfirm' | 'panel.renewing' | 'panel.renewed'
  | 'panel.manageFailed' | 'panel.manageDenied' | 'panel.manageRejected' | 'panel.manageOffline' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying'
  | 'panel.pausedStorage' | 'panel.autoResumeHint' | 'panel.resumed'
  | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates'
  | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.renew' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other'
  | 'panel.selectSandbox' | 'panel.allStates' | 'panel.projectFilter' | 'panel.search' | 'panel.loadMore' | 'panel.createFromPreset'
  | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout'
  | 'pty.title' | 'pty.tab' | 'pty.new' | 'pty.empty' | 'pty.output' | 'pty.input' | 'pty.inputPlaceholder' | 'pty.agentInput' | 'pty.otherInput'
  | 'pty.takeover' | 'pty.return' | 'pty.close' | 'pty.detach' | 'pty.detached' | 'pty.kill' | 'pty.terminated' | 'pty.terminateFailed' | 'pty.listFailed' | 'pty.exitCode'
  | 'pty.connecting' | 'pty.connected' | 'pty.disconnected'
  | 'pty.reconnecting' | 'pty.reconnect' | 'pty.userInput' | 'pty.readOnly' | 'pty.paused' | 'pty.expired' | 'pty.invalid' | 'pty.exited'
  | 'pty.createFailed' | 'pty.takenOver' | 'pty.leaseHeld' | 'pty.returned' | 'pty.inputRejected' | 'pty.closed' | 'pty.outputGap'
  | 'pty.credentialRevoked' | 'pty.identityUnverified' | 'pty.connectionLost'

export const en: Record<E2bSettingsKey, string> = {
  'panel.background': 'Manage background tasks',
  invalidRegion: 'Use an Alibaba Cloud HTTPS API URL and sandbox domain in the same region. For other services, use Custom E2B.',
  title: 'E2B Sandbox', provider: 'Sandbox service', aliyun: 'Alibaba Cloud', custom: 'Custom E2B',
  invalidOther: 'Check the fields in the other service profile before saving.',
  customUrlHint: 'Control API URL for your E2B service.', customDomainHint: 'Domain used for sandbox hosts, without a scheme.',
  customTemplateHint: 'Use a template available on this service.',
  apiUrl: 'API URL', apiUrlHint: 'Aliyun default: https://api.cn-hangzhou.sandbox.aliyuncs.com. The region is encoded in this URL.',
  domain: 'Sandbox domain', domainHint: 'Aliyun default: cn-hangzhou.sandbox.aliyuncs.com. Enter the domain without a scheme.',
  template: 'Template ID', templateHint: 'New sandboxes use this template. Aliyun default: code-interpreter-v1.',
  projectId: 'Project marker', projectIdHint: 'Non-secret metadata used to find this project’s sandboxes.', invalidProjectId: 'Use a project marker no longer than 256 characters.',
  cpuCount: 'CPU count', memoryMB: 'Memory (MiB)', sizeHint: 'Positive integer. The service validates availability and quota.', invalidSize: 'Enter a positive integer.',
  environment: 'Environment variables', environmentHint: 'One NAME=value per line. For secrets, use NAME=@credential:DSH_REFERENCE.',
  allowInternetAccess: 'Allow public internet access', allowOut: 'Allowed outbound targets', denyOut: 'Denied outbound targets',
  networkTargetsHint: 'Comma- or space-separated hostnames, IP addresses or CIDR ranges. The service validates the targets.',
  customCapabilitiesUnknown: 'Capabilities for this custom service are unverified. Template availability is checked when creating a sandbox. Size and network controls are hidden.',
  timeoutMs: 'Timeout (ms)', timeoutHint: 'Default sandbox lifetime. Use a positive integer of at least 1000.',
  timeoutAction: 'When the sandbox times out', timeoutActionHint: 'Timeout pause depends on service support and may still incur storage charges.',
  timeoutKill: 'Destroy', timeoutPause: 'Pause', autoResume: 'Resume when a request arrives',
  autoResumeHint: 'Available only with pause policy and service support.', invalidLifecyclePolicy: 'Automatic resume requires the pause timeout policy.',
  apiKey: 'API key', apiKeyHint: 'Stored by DSH credentials. This value is never returned to the browser after saving.',
  apiKeySet: 'Configured', apiKeyUnset: 'Not configured', clearKey: 'Clear API key', overridden: 'Overridden', reset: 'Reset to default',
  'panel.paused': 'Paused', 'panel.unknown': 'Unable to verify', 'panel.operations': 'operations',
  'panel.status': 'Status', 'panel.remaining': 'Time left', 'panel.current': 'Current operation',
  'panel.lastState': 'Last verified', 'panel.retrying': 'Checking again automatically…',
  'panel.day': 'd', 'panel.hour': 'h', 'panel.minute': 'm', 'panel.second': 's',
  'panel.pauseButton': 'Pause', 'panel.resumeButton': 'Resume sandbox', 'panel.renewButton': 'Renew', 'panel.confirmDestroy': 'Confirm destroy',
  'panel.cancel': 'Cancel', 'panel.destroyButton': 'Destroy sandbox', 'panel.destroyWarning': 'Permanently destroy this sandbox?',
  'panel.resuming': 'Resuming…', 'panel.renewTitle': 'Renew sandbox', 'panel.renewForMinutes': 'Keep for (minutes)',
  'panel.renewCustomMinutes': 'Custom minutes', 'panel.renewEstimated': 'Estimated expiry',
  'panel.renewShortens': 'This shortens remaining time', 'panel.renewExpiryUnknown': 'Current expiry cannot be confirmed. Confirm renewal to continue.', 'panel.confirmShorten': 'Confirm shorten',
  'panel.keepCurrent': 'Keep current duration', 'panel.renewConfirm': 'Confirm renewal',
  'panel.renewing': 'Renewing…', 'panel.renewed': 'Renewed',
  'panel.manageFailed': 'The operation failed. Try again later.', 'panel.busy': 'Another operation is in progress.',
  'panel.manageDenied': 'The service denied this operation. Check account permissions and whether pause/resume is enabled.',
  'panel.manageRejected': 'The service rejected this lifecycle setting. Check the allowed duration, policy and account limits.',
  'panel.manageOffline': 'The connection was interrupted. The last confirmed expiry is shown while the sandbox is checked again.',
  'panel.pausedStorage': 'Paused sandboxes may incur storage charges under the service provider’s rules.',
  'panel.autoResumeHint': 'With automatic resume enabled, a request can wake this sandbox.',
  'panel.resumed': 'The sandbox has resumed.',
  'panel.stale': 'Sandbox selection has changed.', 'panel.pausing': 'Pausing…', 'panel.destroying': 'Destroying…',
  'panel.target': 'Target', 'panel.region': 'Region', 'panel.endAt': 'Expires',
  'panel.running': 'Running', 'panel.done': 'Completed', 'panel.failed': 'Failed', 'panel.canceled': 'Canceled',
  'panel.duplicates': 'Duplicate files found', 'panel.create': 'Create sandbox',
  'panel.connect': 'Connect sandbox', 'panel.list': 'List sandboxes', 'panel.info': 'Check sandbox',
  'panel.pause': 'Pause sandbox', 'panel.resume': 'Resume sandbox', 'panel.renew': 'Renew sandbox', 'panel.destroy': 'Destroy sandbox',
  'panel.run': 'Run command', 'panel.read': 'Read file',
  'panel.write': 'Write file', 'panel.upload': 'Upload workspace', 'panel.other': 'E2B operation',
  'panel.selectSandbox': 'Choose sandbox', 'panel.allStates': 'All states', 'panel.projectFilter': 'Project marker',
  'panel.search': 'Search', 'panel.loadMore': 'Load more', 'panel.createFromPreset': 'Create from saved preset',
  save: 'Save', saving: 'Saving…', saveFailed: 'The settings were not accepted. Review them and retry.', readOnly: 'This deployment stores settings read-only.',
  unavailable: 'The Host plugin is not loaded.', invalidEndpoint: 'Enter an HTTP(S) API URL and a hostname-only sandbox domain.', invalidTimeout: 'Enter a positive integer of at least 1000.',
  'pty.title': 'Interactive terminals', 'pty.tab': 'PTY', 'pty.new': 'New terminal', 'pty.empty': 'No terminal is open.',
  'pty.output': 'Terminal output', 'pty.input': 'Terminal input', 'pty.inputPlaceholder': 'Acquire input control to type',
  'pty.takeover': 'Take over input', 'pty.return': 'Release input lease', 'pty.close': 'Close tab',
  'pty.detach': 'Disconnect observation', 'pty.detached': 'Observation disconnected. The PTY remains available.',
  'pty.kill': 'Terminate PTY', 'pty.terminated': 'PTY termination requested.', 'pty.terminateFailed': 'Unable to terminate this PTY.',
  'pty.listFailed': 'Unable to list PTYs.', 'pty.exitCode': 'Exit code',
  'pty.connecting': 'Connecting…', 'pty.connected': 'Connected', 'pty.disconnected': 'Disconnected', 'pty.reconnecting': 'Reconnecting…', 'pty.reconnect': 'Reconnect',
  'pty.userInput': 'You control input', 'pty.readOnly': 'Read-only observation', 'pty.paused': 'Sandbox paused', 'pty.expired': 'Terminal expired',
  'pty.invalid': 'Terminal identity could not be verified', 'pty.exited': 'Terminal exited', 'pty.createFailed': 'Unable to create terminal.',
  'pty.takenOver': 'Input control acquired.', 'pty.leaseHeld': 'Another input holder is active.', 'pty.returned': 'Input lease released. The Agent can acquire it again.',
  'pty.inputRejected': 'Input was rejected because the terminal state changed.', 'pty.closed': 'Observation closed.',
  'pty.agentInput': 'Agent controls input', 'pty.otherInput': 'Another viewer controls input',
  'pty.outputGap': 'Earlier terminal output was trimmed.',
  'pty.credentialRevoked': 'Credentials were revoked. Reconnect to a verified sandbox.',
  'pty.identityUnverified': 'The PTY PID or working directory could not be verified.',
  'pty.connectionLost': 'Connection lost. Reconnecting to the same PTY…',
}

export const zh: Record<E2bSettingsKey, string> = {
  'panel.background': '管理后台任务',
  invalidRegion: '请填写同一地域的阿里云 HTTPS API 地址和沙箱域名。其他服务请选择「自定义 E2B」。',
  title: 'E2B 沙箱', provider: '沙箱服务', aliyun: '阿里云极速版', custom: '自定义 E2B',
  invalidOther: '请检查另一组服务配置中的无效字段后再保存。',
  customUrlHint: '填写兼容 E2B 的服务 API 地址。', customDomainHint: '填写沙箱主机域名，省略协议头。',
  customTemplateHint: '填写该服务提供的沙箱模板 ID。',
  apiUrl: 'API URL', apiUrlHint: '阿里云默认值为 https://api.cn-hangzhou.sandbox.aliyuncs.com，地域编码在 URL 中。',
  domain: 'Sandbox 域名', domainHint: '阿里云默认值为 cn-hangzhou.sandbox.aliyuncs.com，请勿填写协议头。',
  template: '模板 ID', templateHint: '创建新沙箱时使用此模板，阿里云默认值为 code-interpreter-v1。',
  projectId: '项目标记', projectIdHint: '仅用于查找项目沙箱的非敏感 metadata。', invalidProjectId: '项目标记不能超过 256 个字符。',
  cpuCount: 'CPU 数量', memoryMB: '内存（MiB）', sizeHint: '填写正整数，可用规格和配额由服务校验。', invalidSize: '请输入正整数。',
  environment: '环境变量', environmentHint: '每行一个 NAME=value。敏感值使用 NAME=@credential:DSH_REFERENCE 引用 DSH 凭据。',
  allowInternetAccess: '允许访问公网', allowOut: '允许出站目标', denyOut: '拒绝出站目标',
  networkTargetsHint: '以逗号或空格分隔主机名、IP 地址或 CIDR 网段，服务将校验目标。',
  customCapabilitiesUnknown: '自定义服务的能力尚未验证。创建时由服务检查模板可用性，暂不开放规格和网络配置。',
  timeoutMs: '超时时间（毫秒）', timeoutHint: '新建沙箱的默认生命周期，须为不小于 1000 的正整数。',
  timeoutAction: '到期处理', timeoutActionHint: '到期暂停取决于服务商支持，暂停期间可能仍产生存储费用。',
  timeoutKill: '销毁', timeoutPause: '暂停', autoResume: '收到请求时自动恢复',
  autoResumeHint: '需同时选择暂停策略，并由服务商支持。', invalidLifecyclePolicy: '自动恢复必须与到期暂停策略同时启用。',
  apiKey: 'API Key', apiKeyHint: '通过 DSH 凭据服务保存。保存后不会向浏览器返回密钥值。',
  apiKeySet: '已配置', apiKeyUnset: '未配置', clearKey: '清除 API Key', overridden: '已覆盖', reset: '恢复默认',
  'panel.paused': '已暂停', 'panel.unknown': '无法确认状态', 'panel.operations': '项操作',
  'panel.status': '状态', 'panel.remaining': '剩余时间', 'panel.current': '当前操作',
  'panel.lastState': '上次确认', 'panel.retrying': '正在自动重试…',
  'panel.day': '天', 'panel.hour': '小时', 'panel.minute': '分', 'panel.second': '秒',
  'panel.pauseButton': '暂停', 'panel.resumeButton': '恢复沙箱', 'panel.renewButton': '续期', 'panel.confirmDestroy': '确认销毁',
  'panel.cancel': '取消', 'panel.destroyButton': '销毁沙箱', 'panel.destroyWarning': '确定永久销毁以下沙箱吗？',
  'panel.resuming': '正在恢复…', 'panel.renewTitle': '续期沙箱', 'panel.renewForMinutes': '从现在起保留（分钟）',
  'panel.renewCustomMinutes': '自定义分钟', 'panel.renewEstimated': '预计到期',
  'panel.renewShortens': '当前剩余时间将缩短', 'panel.renewExpiryUnknown': '当前到期时间无法确认，请再次确认后续期。', 'panel.confirmShorten': '确认缩短',
  'panel.keepCurrent': '保留当前时长', 'panel.renewConfirm': '确认续期',
  'panel.renewing': '正在续期…', 'panel.renewed': '已续期',
  'panel.manageFailed': '操作失败，请稍后重试。', 'panel.busy': '已有操作正在进行。',
  'panel.manageDenied': '服务商拒绝此操作，请检查账号权限和暂停恢复功能的开通状态。',
  'panel.manageRejected': '服务商拒绝此生命周期设置，请检查允许的时长、策略和账号配额。',
  'panel.manageOffline': '连接已中断，当前保留最近确认的到期时间，并继续复查沙箱状态。',
  'panel.pausedStorage': '暂停期间按服务商规则计收存储费用。',
  'panel.autoResumeHint': '启用自动恢复后，收到请求会唤醒此沙箱。',
  'panel.resumed': '沙箱已恢复运行。',
  'panel.stale': '当前沙箱已变更。', 'panel.pausing': '正在暂停…', 'panel.destroying': '正在销毁…',
  'panel.target': '操作目标', 'panel.region': '地域', 'panel.endAt': '到期时间',
  'panel.running': '运行中', 'panel.done': '已完成', 'panel.failed': '失败', 'panel.canceled': '已取消',
  'panel.duplicates': '发现重复文件', 'panel.create': '创建沙箱',
  'panel.connect': '连接沙箱', 'panel.list': '列出沙箱', 'panel.info': '查询沙箱',
  'panel.pause': '暂停沙箱', 'panel.resume': '恢复沙箱', 'panel.renew': '续期沙箱', 'panel.destroy': '销毁沙箱',
  'panel.run': '执行命令', 'panel.read': '读取文件',
  'panel.write': '写入文件', 'panel.upload': '上传工作区', 'panel.other': 'E2B 操作',
  'panel.selectSandbox': '选择沙箱', 'panel.allStates': '所有状态', 'panel.projectFilter': '项目标记',
  'panel.search': '查询', 'panel.loadMore': '加载更多', 'panel.createFromPreset': '按已保存预设创建',
  save: '保存', saving: '保存中…', saveFailed: '设置未被接受，请检查后重试。', readOnly: '此部署的设置为只读。',
  unavailable: 'Host 插件尚未加载。', invalidEndpoint: '请输入 HTTP(S) API URL 和只包含主机名的 Sandbox 域名。', invalidTimeout: '请输入不小于 1000 的正整数。',
  'pty.title': '交互式终端', 'pty.tab': 'PTY', 'pty.new': '新建终端', 'pty.empty': '尚未打开终端。',
  'pty.output': '终端输出', 'pty.input': '终端输入', 'pty.inputPlaceholder': '申请接管后输入',
  'pty.takeover': '申请接管', 'pty.return': '交还输入租约', 'pty.close': '关闭标签',
  'pty.detach': '断开观察', 'pty.detached': '观察已断开，PTY 仍可继续使用。',
  'pty.kill': '结束 PTY', 'pty.terminated': '已发送 PTY 结束请求。', 'pty.terminateFailed': '无法结束此 PTY。',
  'pty.listFailed': '无法列出 PTY。', 'pty.exitCode': '退出码',
  'pty.connecting': '连接中…', 'pty.connected': '已连接', 'pty.disconnected': '已断开', 'pty.reconnecting': '正在重连…', 'pty.reconnect': '重新连接',
  'pty.userInput': '你控制输入', 'pty.readOnly': '只读观察', 'pty.paused': '沙箱已暂停', 'pty.expired': '终端已过期',
  'pty.invalid': '无法确认终端身份', 'pty.exited': '终端已退出', 'pty.createFailed': '无法创建终端。',
  'pty.takenOver': '已接管输入。', 'pty.leaseHeld': '已有其他输入者。', 'pty.returned': '输入租约已释放，Agent 可以重新申请接管。',
  'pty.inputRejected': '终端状态已变化，输入被拒绝。', 'pty.closed': '已关闭此观察。',
  'pty.agentInput': 'Agent 控制输入', 'pty.otherInput': '另一位观察者控制输入',
  'pty.outputGap': '较早的终端输出已裁剪。',
  'pty.credentialRevoked': '凭据已撤销。请重新连接到已验证的沙箱。',
  'pty.identityUnverified': '无法核验 PTY PID 或工作目录。',
  'pty.connectionLost': '连接已中断，正在重连到同一 PTY…',
}
