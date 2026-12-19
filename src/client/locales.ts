/** English and Chinese E2B settings copy. */
import { filesEn, filesZh, type FileSettingsKey } from './files-locales.js'

export type E2bSettingsKey =
  | FileSettingsKey
  | 'onTimeout' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'lifecycleHint' | 'pauseGuide'
  | 'panel.renew' | 'panel.renewing' | 'panel.renewed' | 'panel.confirmRenew' | 'panel.resuming' | 'panel.storage'
  | 'panel.keepFor' | 'panel.custom' | 'panel.minutes' | 'panel.estimate' | 'panel.invalidMinutes'
  | 'panel.shorten' | 'panel.confirmShorten' | 'panel.keep' | 'panel.limit' | 'panel.denied' | 'panel.unsupported' | 'panel.network'
  | 'panel.unverified' | 'panel.renewFailed' | 'panel.pauseFailed' | 'panel.resumeFailed' | 'panel.retry' | 'panel.review'
  | 'command.starting' | 'command.current' | 'command.full' | 'command.output' | 'command.close' | 'command.follow'
  | 'command.exit' | 'command.stop' | 'command.stopping' | 'command.stopped' | 'command.stopFailed' | 'command.retry'
  | 'command.interrupted' | 'command.reconnect' | 'command.truncated'
  | 'panel.merge' | 'panel.verify' | 'panel.commit'
  | 'cli.open' | 'cli.title' | 'cli.id' | 'cli.shell' | 'cli.command' | 'cli.install' | 'cli.keyHint' | 'cli.copyId' | 'cli.copyCommand' | 'cli.copied' | 'cli.manual' | 'cli.select' | 'cli.paused' | 'cli.expired' | 'cli.expiredLabel'
  | 'invalidRegion'
  | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint'
  | 'timeoutMs' | 'timeoutHint' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey'
  | 'panel.paused' | 'panel.expired' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt'
  | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying'
  | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second'
  | 'panel.pauseButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning'
  | 'panel.manageFailed' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying'
  | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates'
  | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other'
  | 'panel.moreBackground' | 'panel.backgroundTasks' | 'panel.backgroundEmpty' | 'panel.backgroundDisconnected' | 'panel.backgroundReconnect'
  | 'panel.backgroundWaiting' | 'panel.backgroundUnknown' | 'panel.backgroundTimedOut' | 'panel.backgroundExit' | 'panel.backgroundHistoryGap'
  | 'panel.backgroundInput' | 'panel.backgroundSend' | 'panel.backgroundInputSent' | 'panel.backgroundInputFailed' | 'panel.backgroundNoInput'
  | 'panel.backgroundStop' | 'panel.backgroundStopped' | 'panel.backgroundStopFailed'
  | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout'
  | 'panel.ptyConnected' | 'panel.ptyDisconnected' | 'panel.ptyRelease' | 'panel.ptyTakeControl' | 'panel.ptyClose'
  | 'panel.ptyInput' | 'panel.ptyInputHint' | 'panel.ptyReadOnly' | 'panel.ptyUserControl' | 'panel.ptyAgentControl'
  | 'panel.ptyEmpty' | 'panel.ptyOpenFailed' | 'panel.ptyReconnectFailed' | 'panel.ptyDisconnect' | 'panel.ptyReconnect'
  | 'panel.ptySandboxUnavailable' | 'panel.ptyResizeFailed' | 'panel.ptyControlDenied' | 'panel.ptyControlStale' | 'panel.ptyOutputTruncated'

export const en: Record<E2bSettingsKey, string> = {
  ...filesEn,
  'command.starting': 'Starting…', 'command.current': 'Current command', 'command.full': 'View full output',
  'command.output': 'Command output', 'command.close': 'Close', 'command.follow': 'Follow latest',
  'command.exit': 'Exit code', 'command.stop': 'Stop command', 'command.stopping': 'Stopping…',
  'command.stopped': 'Stopped', 'command.stopFailed': 'Stop failed', 'command.retry': 'Retry',
  'command.interrupted': 'Output interrupted. Some fragments may be missing.', 'command.reconnect': 'Reconnect',
  'command.truncated': 'Earlier output truncated. Showing recent output.',
  'panel.merge': 'Merging chunks', 'panel.verify': 'Verifying file', 'panel.commit': 'Updating destination',
  'cli.open': 'Local CLI', 'cli.title': 'Connect from your terminal', 'cli.id': 'Sandbox ID', 'cli.shell': 'Shell',
  'cli.install': 'Install the CLI once',
  'cli.command': 'CLI connection command', 'cli.keyHint': 'Configure E2B_API_KEY on this computer for the same Team. The key stays out of this command.',
  'cli.copyId': 'Copy ID', 'cli.copyCommand': 'Copy connection command', 'cli.copied': 'Copied to clipboard.',
  'cli.manual': 'Clipboard unavailable. Select and copy the text below.', 'cli.select': 'Select text',
  'cli.paused': 'This sandbox is paused. Resume it before connecting.', 'cli.expired': 'This sandbox has expired and can no longer be connected.', 'cli.expiredLabel': 'Expired',
  invalidRegion: 'Use an Alibaba Cloud HTTPS API URL and sandbox domain in the same region. For other services, use Custom E2B.',
  onTimeout: 'On timeout', timeoutKill: 'Destroy', timeoutPause: 'Pause', autoResume: 'Resume on incoming requests',
  lifecycleHint: 'Applies to new sandboxes. Enable pause for your account and template first. Storage fees may apply while paused.',
  autoResumeHint: 'Choose Pause to allow requests to wake the sandbox.',
  pauseGuide: 'Alibaba Cloud defaults to at least 10 minutes idle before auto-pause, up to 24 hours active and 7 days in deep sleep. Check your quota.',
  'panel.renew': 'Renew', 'panel.renewing': 'Renewing…', 'panel.renewed': 'Renewed', 'panel.confirmRenew': 'Confirm renewal',
  'panel.resuming': 'Resuming…', 'panel.storage': 'Your provider may charge for storage while paused.',
  'panel.keepFor': 'Keep for this long from now', 'panel.custom': 'Custom', 'panel.minutes': 'minutes',
  'panel.estimate': 'Estimated expiry', 'panel.invalidMinutes': 'Enter a positive whole number of minutes.',
  'panel.shorten': 'This will shorten the remaining time to', 'panel.confirmShorten': 'Confirm shorter time', 'panel.keep': 'Keep current time',
  'panel.review': 'The deadline has changed. Review the remaining time before confirming.',
  'panel.limit': 'The service rejected this duration. Check the limits for your plan.',
  'panel.denied': 'The service denied this operation. Check your API key and permissions.',
  'panel.unsupported': 'This feature is unavailable. Check service support and enable it for your account and template.',
  'panel.network': 'Connection interrupted. Check the latest status and try again.',
  'panel.unverified': 'Could not confirm the change. Check the last verified expiry before retrying.',
  'panel.renewFailed': 'Renewal failed. Showing the last verified expiry. Try again.',
  'panel.pauseFailed': 'Pause failed. Check pause access for this account and template, then retry.',
  'panel.resumeFailed': 'Resume failed. Check pause access for this template and try again.', 'panel.retry': 'Retry',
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
  'panel.paused': 'Paused', 'panel.expired': 'Expired', 'panel.unknown': 'Unable to verify', 'panel.operations': 'operations',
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
  'panel.moreBackground': 'More · Background tasks', 'panel.backgroundTasks': 'Background tasks', 'panel.backgroundEmpty': 'No registered background tasks.',
  'panel.backgroundDisconnected': 'Task stream disconnected.', 'panel.backgroundReconnect': 'Reconnect', 'panel.backgroundWaiting': 'Waiting for input',
  'panel.backgroundUnknown': 'Unable to verify process identity', 'panel.backgroundTimedOut': 'Timed out', 'panel.backgroundExit': 'Exit code',
  'panel.backgroundHistoryGap': 'Earlier output has a gap after reconnect.', 'panel.backgroundInput': 'Standard input', 'panel.backgroundSend': 'Send',
  'panel.backgroundInputSent': 'Input sent', 'panel.backgroundInputFailed': 'Input was rejected or the task ended.', 'panel.backgroundNoInput': 'Standard input was not opened for this task.',
  'panel.backgroundStop': 'Stop task', 'panel.backgroundStopped': 'Task stopped', 'panel.backgroundStopFailed': 'Task could not be stopped safely.',
  save: 'Save', saving: 'Saving…', saveFailed: 'The settings were not accepted. Review them and retry.', readOnly: 'This deployment stores settings read-only.',
  unavailable: 'The Host plugin is not loaded.', invalidEndpoint: 'Enter an HTTP(S) API URL and a hostname-only sandbox domain.', invalidTimeout: 'Enter a positive integer of at least 1000.',
  'panel.ptyConnected': 'Connected', 'panel.ptyDisconnected': 'Disconnected', 'panel.ptyRelease': 'Return control', 'panel.ptyTakeControl': 'Take control', 'panel.ptyClose': 'Close terminal',
  'panel.ptyInput': 'PTY input', 'panel.ptyInputHint': 'Type or paste input', 'panel.ptyReadOnly': 'Read-only observation', 'panel.ptyUserControl': 'You control input', 'panel.ptyAgentControl': 'Agent controls input',
  'panel.ptyEmpty': 'No terminals. Open a terminal to start an interactive shell.', 'panel.ptyOpenFailed': 'Could not open a terminal.',
  'panel.ptyReconnectFailed': 'Could not reconnect. Check that the sandbox and process are still running.', 'panel.ptyDisconnect': 'Disconnect view', 'panel.ptyReconnect': 'Reconnect',
  'panel.ptySandboxUnavailable': 'The sandbox is paused or its state is unknown. Resume it before using PTYs.', 'panel.ptyResizeFailed': 'Could not resize the terminal.',
  'panel.ptyControlDenied': 'Input control is already held or unavailable.', 'panel.ptyControlStale': 'Input control expired. Request control again.',
  'panel.ptyOutputTruncated': 'Earlier terminal output was discarded to limit memory use.',
}

export const zh: Record<E2bSettingsKey, string> = {
  ...filesZh,
  'command.starting': '正在启动…', 'command.current': '当前命令', 'command.full': '查看完整输出',
  'command.output': '命令输出', 'command.close': '关闭', 'command.follow': '跟随最新',
  'command.exit': '退出码', 'command.stop': '停止命令', 'command.stopping': '正在停止…',
  'command.stopped': '已停止', 'command.stopFailed': '停止失败', 'command.retry': '重试',
  'command.interrupted': '输出连接中断，可能缺失部分片段。', 'command.reconnect': '重新连接',
  'command.truncated': '已保留最近输出，较早内容已截断。',
  'panel.merge': '合并分块', 'panel.verify': '校验文件', 'panel.commit': '更新目标',
  'cli.open': '本机 CLI', 'cli.title': '从本机终端连接', 'cli.id': '沙箱 ID', 'cli.shell': '目标 Shell',
  'cli.install': '首次使用时安装 CLI',
  'cli.command': 'CLI 连接命令', 'cli.keyHint': '请在本机配置同一 Team 的 E2B_API_KEY。密钥不会写入命令。',
  'cli.copyId': '复制 ID', 'cli.copyCommand': '复制连接命令', 'cli.copied': '已复制到剪贴板。',
  'cli.manual': '剪贴板不可用，请手动选择并复制下方文本。', 'cli.select': '选择文本',
  'cli.paused': '沙箱已暂停，请先恢复后再连接。', 'cli.expired': '沙箱已过期，无法连接。', 'cli.expiredLabel': '已过期',
  invalidRegion: '请填写同一地域的阿里云 HTTPS API 地址和沙箱域名。其他服务请选择「自定义 E2B」。',
  onTimeout: '到期处理', timeoutKill: '销毁', timeoutPause: '暂停', autoResume: '收到请求时自动恢复',
  lifecycleHint: '仅对新建沙箱生效。请先在服务商控制台为账号和模板开通暂停，暂停期间可能收取存储费用。',
  autoResumeHint: '选择到期暂停后，可启用请求唤醒。',
  pauseGuide: '阿里云默认配额下，自动深休眠至少需空闲 10 分钟，单次活跃最长 24 小时，深休眠最长 7 天。以账号配额为准。',
  'panel.renew': '续期', 'panel.renewing': '正在续期…', 'panel.renewed': '已续期', 'panel.confirmRenew': '确认续期',
  'panel.resuming': '恢复中…', 'panel.storage': '暂停期间可能按服务商规则收取存储费用。',
  'panel.keepFor': '从现在起保留', 'panel.custom': '自定义', 'panel.minutes': '分钟', 'panel.estimate': '预计到期',
  'panel.invalidMinutes': '请输入有效的正整数分钟数。', 'panel.shorten': '剩余时间将缩短为从现在起',
  'panel.confirmShorten': '确认缩短', 'panel.keep': '保留当前时长', 'panel.review': '到期时间已变化，请核对剩余时间后再确认。',
  'panel.limit': '服务商拒绝了该时长，请检查套餐的时长限制。',
  'panel.denied': '服务商拒绝了该操作，请检查 API Key 及账号权限。',
  'panel.unsupported': '该功能当前不可用，请在服务商控制台检查功能支持情况，并为账号和模板开通。',
  'panel.network': '网络连接中断，请核对最新状态后重试。', 'panel.unverified': '暂时无法确认变更，请核对最近确认的到期时间后重试。',
  'panel.renewFailed': '续期失败，当前显示最近确认的到期时间，请重试。',
  'panel.pauseFailed': '暂停失败，请检查账号和模板是否已开通暂停后重试。',
  'panel.resumeFailed': '恢复失败，请检查模板的暂停权限后重试。', 'panel.retry': '重试',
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
  'panel.paused': '已暂停', 'panel.expired': '已过期', 'panel.unknown': '无法确认状态', 'panel.operations': '项操作',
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
  'panel.moreBackground': '更多 · 后台任务', 'panel.backgroundTasks': '后台任务', 'panel.backgroundEmpty': '暂无受管后台任务。',
  'panel.backgroundDisconnected': '任务流已断开。', 'panel.backgroundReconnect': '重新连接', 'panel.backgroundWaiting': '等待输入',
  'panel.backgroundUnknown': '无法确认进程身份', 'panel.backgroundTimedOut': '任务超时', 'panel.backgroundExit': '退出码',
  'panel.backgroundHistoryGap': '重连后较早输出存在缺口。', 'panel.backgroundInput': '标准输入', 'panel.backgroundSend': '发送',
  'panel.backgroundInputSent': '输入已发送', 'panel.backgroundInputFailed': '输入被拒绝或任务已结束。', 'panel.backgroundNoInput': '此任务启动时未开启标准输入。',
  'panel.backgroundStop': '停止任务', 'panel.backgroundStopped': '任务已停止', 'panel.backgroundStopFailed': '无法安全停止任务。',
  save: '保存', saving: '保存中…', saveFailed: '设置未被接受，请检查后重试。', readOnly: '此部署的设置为只读。',
  unavailable: 'Host 插件尚未加载。', invalidEndpoint: '请输入 HTTP(S) API URL 和只包含主机名的 Sandbox 域名。', invalidTimeout: '请输入不小于 1000 的正整数。',
  'panel.ptyConnected': '已连接', 'panel.ptyDisconnected': '已断开', 'panel.ptyRelease': '交还控制', 'panel.ptyTakeControl': '申请接管', 'panel.ptyClose': '关闭终端',
  'panel.ptyInput': 'PTY 输入', 'panel.ptyInputHint': '输入或粘贴内容', 'panel.ptyReadOnly': '只读观察', 'panel.ptyUserControl': '当前由你控制输入', 'panel.ptyAgentControl': '当前由 Agent 控制输入',
  'panel.ptyEmpty': '暂无终端。打开终端后启动交互 Shell。', 'panel.ptyOpenFailed': '无法打开终端。',
  'panel.ptyReconnectFailed': '无法连接原终端，请确认沙箱和进程仍在运行。', 'panel.ptyDisconnect': '断开观察', 'panel.ptyReconnect': '重新连接',
  'panel.ptySandboxUnavailable': '沙箱已暂停或状态无法确认，请先恢复沙箱。', 'panel.ptyResizeFailed': '调整终端大小失败。',
  'panel.ptyControlDenied': '输入控制已被占用或不可用。', 'panel.ptyControlStale': '输入控制已失效，请重新申请接管。',
  'panel.ptyOutputTruncated': '为限制内存占用，已丢弃较早的终端输出。',
}
