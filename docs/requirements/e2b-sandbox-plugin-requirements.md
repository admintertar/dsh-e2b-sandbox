# DSH E2B 沙箱插件需求与实现方案

文档版本 0.2  ·  2026-12-18  ·  [会话面板集成](#会话面板集成)已实现

## 背景

当前 DSH 主线没有 E2B 执行后端。已有的 `dsh-e2b` 包属于旧版 DSH 和 Cordis 依赖组合，不能直接装到当前版本。本项目要为当前 DSH 重新实现 E2B 兼容沙箱接入，提供阿里云 Agent Sandbox 极速版预设，并允许用户连接其他兼容 E2B API 的服务。E2B 在本需求中指一套开放的沙箱 SDK／API 规范，阿里云是默认预设服务。

“阿里云预设”指官方文档中通过 E2B SDK 接入的 Agent Sandbox 极速版。地域编码在 API URL 和 Sandbox 域名中，分别形如 `https://api.<region>.sandbox.aliyuncs.com` 和 `<region>.sandbox.aliyuncs.com`。插件不设置脱离 endpoint 的全局默认地域；用户选择或填写对应地域的 endpoint 即可。API Key 需由用户在阿里云侧创建。

## 首版已定范围

Host 工具与 Web 设置页通过一个 DSH 插件包交付。用户安装一次即可加载两端。工作区上传读取会话当前选中的本地目录，切换到远端工作区后须先切回本地工作区再上传。

首版提供 E2B 兼容服务连接、模板和超时配置、Agent 沙箱管理与沙箱内工作工具，以及将当前会话工作区逐文件上传到已选沙箱的工具。不包含 CPU／内存规格、网络策略和 OSS 挂载配置。

## 目标

- 在 DSH 设置导航新增“E2B 沙箱”页面。
- 默认提供阿里云 Agent Sandbox 极速版连接预设，并支持自定义 E2B API URL、Sandbox 域名及沙箱运行参数，以连接其他实现该规范的服务。
- 让 Agent 能通过 DSH 工具在当前用户配置的远程沙箱中执行工作。
- 隔离用户凭据，限制沙箱归属与生命周期，避免将云凭据交给 Agent 或沙箱内进程。

## 用户流程

1. 用户打开设置中的“E2B 沙箱”。
2. 用户选择阿里云预设，配置阿里云 API URL、Sandbox 域名和 API Key。URL 中的 region 部分指定服务地域。
3. 用户选择沙箱模板并配置运行时参数，保存设置。
4. Agent 判断任务是否需要新的沙箱、已有沙箱，或无需沙箱，并按需调用相应工具。
5. Agent 需要本地项目文件时，调用工作区上传工具；由 DSH Host 收集当前会话工作区文件并逐个上传至当前选定的沙箱。
6. Agent 在选定的沙箱中使用文件与命令工具，并根据任务需要暂停、恢复或销毁该沙箱。

插件提供沙箱能力与管理操作，不强制每会话或每任务采用固定 Sandbox 分配策略。Agent 基于当前任务决定何时创建或复用 Sandbox。

## 功能需求

### 设置页面

- 设置导航显示“E2B 沙箱”，其位置遵循现有 DSH 设置扩展机制。
- 配置页提供“阿里云 Agent Sandbox 极速版”和“自定义 E2B 服务”两类连接配置，初次配置默认选中阿里云预设。
- 阿里云预设直接配置 API URL 和 Sandbox 域名，地域由这两个 endpoint 中的 `<region>` 确定，不另设独立地域字段。两项提供默认格式并允许用户编辑。
- 自定义 E2B 服务配置支持输入 API URL、Sandbox 域名和 API Key，并允许配置目标服务所需的 E2B 沙箱运行参数。
- 切换连接预设时分别保存各预设的配置草稿，避免切回阿里云时丢失 endpoint 或误用其他服务密钥。
- API Key 由 DSH 凭据服务托管，具体存储、加密和读写能力由部署使用的凭据提供方决定。凭据引用由插件内部管理，页面只显示 API Key 输入框、是否已配置及脱敏状态，不回显完整密钥。阿里云新配置使用 `ali_e2b_api_key`，自定义 E2B 使用 `custom_e2b_api_key`。已有显式引用和旧默认引用 `DSH_E2B_API_KEY`、`DSH_E2B_CUSTOM_API_KEY` 继续兼容。
- 首版沙箱运行参数包含模板 ID 和超时。阿里云预设默认模板建议使用 `code-interpreter-v1`，用户可替换为已有模板 ID。
- 设置页的部署配置为沙箱管理工具提供默认创建参数。Agent 可根据本次需求覆盖允许覆盖的非机密参数；连接 endpoint 与凭据由 Host 设置掌控，不允许 Agent 改写或读取。
- 保存配置时进行字段校验，并反馈设置保存或连接配置错误。
- 用户能清除已保存的 API Key，也能恢复阿里云预设的默认 endpoint。

### UI 样式与交互

- 设置页遵循当前 DSH Web UI 的组件、视觉和交互规范，与现有设置页保持一致。
- 优先复用 DSH `ui-primitives` 和设置表单组件，包括共享按钮、输入框、菜单、密钥字段及保存／放弃表单框架；不为本插件复制一套通用控件。
- 颜色、边框、焦点和状态呈现使用 DSH 主题设计 token（`--dsw-*`），在浅色和深色主题下都保持可读。
- 字段采用清晰的标签、说明和校验反馈；保存中、保存失败、设置只读、连接测试中／失败等状态沿用 DSH 设置页的反馈样式。
- 保持键盘操作与屏幕阅读器可用，控件提供可访问名称，焦点状态符合 DSH 交互规范。布局需适应设置面板的窄宽度。
- 视觉验收以当前 DSH 设置页（如“网页搜索与获取”）为参照；截图规定新增入口的位置与名称，不覆盖 DSH 既有主题和组件规范。

### 沙箱后端

- 插件针对当前 DSH 和 Cordis 主版本开发，不依赖旧版 `dsh-e2b` 包。
- 运行时使用支持配置 `apiKey`、`apiUrl`、`domain` 的 E2B SDK。阿里云当前 TypeScript 快速开始给出的参考版本为 `e2b@2.51.0`。
- Host 创建沙箱时从凭据服务读取 API Key，将 API URL、域名、模板及运行参数传给 SDK。API Key 不写入沙箱环境，不放进模型上下文、会话日志或普通工具输出。
- 沙箱生命周期由 DSH Host 服务持有，具备超时处理、显式释放、启动失败清理和可观测错误。
- 插件提供的命令执行和文件操作工具共享同一远端 Sandbox 与路径空间。首版以专属 Agent 工具实现，不替换 DSH 全局单实例 Shell／Filesystem 后端。
- 阿里云 E2B 兼容差异必须反映在功能实现和文档中。文件自定义元数据、E2B Volume 管理 API、模板标签 API 等受限能力不得被静默当成可用。
- 阿里云暂停能力可受函数级服务端开关限制。若服务端返回 `pauseSession is not enabled for this function`，Agent 应获知该功能未启用并可以销毁 Sandbox；插件不得将其他服务或阿里云帐号的暂停开关假定为已启用。
- 不同 E2B 兼容服务的支持能力可能不同。连接设置需将阿里云默认参数与用户自定义参数区分开，插件不得假定所有服务都实现了阿里云扩展或所有 E2B API。

### Agent 工具

- 云端授权身份由所选服务配置的 API Key 界定。Agent 通过 Sandbox ID 选择该身份有权访问的资源，服务端负责鉴权。
- 管理工具包括按配置创建 Sandbox、列出或查询当前用户可访问的 Sandbox、连接或选择已有 Sandbox、暂停、恢复和销毁 Sandbox。插件另提供当前所选 Sandbox 的命令执行、文件读取和文件写入工具。
- Sandbox 分配策略由 Agent 按需判断。插件不自动执行“每个会话一个”或“每个任务一个”的固定策略，也不擅自创建新 Sandbox；Agent 可根据当前任务使用管理工具创建或复用 Sandbox。
- Agent 选定或创建 Sandbox 后，使用插件提供的沙箱命令执行与文件操作工具。首版不更改 DSH 全局 `ctx.shell`／`ctx.fs` 提供方，因其是全局单一执行后端，无法表达每个会话独立选择的远端 Sandbox。
- Agent 调用 `e2b_upload_workspace` 后，Host 通过 `ctx.fs` 收集普通文件，保留相对路径，逐文件上传至 `/home/user/workspace`。Agent 可将返回的 `workspace_dir` 用作命令工作目录。
- 上传目标绑定当前会话选定的 Sandbox。未选定 Sandbox 时返回清晰的可恢复错误，提示 Agent 先创建或选择 Sandbox。
- 上传源限定为当前会话授权的工作区。跳过符号链接、越界路径、`.git`、`node_modules`、`.env`、`.env.*`、`.ssh`、`.aws`、`.npmrc`、`.netrc` 及常见私钥文件名。文件名过滤只能覆盖部分敏感文件。单文件上限 64 MiB，合计 256 MiB，最多 10,000 个文件。每次请求最多发送 8 MiB 文件数据，为阿里云单请求 32 MiB 请求体限制留出封装余量。请求体限制单次请求，不能和单文件或工作区总量限制混为一谈。
- 每次上传（包括重复调用）都先检查 Sandbox 中与本次上传文件路径相同的文件。工具发现重复路径时，先返回清单和结构化结果，不在同一次调用中覆盖；结果应区分内容相同的未变化文件与内容不同的冲突文件。
- Agent 根据任务上下文判断重复文件应跳过还是覆盖，并明确告知用户将如何处理。若需覆盖，Agent 必须通过单独的覆盖调用确认具体文件；遇到意图不明确、重要数据或有损风险时，Agent 应先询问用户。
- 覆盖确认绑定当前 Sandbox、首次扫描得到的文件清单、本地源文件内容及远端目标状态，并且只能使用一次。Host 执行前重新核验这些状态；目标、源文件或冲突集合已变化时拒绝旧确认并要求重新扫描。不能使用一个不带扫描确认的 `overwrite: true` 参数来覆盖任意路径。
- 获批后只覆盖确认过的冲突路径，不自动删除远端其他文件。
- 如果远端同路径文件与本地文件内容相同，应告知 Agent 该路径已存在且内容未变化。Agent 可直接跳过，也可明确确认后重新写入。
- 上传结果报告成功状态、目标 Sandbox、传输文件数、未变化文件数和跳过项摘要，不向 Agent 返回文件系统凭据或其他会话的路径信息。
- 支持再次调用以同步后续工作区更改。每次调用均重新扫描并比较，新增文件正常上传；同路径文件先报告给 Agent，由 Agent 对每个重复路径决定跳过或通过单独的覆盖调用处理。后续调用不得复用旧扫描结果或覆盖确认。上次上传后本地已删除的文件不会导致远端文件自动删除。
- 每个工具调用使用会话当前工作目录，并将输出、超时、取消和错误按 DSH 既有工具约定返回。
- Sandbox 选择是会话内的显式上下文状态。切换 Sandbox 后，后续文件和命令调用都绑定到新选择；不能因为一个 Sandbox 在上一轮被用过而静默切回其他 Sandbox。
- 修改连接设置后，Agent 需重新连接或创建沙箱以使用新配置。切换服务不会迁移远端文件。
- 创建与复用结果返回足以识别 Sandbox 的非敏感信息；工具输出不返回 API Key 或可用于绕过 Host 鉴权的连接凭证。

### 重复上传交互示例

Agent 以 `{}` 调用 `e2b_upload_workspace`。Host 上传新增的 `tests/run.py`，向 Agent 返回以下结果摘要。

```json
{
  "status": "duplicates",
  "workspace_dir": "/home/user/workspace",
  "uploaded_paths": ["tests/run.py"],
  "unchanged_paths": ["README.md"],
  "conflicts": ["src/main.py"],
  "blocked_paths": [],
  "scan_id": "scan-example"
}
```

若 Agent 决定全部跳过，到此结束。若任务要求使用本地新版代码，Agent 可说明“已上传测试文件，README 内容相同，跳过。将用本地版本替换沙箱中的 src/main.py。”随后再次调用同一工具，传入本次扫描返回的 ID 和明确选中的相对路径。

```json
{"overwrite_scan_id": "scan-example", "overwrite_paths": ["src/main.py"]}
```

确认有效期为 10 分钟，仅限原会话和同一沙箱连接使用一次。Host 在写入前重新核验整份本地清单和对应远端状态，包括首轮新增文件。插件对同一沙箱的工作区上传与文本写入串行执行。E2B SDK 的检查和写入是两个独立操作，命令或外部客户端仍可能在两者之间写入。中途失败可能保留部分已完成的写入，Agent 应重新扫描。

## 会话面板集成

### 用户看到的内容

在对话框右上角的会话面板中新增独立的 **E2B 沙箱** 分组，与“环境”“子智能体”同级。分组沿用 DSH 原生的标题、折叠、状态图标和计时样式。用户可以直接看到 Agent 当前操作的沙箱和正在执行的任务。

下面以 Agent 在深圳地域的沙箱中执行命令为例。

```text
环境
  workspace   /projects/demo

子智能体
  检查测试结果                         8 秒

E2B 沙箱
  ◌ sbx-002 · 执行命令           3分12秒  ﹀
    剩余时间    4分32秒
    当前操作    $ npm run build · 12秒
    [暂停]  [销毁]
```

命令结束后，同一行恢复为“sbx-002 · 运行中”。点击条目或按 Enter、空格展开详情，查看完整沙箱 ID、服务商、地域、模板、状态、剩余时间和当前操作。展开区提供暂停和销毁按钮，销毁前需确认完整 ID。阿里云地域取自当前连接的 endpoint，例如 `cn-shenzhen`。自定义服务仅展示可确认的字段。窄面板优先保留能辨认的 ID 和操作名称。

**行尾的 3分12秒**按服务端启动时间计算，暂停确认后冻结，恢复后读取服务端最新启动时间，数据缺失时显示“—”。**命令旁的 12秒**表示本次工具调用已用时。运行中的沙箱持续显示与子智能体一致的转圈动画。面板收起时，只有正在执行的操作触发右上角会话岛（Session Island）提示。最后一个操作结束后提示消失，展开面板仍能看到当前沙箱。

### 当前沙箱与工具行为

每个 DSH 会话可以先后使用多个沙箱，同一时刻最多选中一个。Agent 按需创建或连接沙箱。最近一次成功创建或连接的沙箱，决定后续命令、读写文件、上传及生命周期操作的目标。选择从 A 切换到 B 后，A 仍由云端管理，Agent 可在 A 有效时按 ID 重新连接。面板只列当前目标。

| Agent 工具 | 调用期间的显示 | Host 确认结果后的显示 |
| --- | --- | --- |
| `e2b_create_sandbox` | 正在创建沙箱 | 成功后显示新 ID。首次创建失败时，失败提示结束后隐藏空分组 |
| `e2b_connect_sandbox` | 正在连接目标 ID | 成功后切换到该 ID。连接已暂停的沙箱时显示服务端返回的恢复状态 |
| `e2b_list_sandboxes`、`e2b_get_sandbox_info` | 列出沙箱、查询沙箱 | 保留当前选择。仅查询当前目标时刷新该行的生命周期信息 |
| `e2b_run_command`、`e2b_read_file`、`e2b_write_file` | 执行命令、读取文件、写入文件 | 恢复当前沙箱行。命令非零退出时显示执行失败 |
| `e2b_upload_workspace` | 上传工作区 | 发现重复文件时提示“发现重复文件”，覆盖决定仍由 Agent 通过已有工具流程处理 |
| `e2b_pause_sandbox`、`e2b_resume_sandbox` | 正在暂停、正在恢复 | 暂停成功后保留 ID 并标记“已暂停”。恢复后刷新状态和到期时间 |
| `e2b_destroy_sandbox` | 正在销毁 | 确认销毁后移除该沙箱，清除同一 Host 内使用同一连接且指向该 ID 的所有会话选择 |

创建或连接失败时保留原选择。暂停被拒时提示失败并保留最近确认的状态。到达预计到期时间时立即查询服务端。查询失败时标记“无法确认状态”，显示上次确认的状态和预计到期时间，并在 1、2、4、8、16 秒后重试，此后每 30 秒重试一次。Host 确认资源已消失后清除对应选择。没有当前目标且没有操作或结果提示时，整个分组自动隐藏。

### Host 与 Client 实现方案

1. **Host 提供当前选择。** 以 `src/runtime.ts` 的 `SandboxRuntime.sessions` 为准，在 `select()` 成功、暂停、恢复、销毁和连接失效时更新按会话隔离的快照。会话释放、插件卸载或 Host 重启时清除本地选择，远端资源按云端生命周期管理。单纯切换对话时，各会话保留各自的选择。
2. **同步最少的展示字段。** 通过 DSH Host Remote `e2bSandboxPanel/watch` 向已授权的当前会话提供只读快照和变更通知。快照包含版本号、可为空的当前沙箱及活动摘要。沙箱字段包括 `sandboxId`、`selectionId`、`templateId`、`state`、`endAt`、`provider` 和可选的 `region`、`startedAt`、`pausedAt`、`lastState`。凭据、认证头、SDK 对象和连接指纹仅留在 Host。面板活动包含调用 ID、操作类型、目标 ID、时间和结果类别。仅在执行命令期间同步白名单中的简短命令预览，其他命令只展示操作名称。文件内容、路径和原始错误留在 Host。
3. **跟踪工具调用。** 在 `src/tools.ts` 的实际执行入口记录开始时间和目标，在调用结束时记录结果。Host 将活动和当前选择放在同一份快照中，最近一次结果保留 4 秒。以 Host 的执行记录和选择快照为准，避免把等待授权的调用计入执行时间，或从历史结果文本恢复已失效的选择。
4. **注册原生分组。** 在 `src/client/index.ts` 按需注入 `sessionPanelActivities`，调用 `register()` 注册 `e2b-sandbox`，使用本地化标题、`showOnIsland: true` 和 `observe(sessionId)`。通过 `conversation.session.panel.activity.icon` 提供图标。每个会话返回零或一个活动项，执行时用 `running`，完成、失败或取消时短暂显示 `done`、`failed` 或 `canceled`，空闲或暂停时用 `inactive` 并显示沙箱状态。
5. **处理并发与重连。** 并发操作按调用 ID 独立结束，同一行可提示“执行命令等 2 项操作”。切换目标后，旧调用的结果只结束对应活动，避免将旧操作标到新沙箱上。订阅建立或 Client 重连时先获取最新快照，丢弃旧版本更新。解除订阅时释放监听和计时器。

6. **管理当前选择。** `e2bSandboxPanel/manage` 由网关校验会话权限，Host 在操作前复核权限、连接、沙箱 ID 和选择标识，同一沙箱的并发面板操作会得到忙碌提示。

在 DSH `0.3.0-rc.4` 中，网关打开订阅时校验会话权限，Host 在每次发送快照前复核权限。缺少面板服务时跳过分组注册，设置页和 Agent 工具可独立使用。

### 面板验收场景

| 操作 | 预期结果 |
| --- | --- |
| 打开新会话，首次创建 A，执行命令，再收起和展开面板 | 空会话隐藏分组。创建时出现与“子智能体”同级的“E2B 沙箱”。命令执行时可见计时和会话岛提示，结束后仍可查看 A |
| 在 A 上查询 B，尝试连接 B 失败，再成功连接 B | 查询及失败后当前目标均为 A。成功后只显示 B，下一次命令作用于 B，仍可重新连接 A |
| 在 B 上依次模拟暂停被拒、暂停成功、恢复、销毁 | 依次显示失败提示、已暂停、运行中，最后隐藏空分组 |
| 在两个会话分别选择 A、B，再让两个会话共享 A 并销毁 A | 切换会话时 ID 和操作各自对应。销毁共享资源后，两个会话均移除 A |
| 并发执行两个调用，取消其中一个，再切换目标并接收旧结果 | 剩余调用继续计时，旧结果无法覆盖新选择，全部结束后会话岛提示消失 |
| 刷新 Client、重启 Host 或更换连接凭据 | Client 刷新后从 Host 恢复有效选择。Host 重启或旧连接失效后，Agent 重新创建或连接才会显示有效目标 |
| 在浅色、深色和窄面板中查看长 ID，并检查状态消息 | 布局、折叠和键盘交互遵循 DSH 规范，详情可读完整 ID，消息只包含约定的展示字段 |

## 非功能需求

- **凭据保护**：API Key 仅在 Host 进程的认证请求中使用，不进入 Sandbox 和 Agent 可见输出。
- **会话与授权**　Host 按会话保存沙箱选择。使用同一 API Key 的不同会话共享该凭据的云端权限，可显式连接同一沙箱。
- **生命周期可靠性**：创建部分失败、工具取消、DSH 正常关闭和会话结束时的清理行为明确。清理失败需记录可诊断错误，且不能泄露密钥。
- **数据边界**：只有 Agent 显式调用上传工具时，DSH 才会把当前会话授权工作区内容复制到所选 Sandbox；该上传是文件副本，后续本地修改需再次调用上传工具。远端变更不会自动同步回本机。
- **兼容性**：以阿里云官方声明支持的 SDK 版本和 E2B API 范围编写集成验证。

## 验收标准

- 设置导航显示“E2B 沙箱”，阿里云预设提供 API URL 和 Sandbox 域名字段；保存的 endpoint 与域名决定实际连接地域。
- API Key 保存到凭据服务，重开设置页只看到脱敏状态。清除后新创建的 Sandbox 不再使用已删除的密钥。
- 配置校验能指出缺失或格式错误的 endpoint、域名或模板参数。
- 用户可选择阿里云预设或自定义 E2B 服务。自定义 URL 与域名可保存，且连接使用当前选中的服务配置。
- 使用有效阿里云配置创建 Sandbox，在其中执行 `echo hello` 并返回结果，结束后释放 Sandbox。
- Agent 可按需通过管理工具创建或选择 Sandbox，再通过现有文件和命令工具访问该 Sandbox 的工作目录。切换 Sandbox 后后续调用使用新选择。
- 服务端拒绝当前 API Key 无权访问的 Sandbox。变更连接配置后，重新连接或创建使用新配置。
- 每次会话或任务开始不会自动创建 Sandbox；只有 Agent 按需调用创建工具时才发生创建。沙箱执行与文件工具使用插件的专用 E2B 工具，不会静默改变 DSH 内建 Bash／Filesystem 后端。
- 上传工具只读取调用会话工作区并上传到当前选定 Sandbox；未选定 Sandbox 时不执行文件收集或传输。
- 目标存在与工作区文件同路径的文件时，上传工具先向 Agent 返回重复文件清单并保持这些远端文件不变。Agent 可按任务上下文选择跳过，或在单独的覆盖调用中确认具体重复路径。
- 对同一确认并发调用，最多一次成功。确认过期、重连、切换会话或沙箱、本地清单变化、任一对应远端文件内容变化时，Host 拒绝旧确认。每次重试都需重新扫描。
- 目录、超限远端文件等受阻路径列入 `blocked_paths`。受阻路径、首次新增路径和未报告的路径均不能用于覆盖确认。
- 对同一工作区重复上传时，新增文件可上传，重复路径先报告再由 Agent 逐项决定，已删除的本地文件不会自动从 Sandbox 删除。
- 与远端文件内容相同的文件被报告为未变化并跳过。
- 上传路径遵循工作区授权，包含路径穿越和符号链接的测试不会造成越界文件上传。
- 测试覆盖创建失败、超时、取消、清理、阿里云 API 错误和端点切换。
- 用户可见文档列出阿里云 E2B 兼容限制，特别是文件元数据和 Volume 相关差异。
- 用户可见文档说明阿里云 `pauseSession` 函数级启用限制和对应的服务端错误。
- 设置页复用 DSH 既有组件和主题 token，并通过浅色／深色、窄窗口、键盘导航及表单错误状态检查。

## 暂定实现方向

- Host 侧插件提供连接配置解析、E2B SDK 连接、沙箱生命周期和共享文件／进程后端。
- Client 侧插件注册“E2B 沙箱”设置页面，并通过 DSH settings 与 credentials 接口保存配置和密钥。凭据引用字段是 Host 管理的隐藏兼容字段，不作为用户设置项。
- Agent 通过专用 E2B 工具操作当前所选 Sandbox。
- 对接版本以当前 DSH 0.3.x / Cordis 4.2.x 为目标，阿里云 E2B SDK 版本先按官方 TypeScript 快速开始核对 `e2b@2.51.0`。安装包名为 `dsh-e2b-sandbox`，发布版本以包清单为准。

## 参考资料

- 阿里云 Agent Sandbox 产品概览，包含极速版和容器版产品介绍以及 E2B 兼容入口。[官方文档](https://help.aliyun.com/zh/agent-sandbox/product-overview/agent-sandbox-overview)
- 阿里云 E2B 兼容范围、API 差异和受限能力。[官方文档](https://help.aliyun.com/zh/agent-sandbox/e2b-compatibility-explanation)
- 阿里云 E2B SDK 快速开始、推荐 SDK 版本和地域 endpoint 格式。[官方文档](https://help.aliyun.com/zh/agent-sandbox/using-the-cloud-sandbox-via-the-sdk)
- 当前 DSH 主线移除旧 E2B 后端的记录。[DSH 源码仓库](https://github.com/deepseek-ai/deepseek-harness/blob/master/.agents/notes/implemented/simplification/2026-09-11-remove-e2b-providers.zh.md)
- 当前 DSH 设置页面扩展机制。[DSH 设置 UI 说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-settings/README.zh.md)
- 当前 DSH 共享 UI primitives 与 `--dsw-*` 设计 token 约定。[DSH UI primitives](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-primitives/README.zh.md)
- 现有插件设置页实现参考。[网页搜索与获取设置页](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-settings-web-search/README.zh.md)
- 当前 DSH 凭据存储与密钥引用约定。[DSH 凭据说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/credentials/credentials/README.zh.md)
