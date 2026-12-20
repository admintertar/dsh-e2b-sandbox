/** English and Chinese E2B settings copy. */

export type E2bSettingsKey =
  | 'cli.title' | 'cli.command' | 'cli.copy' | 'cli.copying' | 'cli.copied' | 'cli.copyFailed' | 'cli.select'
  | 'cli.paused' | 'cli.expired' | 'cli.deadline' | 'cli.unknown' | 'cli.missing' | 'cli.keyHint' | 'cli.aliyunHint'
  | 'invalidRegion'
  | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint'
  | 'timeoutMs' | 'timeoutHint' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey'
  | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt'
  | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying'
  | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second'
  | 'panel.pauseButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning'
  | 'panel.manageFailed' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying'
  | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates'
  | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other'
  | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout'

export const en: Record<E2bSettingsKey, string> = {
  'cli.title': 'Local command-line connection', 'cli.command': 'Sandbox connection command',
  'cli.copy': 'Copy connection command', 'cli.copying': 'Copying…', 'cli.copied': 'Connection command copied.',
  'cli.copyFailed': 'Clipboard unavailable. Select the entire command and copy it manually.', 'cli.select': 'Select all',
  'cli.paused': 'This sandbox is paused. Resume it before connecting.',
  'cli.expired': 'This sandbox has expired or been deleted and cannot be connected.',
  'cli.deadline': 'The expected expiry time has passed. Wait for the sandbox state to be verified.',
  'cli.unknown': 'Wait for the sandbox state and expiry time to be verified.',
  'cli.missing': 'Connection information is incomplete. Reconnect the sandbox.',
  'cli.keyHint': 'Configure E2B_API_KEY for the same Team in your local terminal first. After connecting, exit closes the local session and the sandbox keeps running.',
  'cli.aliyunHint': 'Alibaba Cloud CLI example version. Install with npm install -g @e2b/cli@2.20.0.',
  invalidRegion: 'Use an Alibaba Cloud HTTPS API URL and sandbox domain in the same region. For other services, use Custom E2B.',
  title: 'E2B Sandbox', provider: 'Sandbox service', aliyun: 'Alibaba Cloud', custom: 'Custom E2B',
  invalidOther: 'Check the fields in the other service profile before saving.',
  customUrlHint: 'Control API URL for your E2B service.', customDomainHint: 'Domain used for sandbox hosts, without a scheme.',
  customTemplateHint: 'Use a template available on this service.',
  apiUrl: 'API URL', apiUrlHint: 'Aliyun default: https://api.cn-hangzhou.sandbox.aliyuncs.com. The region is encoded in this URL.',
  domain: 'Sandbox domain', domainHint: 'Aliyun default: cn-hangzhou.sandbox.aliyuncs.com. Enter the domain without a scheme.',
  template: 'Template ID', templateHint: 'New sandboxes use this template. Aliyun default: code-interpreter-v1.',
  timeoutMs: 'Timeout (ms)', timeoutHint: 'Default sandbox lifetime. Use a positive integer of at least 1000.',
  apiKey: 'API key', apiKeyHint: 'Stored by DSH credentials. This value is never returned to the browser after saving.',
  apiKeySet: 'Configured', apiKeyUnset: 'Not configured', clearKey: 'Clear API key', overridden: 'Overridden', reset: 'Reset to default',
  'panel.paused': 'Paused', 'panel.unknown': 'Unable to verify', 'panel.operations': 'operations',
  'panel.status': 'Status', 'panel.remaining': 'Time left', 'panel.current': 'Current operation',
  'panel.lastState': 'Last verified', 'panel.retrying': 'Checking again automatically…',
  'panel.day': 'd', 'panel.hour': 'h', 'panel.minute': 'm', 'panel.second': 's',
  'panel.pauseButton': 'Pause', 'panel.destroyButton': 'Destroy', 'panel.confirmDestroy': 'Confirm destroy',
  'panel.cancel': 'Cancel', 'panel.destroyWarning': 'Permanently destroy this sandbox?',
  'panel.manageFailed': 'The operation failed. Try again later.', 'panel.busy': 'Another operation is in progress.',
  'panel.stale': 'Sandbox selection has changed.', 'panel.pausing': 'Pausing…', 'panel.destroying': 'Destroying…',
  'panel.target': 'Target', 'panel.region': 'Region', 'panel.endAt': 'Expires',
  'panel.running': 'Running', 'panel.done': 'Completed', 'panel.failed': 'Failed', 'panel.canceled': 'Canceled',
  'panel.duplicates': 'Duplicate files found', 'panel.create': 'Create sandbox',
  'panel.connect': 'Connect sandbox', 'panel.list': 'List sandboxes', 'panel.info': 'Check sandbox',
  'panel.pause': 'Pause sandbox', 'panel.resume': 'Resume sandbox', 'panel.destroy': 'Destroy sandbox',
  'panel.run': 'Run command', 'panel.read': 'Read file',
  'panel.write': 'Write file', 'panel.upload': 'Upload workspace', 'panel.other': 'E2B operation',
  save: 'Save', saving: 'Saving…', saveFailed: 'The settings were not accepted. Review them and retry.', readOnly: 'This deployment stores settings read-only.',
  unavailable: 'The Host plugin is not loaded.', invalidEndpoint: 'Enter an HTTP(S) API URL and a hostname-only sandbox domain.', invalidTimeout: 'Enter a positive integer of at least 1000.',
}

export const zh: Record<E2bSettingsKey, string> = {
  'cli.title': '本机命令行连接', 'cli.command': '沙箱连接命令',
  'cli.copy': '复制连接命令', 'cli.copying': '复制中…', 'cli.copied': '已复制连接命令。',
  'cli.copyFailed': '剪贴板不可用，请全选命令并手动复制。', 'cli.select': '全选',
  'cli.paused': '沙箱已暂停，请先恢复沙箱再连接。',
  'cli.expired': '沙箱已过期或被删除，无法连接。',
  'cli.deadline': '已达预计到期时间，正在等待确认沙箱状态。',
  'cli.unknown': '请等待确认沙箱状态和到期时间。',
  'cli.missing': '连接信息不完整，请重新连接沙箱。',
  'cli.keyHint': '请先在本机终端配置同 Team 的 E2B_API_KEY。连接后输入 exit 退出本地会话，沙箱继续运行。',
  'cli.aliyunHint': '阿里云 CLI 示例版本，可运行 npm install -g @e2b/cli@2.20.0 安装。',
  invalidRegion: '请填写同一地域的阿里云 HTTPS API 地址和沙箱域名。其他服务请选择「自定义 E2B」。',
  title: 'E2B 沙箱', provider: '沙箱服务', aliyun: '阿里云极速版', custom: '自定义 E2B',
  invalidOther: '请检查另一组服务配置中的无效字段后再保存。',
  customUrlHint: '填写兼容 E2B 的服务 API 地址。', customDomainHint: '填写沙箱主机域名，省略协议头。',
  customTemplateHint: '填写该服务提供的沙箱模板 ID。',
  apiUrl: 'API URL', apiUrlHint: '阿里云默认值为 https://api.cn-hangzhou.sandbox.aliyuncs.com，地域编码在 URL 中。',
  domain: 'Sandbox 域名', domainHint: '阿里云默认值为 cn-hangzhou.sandbox.aliyuncs.com，请勿填写协议头。',
  template: '模板 ID', templateHint: '创建新沙箱时使用此模板，阿里云默认值为 code-interpreter-v1。',
  timeoutMs: '超时时间（毫秒）', timeoutHint: '新建沙箱的默认生命周期，须为不小于 1000 的正整数。',
  apiKey: 'API Key', apiKeyHint: '通过 DSH 凭据服务保存。保存后不会向浏览器返回密钥值。',
  apiKeySet: '已配置', apiKeyUnset: '未配置', clearKey: '清除 API Key', overridden: '已覆盖', reset: '恢复默认',
  'panel.paused': '已暂停', 'panel.unknown': '无法确认状态', 'panel.operations': '项操作',
  'panel.status': '状态', 'panel.remaining': '剩余时间', 'panel.current': '当前操作',
  'panel.lastState': '上次确认', 'panel.retrying': '正在自动重试…',
  'panel.day': '天', 'panel.hour': '小时', 'panel.minute': '分', 'panel.second': '秒',
  'panel.pauseButton': '暂停', 'panel.destroyButton': '销毁', 'panel.confirmDestroy': '确认销毁',
  'panel.cancel': '取消', 'panel.destroyWarning': '确定永久销毁以下沙箱吗？',
  'panel.manageFailed': '操作失败，请稍后重试。', 'panel.busy': '已有操作正在进行。',
  'panel.stale': '当前沙箱已变更。', 'panel.pausing': '正在暂停…', 'panel.destroying': '正在销毁…',
  'panel.target': '操作目标', 'panel.region': '地域', 'panel.endAt': '到期时间',
  'panel.running': '运行中', 'panel.done': '已完成', 'panel.failed': '失败', 'panel.canceled': '已取消',
  'panel.duplicates': '发现重复文件', 'panel.create': '创建沙箱',
  'panel.connect': '连接沙箱', 'panel.list': '列出沙箱', 'panel.info': '查询沙箱',
  'panel.pause': '暂停沙箱', 'panel.resume': '恢复沙箱', 'panel.destroy': '销毁沙箱',
  'panel.run': '执行命令', 'panel.read': '读取文件',
  'panel.write': '写入文件', 'panel.upload': '上传工作区', 'panel.other': 'E2B 操作',
  save: '保存', saving: '保存中…', saveFailed: '设置未被接受，请检查后重试。', readOnly: '此部署的设置为只读。',
  unavailable: 'Host 插件尚未加载。', invalidEndpoint: '请输入 HTTP(S) API URL 和只包含主机名的 Sandbox 域名。', invalidTimeout: '请输入不小于 1000 的正整数。',
}
