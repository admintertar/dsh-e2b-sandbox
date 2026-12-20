/** English and Chinese E2B settings copy. */

export type E2bSettingsKey =
  | 'invalidRegion'
  | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint'
  | 'timeoutMs' | 'timeoutHint' | 'timeoutAction' | 'timeoutActionHint' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'invalidLifecyclePolicy'
  | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey'
  | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt'
  | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying'
  | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second'
  | 'panel.pauseButton' | 'panel.resumeButton' | 'panel.renewButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning'
  | 'panel.resuming' | 'panel.renewTitle' | 'panel.renewForMinutes' | 'panel.renewCustomMinutes' | 'panel.renewEstimated' | 'panel.renewShortens' | 'panel.renewExpiryUnknown' | 'panel.confirmShorten' | 'panel.keepCurrent' | 'panel.renewConfirm' | 'panel.renewing' | 'panel.renewed'
  | 'panel.manageFailed' | 'panel.manageDenied' | 'panel.manageRejected' | 'panel.manageOffline' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying'
  | 'panel.pausedStorage' | 'panel.autoResumeHint' | 'panel.resumed'
  | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates'
  | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.renew' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other'
  | 'code.title' | 'code.close' | 'code.sandbox' | 'code.noSandbox' | 'code.select' | 'code.name' | 'code.language' | 'code.create' | 'code.refresh' | 'code.empty' | 'code.restart' | 'code.release' | 'code.cancel' | 'code.confirm' | 'code.confirmRestart' | 'code.confirmRelease' | 'code.restartWarning' | 'code.releaseWarning' | 'code.created' | 'code.restarted' | 'code.released' | 'code.refreshed' | 'code.failed' | 'code.ready' | 'code.running' | 'code.restarting' | 'code.releasing' | 'code.missing' | 'code.verified' | 'code.unavailable' | 'code.unknown' | 'code.preparing' | 'code.run' | 'code.source' | 'code.traceback' | 'code.truncated' | 'code.artifact'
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
  'code.title': 'Code execution contexts', 'code.close': 'Close', 'code.sandbox': 'Sandbox', 'code.noSandbox': 'Select a sandbox to manage contexts.', 'code.select': 'Select context', 'code.name': 'Context name', 'code.language': 'Language', 'code.create': 'Create context', 'code.refresh': 'Refresh contexts', 'code.empty': 'No contexts in this session and sandbox.', 'code.restart': 'Restart', 'code.release': 'Release', 'code.cancel': 'Cancel', 'code.confirm': 'Confirm context operation', 'code.confirmRestart': 'Restart context', 'code.confirmRelease': 'Release context', 'code.restartWarning': 'Restart clears all variables in', 'code.releaseWarning': 'Release deletes', 'code.created': 'Context created.', 'code.restarted': 'Context restarted. Variables were cleared.', 'code.released': 'Context released.', 'code.refreshed': 'Contexts refreshed.', 'code.failed': 'Code execution failed', 'code.ready': 'Ready', 'code.running': 'Running', 'code.restarting': 'Restarting', 'code.releasing': 'Releasing', 'code.missing': 'Missing', 'code.verified': 'verified', 'code.unavailable': 'unavailable', 'code.unknown': 'not verified', 'code.preparing': 'Preparing code', 'code.run': 'Code execution', 'code.source': 'Code', 'code.traceback': 'Traceback', 'code.truncated': 'Output was truncated.', 'code.artifact': 'Saved artifact',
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
  'code.title': '代码执行上下文', 'code.close': '关闭', 'code.sandbox': '沙箱', 'code.noSandbox': '请先选择沙箱。', 'code.select': '选择上下文', 'code.name': '上下文名称', 'code.language': '语言', 'code.create': '创建上下文', 'code.refresh': '刷新上下文', 'code.empty': '当前会话和沙箱没有上下文。', 'code.restart': '重启', 'code.release': '释放', 'code.cancel': '取消', 'code.confirm': '确认上下文操作', 'code.confirmRestart': '确认重启', 'code.confirmRelease': '确认释放', 'code.restartWarning': '重启将清空以下上下文中的变量', 'code.releaseWarning': '确定删除以下上下文', 'code.created': '上下文已创建。', 'code.restarted': '上下文已重启，变量已清空。', 'code.released': '上下文已释放。', 'code.refreshed': '上下文已刷新。', 'code.failed': '代码执行失败', 'code.ready': '可用', 'code.running': '执行中', 'code.restarting': '重启中', 'code.releasing': '释放中', 'code.missing': '已丢失', 'code.verified': '已验证', 'code.unavailable': '不可用', 'code.unknown': '待验证', 'code.preparing': '准备代码', 'code.run': '代码执行', 'code.source': '代码', 'code.traceback': '错误堆栈', 'code.truncated': '输出过长，已截断。', 'code.artifact': '保存的文件',
  save: '保存', saving: '保存中…', saveFailed: '设置未被接受，请检查后重试。', readOnly: '此部署的设置为只读。',
  unavailable: 'Host 插件尚未加载。', invalidEndpoint: '请输入 HTTP(S) API URL 和只包含主机名的 Sandbox 域名。', invalidTimeout: '请输入不小于 1000 的正整数。',
}
