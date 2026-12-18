/** English and Chinese E2B settings copy. */

export type E2bSettingsKey =
  | 'invalidRegion'
  | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint'
  | 'timeoutMs' | 'timeoutHint' | 'apiKeyRef' | 'apiKeyRefHint' | 'invalidApiKeyRef' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey'
  | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt'
  | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates'
  | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other'
  | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout'

export const en: Record<E2bSettingsKey, string> = {
  invalidRegion: 'Use an Alibaba Cloud HTTPS API URL and sandbox domain in the same region. For other services, use Custom E2B.',
  title: 'E2B Sandbox', provider: 'Sandbox service', aliyun: 'Alibaba Cloud', custom: 'Custom E2B',
  invalidOther: 'Check the fields in the other service profile before saving.',
  customUrlHint: 'Control API URL for your E2B service.', customDomainHint: 'Domain used for sandbox hosts, without a scheme.',
  customTemplateHint: 'Use a template available on this service.',
  apiUrl: 'API URL', apiUrlHint: 'Aliyun default: https://api.cn-hangzhou.sandbox.aliyuncs.com. The region is encoded in this URL.',
  domain: 'Sandbox domain', domainHint: 'Aliyun default: cn-hangzhou.sandbox.aliyuncs.com. Enter the domain without a scheme.',
  template: 'Template ID', templateHint: 'New sandboxes use this template. Aliyun default: code-interpreter-v1.',
  timeoutMs: 'Timeout (ms)', timeoutHint: 'Default sandbox lifetime. Use a positive integer of at least 1000.',
  apiKeyRef: 'API key credential reference', apiKeyRefHint: 'DSH credential reference name used to resolve the API key.', invalidApiKeyRef: 'Use a distinct credential reference for each profile, such as DSH_E2B_API_KEY.',
  apiKey: 'API key', apiKeyHint: 'Stored by DSH credentials. This value is never returned to the browser after saving.',
  apiKeySet: 'Configured', apiKeyUnset: 'Not configured', clearKey: 'Clear API key', overridden: 'Overridden', reset: 'Reset to default',
  'panel.paused': 'Paused', 'panel.unknown': 'Status unconfirmed', 'panel.operations': 'operations',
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
  invalidRegion: '请填写同一地域的阿里云 HTTPS API 地址和沙箱域名。其他服务请选择「自定义 E2B」。',
  title: 'E2B 沙箱', provider: '沙箱服务', aliyun: '阿里云极速版', custom: '自定义 E2B',
  invalidOther: '请检查另一组服务配置中的无效字段后再保存。',
  customUrlHint: '填写兼容 E2B 的服务 API 地址。', customDomainHint: '填写沙箱主机域名，省略协议头。',
  customTemplateHint: '填写该服务提供的沙箱模板 ID。',
  apiUrl: 'API URL', apiUrlHint: '阿里云默认值为 https://api.cn-hangzhou.sandbox.aliyuncs.com，地域编码在 URL 中。',
  domain: 'Sandbox 域名', domainHint: '阿里云默认值为 cn-hangzhou.sandbox.aliyuncs.com，请勿填写协议头。',
  template: '模板 ID', templateHint: '创建新沙箱时使用此模板，阿里云默认值为 code-interpreter-v1。',
  timeoutMs: '超时时间（毫秒）', timeoutHint: '新建沙箱的默认生命周期，须为不小于 1000 的正整数。',
  apiKeyRef: 'API Key 凭据引用', apiKeyRefHint: '用于从 DSH 凭据服务读取 API Key 的引用名称。', invalidApiKeyRef: '请为两组服务分别指定不同的凭据引用，如 DSH_E2B_API_KEY。',
  apiKey: 'API Key', apiKeyHint: '通过 DSH 凭据服务保存。保存后不会向浏览器返回密钥值。',
  apiKeySet: '已配置', apiKeyUnset: '未配置', clearKey: '清除 API Key', overridden: '已覆盖', reset: '恢复默认',
  'panel.paused': '已暂停', 'panel.unknown': '状态待确认', 'panel.operations': '项操作',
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
