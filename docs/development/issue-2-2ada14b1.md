# Issue #2 开发文档

- 任务码  `2ada14b1`
- 派发基线  `de2420c10a4af428c26e3912d75345841a59ca27`
- 当前同步主线  `origin/main` `23dd80db918f9462ee0f16ebf4dc624b558d9f76`，已合入分支
- 分支  `codex/issue-2-2ada14b1`
- Worktree  `e2b-issue-2-2ada14b1`
- 执行会话  `执行会话 #2 · 命令实时输出与停止 · 2ada14b1`
- 文档状态  开发中。本轮沿用 Desktop 第二轮目标一、二的通过证据，补目标三的真实 Host/Remote 授权与选择代际，以及目标四的真实 SDK 句柄、插件缓存和内存测量。

## 需求目标

在 DSH 会话面板显示当前 Agent 命令的实时 stdout/stderr，允许单独停止命令并在详情关闭、重开或连接中断后恢复查看最近输出。命令输出和控制均按 DSH Session、当前沙箱选择代际及命令 ID 授权。保留 `e2b_run_command` 的前台 JSON 结果 `{ exitCode, stdout, stderr, truncated }`。

派发后先后同步 `81b4d56` 和 `2e30be6`，对应首轮集成提交为 `a25974f`。返修时在 `c1388ef` 合入 `caa13f1`，并将命令输出与主线的生命周期管理接线合并。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 分片 stdout/stderr、中文、未换行半行及结束前错误输出可见 | `e2b_run_command` → E2B 命令句柄回调 → Remote command stream → 会话面板详情 | 运行中首个分片可见；stdout/stderr 顺序、UTF-8 字符和半行保持；最终显示真实退出码、错误尾部及准确截断状态 | 只有工具结束后才显示，中文替换字符，丢失尾部错误、退出码或截断状态不准确 | A/B 运行时面板可见中文半行、续行和双流输出。B 在退出前显示错误尾部，退出码 7，`truncated=false`。D 超限后退出码 9，`truncated=true` | 通过。单独构造 UTF-8 多字节拆帧的行为未验证 |
| 2 | A/B 并行且单独停止 A，关闭详情仅取消订阅 | 两个独立 `e2b_run_command` 调用和各自的“停止命令”按钮 | 两个 SDK 句柄并行存活；停止 A 只 kill A，B 后续输出和沙箱仍正常；关闭详情保留命令运行；真实服务检查命令子进程 | A 的取消使 B、其子进程或沙箱失效；关闭详情 kill 命令 | A/B 同时运行 59 秒。单独停止 A 后 B 继续，C 在同一沙箱返回 0。关闭 D 的详情后 D 运行至自然结束 | 通过。未单独观测远端 shell 子进程 |
| 3 | 重开恢复最近输出、指出缺片段、切换或撤权后阻止旧调用读写 | 命令详情展开/重连、session-scoped Remote、选择代际校验 | 重开取到有界保留窗口；首尾回调序号可识别前置或内部缺片，字符级裁剪有独立标记；撤权后结束订阅且不再下发；过期选择的命令不能更新缓存、回传输出或通过 Stop 操作 | 重开空白或遗漏缺片提示；撤权后仍能看或停；切换选择后旧调用污染新选择状态 | 在 Desktop 重开 D 可见最近输出和回收、缺片提示。Box 覆盖撤权及选择代际检查 | 未验证。真实撤权和切换选择后旧调用读写、停止权限仍需补验 |
| 4 | SDK 累积输出与插件缓存均有界 | SDK 2.51 `CommandHandle` 输出回调、插件输出保留窗口和前台结果聚合 | 常驻 SDK/工具/面板/Remote watcher 缓冲各有明确上限和高输出断言；stdout 单独输出仍保留旧容量，失败保留 stderr 尾部；注明未知的最大入站分片与瞬时 RSS | 只限制 Remote 快照或工具返回，而 SDK 私有累积、插件历史或订阅对象仍随输出/订阅数量增长 | Box 覆盖缓存限制。模块模拟输入 25.6 MB，逻辑字符串保留上界为 40,960,000 UTF-16 单元。Desktop 可见 D 的截断、回收和错误尾部 | 未验证。实际 SDK 和插件缓存峰值、单个入站分片及进程 RSS 缺少测量 |

## 起始审计（提交开发文档时）

### 已实现

- `src/tools/commands.ts::registerCommandTools` 注册 `e2b_run_command`，输入 cwd 校验为绝对路径，工具返回 `{ exitCode, stdout, stderr, truncated }`。`src/tools/shared.ts::MAX_COMMAND_OUTPUT_CHARS` 当前为 100,000，输出只在命令完成后截短。
- `src/runtime.ts::run` 调用 `sandbox.commands.run`，传递工具取消 signal；对 E2B `CommandExitError` 保留退出状态和双流结果。`test/runtime.test.ts` 已覆盖非零退出结果。
- `src/tools/tracking.ts::trackTool` 按 DSH `callId` 独立记录活动，工具 signal 取消会标记该次活动。`src/panel.ts::PanelState` 用 session 区分并行活动。`test/panel-state.test.ts` 已覆盖并行活动及一个调用的 signal abort。
- `src/panel-remote.ts::panelStream` 和 `src/client/panel-source.ts::panelSource` 提供 session scoped 面板快照与订阅重连。Host 对每个 frame 检查 `remoteAccess.allows`，客户端收到拒绝会清除当前快照。相关验证在 `test/panel-remote.test.ts`。
- `src/client/panel-details.tsx::SandboxDetails` 展示当前工具短预览和运行时长，提供暂停/销毁控制，但没有命令输出详情和单命令停止。
- `dist/index.js` 包含锁定 E2B 2.51 命令句柄实现，可见 UTF-8 streaming `TextDecoder` 及每个分片追加到 `_stdout` / `_stderr`；句柄结束后 `wait()` 从完整缓存构造结果。`Commands.run` 使用 `start` 后等待 `proc.wait()`。构建入口 `dist/index.js`、`dist/client.js`、声明文件均受版本控制。

### 部分实现

- SDK 命令运行期间已经有 stdout/stderr callback 能力，插件 `run` 路径未传入 callback，而采用 `commands.run` 的最终结果。因此命令预览和面板活动可见，内容要等命令完成才进入 Agent 工具结果。
- 命令执行 signal 已传到 SDK，但目前未建立可从详情单独调用的 session/sandbox/selection/callId 句柄登记，也没有验证停止单个句柄不影响同一 Sandbox 的其他句柄。
- 已有面板流可以重新订阅最新的元数据快照，但 `PanelSnapshot` 没有命令输出、输出序号、保留窗口边界或缺失片段信息。
- 结果字符串有 100,000 字符事后截断，stdout 优先，stderr 使用余量。此限制不能限制 SDK 内部完整 `_stdout` / `_stderr`，也没有输出长度、截断和失败尾部专项断言。

### 缺失

- 没有有界的命令输出会话状态、增量回调写入或运行中输出 Remote。
- 没有每命令序号/恢复快照/缺片段识别，没有详情展开、重新订阅或命令级 Stop UI。
- 没有输出访问和写入过程的选择代际检查、撤权后命令数据清理及旧命令的失效处理。现有选择变更只清除 Panel activity，不约束运行时 callback。
- 没有针对大量输出时 SDK 句柄内部累积和插件保留缓存上界的证据。

### 未验证

- 起始审计时，真实 Remote/Host 或 DSH Desktop 的首段显示、重连及授权撤销均待验证。
- E2B SDK 的命令级 `CommandHandle.kill()` 可从打包代码确认，A/B 在目标云端点并行及停止的行为仍需 Box/服务端验证。
- 当前 worktree 未安装依赖，专项测试、typecheck、build 和 `dist/` 漂移尚未验证。

## 当前实现状态

- `src/runtime/commands.ts::CommandManager` 使用独立 `commands.start()` 句柄和 callId 管理并行命令。回调分片分别写入前台结果聚合和命令输出缓存，Stop 只对目标句柄调用 `kill()`。准备期间可登记、订阅和停止；句柄返回后重新检查授权和选择代际。
- `CommandOutputStore` 为每条命令保留至多 24,000 个字符、256 个回调区间和 4 个 watcher，完成记录四分钟后过期。恢复时通过回调序号、首个保留序号及截断标志标出缺片。选择失效后拒绝旧调用的输出读写，详情关闭仅取消 watcher。
- `CommandResultBuffer` 保留既有四字段工具 JSON，stdout 单独输出最多 100,000 字符；混合输出时为 stderr 尾部保留最多 25,000 字符。输出回调期间同步修剪固定依赖 E2B SDK 2.51 的 `_stdout` 和 `_stderr` 私有字符串。
- UI 在当前命令行提供完整输出详情和单命令停止，详情显示 stdout/stderr、完成状态、退出码、历史截断和缺失片段提示。旧 Host 快照缺少 `commands` 时兼容为空列表。
- 新增输出缓冲、运行时并行/停止、准备与撤权竞争、Remote 授权和旧快照覆盖。当前测试对 SDK 字段使用 mock 句柄，没有直接实例化 SDK `CommandHandle` 或验证解码器的分字节 UTF-8 行为。
- Box 在 `17520bf60c709d87ceba994864a55468cc5dee45` 的返修复验中通过七个专项文件 82/82、全量 11 个文件 108/108、typecheck 和 build，build 后四个跟踪 `dist/` 产物无漂移，main1 已释放并回读空闲。
- main1 缺少 E2B 服务配置。第二轮使用已配置的 DSH Desktop 在阿里云深圳服务完成命令输出、并行与单独停止检查。[验收记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7880932553)

## 修改范围

### 纳入本任务

- `src/tools/commands.ts`、`src/commands/result-buffer.ts`：前台工具接入运行期间输出，保存其 JSON 结果契约和有界聚合。
- `src/runtime.ts`、`src/runtime/commands.ts`、`src/commands/output-store.ts` 与 `src/commands/types.ts`：启动并发 SDK 句柄、独立取消和 stop；以 Session、sandbox selectionId、callId 绑定命令，拒绝过期调用的输出读写。
- `src/panel-types.ts` 和新增命令 wire/Remote：会话授权的命令快照、序号、缺失范围、停止命令入口。
- 复用 `src/client/panel-source.ts` 的面板观察入口，由 `src/client/panel-details.tsx` 增加命令详情订阅、重开恢复、输出间隙/保留窗口提示、单命令停止和停止反馈。
- 相关 `test/*.test.ts` 专项覆盖。最终由 Box 更新 `dist/index.js`、`dist/client.js`、声明。

### 共享入口接线

- `src/index.ts::apply` 和 `src/runtime.ts::SandboxRuntime` 建立/释放命令管理资源并提供到 Remote controller。
- `src/tools.ts::registerTools` 对命令工具沿用现有 `trackTool`，不得让一次 panel watcher 取消传播到运行中命令。
- 复用 session `remoteAccess` 资源声明和每次帧发送前授权检查。Stop 操作同时验证当前 `selectionId`、sandbox ID 和命令归属。
- 每个输出分片写入 Host 缓存前检查当前选择代际和 session 活性。选择改变时使旧命令失效并拒绝继续输出到客户端。

### 明确排除

- 不新增后台任务列表/进程历史（#5）、PTY 输入（#6）、长任务调度、文件/日志导出或额外厂商环境矩阵。
- 不改变 E2B 工具外层 JSON 结果字段和既有权限边界，不改 sandbox 级 pause/destroy 语义。
- 原执行会话在取得 FIFO 名额后执行 Desktop 验收。依赖安装、全量测试、类型检查和构建在 Box 执行。

## 模块和接口设计

- **命令执行**由 `src/tools/commands.ts` 把 SDK `start()` 的 stdout/stderr 回调交给 `src/runtime/commands.ts::CommandManager` 并等待同一个句柄完成。stdout/stderr 使用 SDK UTF-8 streaming decoder 的文本分片，保留未换行内容。命令 id 使用 DSH callId，工具最终仍返回相同字段。非零退出码由 `CommandExitError` 转为真实 exitCode 与有界输出结果。
- **命令登记与输出缓存**按 `(sessionId, selectionId, callId)` 关联 SDK `start()` Promise、CommandHandle、停止状态、单调分片序号、有界最近输出窗口和工具结果聚合器。命令工具先按当前选择代际登记输出项，再等待凭据/部署校验，详情可在准备期间连接，Stop 可阻止命令启动。`CommandOutputStore` 对每项总计保留最多 24,000 个 UTF-16 代码单元，其中 stdout 16,000、stderr 8,000，另限制 256 个分片；单会话最多保留 16 项，全局最多保留 128 项，完成项四分钟后过期。每项最多允许 4 个命令输出订阅。相同流的连续小分片按 4,096 字符合并，订阅最多每 40ms 推送一次完整有界窗口。连续片段以首尾回调序号表示，淘汰后通过首个序号、序号区间和 `historyTruncated` 提示前置或内部缺片。超过分片数时优先淘汰 stdout 分片，以尽量保留 stderr 错误尾部。
- **Stop 与生命周期**的 Remote stop 只调用目标 CommandHandle 的 `kill()`，通过目标 commandId 查到关联 sandbox handle，不调用 Sandbox.kill。Agent 原工具 signal 和用户 Stop 均只作用于该 commandId。句柄尚未返回时保留 `start()` Promise 并在其就绪后 kill，不通过 abort `start()` 请求避免丢失后续终止所需的句柄；kill 前重新核验授权和选择，重复 Stop 共用同一个 kill Promise。Remote 超时前未拿到句柄时保留经授权的 Stop 意图，句柄就绪后再核验权限和选择并终止。SDK 返回“进程不存在”时不把命令标为已取消，返回“已结束”状态并等待实际完成结果以保留退出码。详情取消订阅只关闭 watcher，不触发命令停止或 SDK disconnect。命令自然结束、取消、选择失效和 Host dispose 会释放登记资源。
- **Wire/Remote**以 sessionId 为授权资源。普通面板流只携带轻量命令摘要，输出内容仅从命令详情 Remote stream 下发。Watch 在每帧重验 session 授权与 selectionId，授权检查每 250ms 轮询以使空闲流也能在撤权后结束。Stop 使用 `(sessionId, sandboxId, selectionId, callId)` 精确路由到一个句柄，并在操作前后复核授权和选择。
- **客户端订阅**按展开的命令 id 延迟启动，关闭详情只 abort 当前 Remote watcher。重新展开后读取 Host 最近保留窗口，`firstSequence` 和 `historyTruncated` 提示已淘汰范围。Remote 正常结束或撤权时清除当前输出组件内容，选择代际改变时通过组件身份重置旧 frame。
- **UI**沿用会话面板当前命令和短预览，在运行中的命令行提供“查看完整输出”和“停止命令”。详情明确显示运行/成功/非零失败/停止中/停止结果/连接中断，stdout 与 stderr 有流标签，显示退出码、截断或缺片段说明。停止按钮仅禁用目标命令。
- **有界内存**锁定 `e2b@2.51.0`。SDK 私有 `_stdout`/`_stderr` 字符串合计最多 100,000 字符，工具结果聚合器另行最多 100,000 字符；这两层的每条命令总预算分别计算。单 stream 最多保留 100,000 字符，混合输出时给 stderr 尾部最多 25,000 字符并压缩 stdout 前缀。面板常驻缓存最多 3,072,000 字符（128 项 × 24,000）、32,768 个输出分片；最多 512 个命令订阅器，每个订阅最多持有一个 24,000 字符快照。CommandManager 最多持有 128 个活动句柄，单会话最多 16 个。按每项 SDK 缓冲 100,000、工具结果另 100,000、面板缓存 24,000 及每项最多 4 个订阅快照 96,000 字符计算，常驻字符串上界为 40,960,000 UTF-16 代码单元，约 78.1 MiB，另加分片对象。此逻辑缓存上界不代表进程 RSS 峰值，E2B 单个入站事件的最大尺寸与 JavaScript 拼接/序列化的瞬时副本没有锁定上限，真实瞬时峰值仍需 Box 实测。SDK 私有字段依赖由固定版本测试保护。

## 保留行为

- `e2b_run_command` 入参、cwd 校验、工具名称、timeout 和成功/非零退出处理方式继续兼容现有调用方。只含单一 stream 时继续保留最多 100,000 字符；混合输出超限时最多留 25,000 字符 stderr 尾部并从 stdout 头部扣除等量预算。
- 前台输出对象继续包含 `exitCode`、`stdout`、`stderr`、`truncated` 四字段；截断布尔值必须反映任何 stream 或最终响应有字符被丢弃。
- 工具仍要求调用 Agent 和当前 session 已选中的 Sandbox。命令预览沿用现有脱敏/白名单函数，不在 Panel activity 或普通日志中增加原始 shell 命令。
- Remote 仍按 session 授权，管理权限、sandbox 选择校验和现有 pause/destroy 交互不变。订阅生命周期与运行命令生命周期分离。

## UI 示意图

```text
E2B 沙箱                                                    ①
  ◉ sbx-a8f32b · 执行命令                  3分12秒  ﹀

    当前命令                                   运行 23 秒
    ┌────────────────────────────────────────────────────────────┐
    │ $ npm run build                                            │
    │ > vite build                                               │
    │ transforming (1248) modules...                             │
    └────────────────────────────────────────────────────────────┘

    [查看完整输出]  [停止命令]

┌──────────────────────────────────────────────────────────────────┐
│ 命令输出 · sbx-a8f32b                              [关闭]        │
│ build-001 · npm run build · 运行中 23 秒                        │
│ stdout     > vite build                                         │
│ stdout     transforming (1248) modules...                       │
│ stderr     src/main.ts(8,3): error TS2322                        │
│                                                                  │
│ [较早输出已截断]  [输出片段缺失，重新连接以查看最近输出]          │
│                                                   [停止命令]     │
└──────────────────────────────────────────────────────────────────┘

完成  已完成 · 退出码 0 · 输出已截断
失败  执行失败 · 退出码 1 · 保留 stderr 尾部
停止  正在停止… → 已停止 / 停止失败 [重试]
断线  输出连接中断 [重新连接] · 标出无法恢复的片段
```

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 命令回调、UTF-8、半行、stdout/stderr 顺序、退出码与截断聚合 | `npx vitest run test/commands-output.test.ts test/runtime-commands.test.ts` | 分片在完成前可观察，结果四字段与既有 schema 一致，超过上限有明确标记并保留错误尾部 | 本机或 Box |
| 快速检查 | 两命令并行及单独 kill、准备/句柄就绪前停止、重复 Stop、授权撤销和选择代际改变 | `test/runtime-commands.test.ts`、`test/panel-remote.test.ts` | stop A 不调用 B/Sandbox kill；kill 前复核授权；旧代际无读写；重订阅取到有界窗口和缺失标记 | 本机或 Box |
| 快速检查 | 旧 Host 快照和撤权后的命令输出订阅 | `test/client-panel.test.ts`、`test/panel-remote.test.ts` | 缺少 `commands` 的旧快照安全补空；非法值拒绝；撤权后流结束且 UI 清除旧 frame | 本机或 Box |
| 快速检查 | SDK 与插件内存保留上限 | 针对固定 E2B 2.51 CommandHandle 的多批次输出测试 | SDK `_stdout/_stderr`、Host ring、Remote watcher 数和前台结果均不超过记录的常驻上限，截断和尾部断言正确 | 本机或 Box |
| 专项测试 | 真实 E2B 命令增量输出、退出和单独停止 | 对应 `npm test` 专项与 `test/aliyun-smoke.mjs` 可用服务路径 | 运行中首段可见，真实 exitCode 可靠，A/B stop 隔离，检查 shell 子进程是否随目标 stop 退出 | Box/配置服务 |
| 全量验证 | `npm ci`、`npm test`、`npm run build`，检查生成的入口与声明 | 按精确 SHA 在已分配 Box 执行 | 全量通过，build 含 typecheck，取回 dist 后 diff 与源码、测试一致 | Box |
| Desktop 验收 | 真实 Agent 会话看首段、展开/关闭/重开、stop、重连和 UI 状态 | 原执行会话按 FIFO 取得 Desktop 唯一名额后执行，单轮 30 分钟 | 按需求矩阵真实入口逐项记录通过、未通过或未验证及证据 | 本机 DSH Desktop |

## 云沙箱验证计划

- 源码、测试和 dist 在 `17520bf60c709d87ceba994864a55468cc5dee45` 已通过专项、全量测试、typecheck/build 与 dist 无漂移。本次交接文档提交沿用该代码证据。源码、测试、dist 或行为变化时，由 Box fetch 专属分支的最新远端头并按需复验。
- 用途为安装冻结依赖、运行命令流/Remote 专项、`npm test`、`npm run build`（含 typecheck），预计约 10–15 分钟。调度在 #15 按需分配 Box，执行会话在调用前回读归属。
- Box 从 GitHub fetch 专属分支最新远端头，回读 HEAD 和 tree SHA 后执行 `npm ci`、Issue #2 专项、`npm test`、`npm run typecheck`、`npm run build` 并检查 dist。
- 若 build 改变受跟踪 `dist/`，取回生成产物，在本 worktree 与源码/测试同一提交推送；之后由 Box fetch 分支最新远端头并复验。只修改开发文档或进度说明时不另行登记或启动 Box。
- 完成后停止进程，按技能释放 Box 并回读空闲，再由原执行会话登记 Desktop 复验队列。

## 风险和未验证项

- E2B SDK 2.51.0 在公开 CommandHandle API 下会累计 stdout/stderr。对私有 `Commands.start()`、`_stdout` 和 `_stderr` 修剪依赖锁定 SDK 实现。测试锁定 package-lock 的 `e2b` 版本并在句柄字段缺失时失败，但没有直接实例化真实 SDK 句柄。
- Desktop 已观察到完整中文半行和续行。专项用字符串模拟 SDK 回调，尚未单独验证 `TextDecoder` 处理跨分片 UTF-8 字节的情况。
- SDK callback 在句柄内部先追加文本再调用插件，因此单个协议分片可能短暂超出缓存限额。常驻缓冲上界可计算，入站单分片长度、JavaScript 拼接/Remote 序列化副本及真实进程 RSS 峰值仍未量化。
- 大输出工具最终结果仍需要返回有界字符串。stderr 出现后会按 stderr 尾部长度缩减 stdout 前缀预算，并准确设置 `truncated`。
- `CommandHandle.kill()` 针对命令 PID。上游报告 shell 子进程可能在 kill 成功后存活，Box 能使用真实配置时需核验进程树，否则该项保持未验证。https://github.com/e2b-dev/E2B/issues/1034
- 第二轮已观察到同一沙箱中两个命令并行，停止 A 后 B 继续，并可执行 C。远端子进程缺少独立观测。
- 真实 Remote 撤权与选择代际切换、SDK 私有内存和进程 RSS 未完成真实验收。Desktop 观察结果见末尾复验记录。

## 开发记录

### 本轮目标三、四补证计划

本轮保留原任务码、分支、worktree 和 draft PR #26。已同步最新主线 `23dd80d`，合入内容为流程技能，源码、测试和 dist 与 Box 通过的 `17520bf` 一致。第二轮真实会话目标一、二的结论继续沿用。

| 目标 | 入口与方法 | 本轮通过条件 | 当前状态 |
| --- | --- | --- | --- |
| 3 · 撤权 | 真实 DSH 0.3.0-rc.4 Client Remote → Host Gateway → PanelController → SandboxRuntime，使用 guest 的真实 session policy，撤销 binding 后 invalidate | 已打开命令流在空闲撤权或下一输出前结束，新 watch、Stop 和 manage 拒绝，副作用前撤权的在途 Stop 不 kill | 待执行 |
| 3 · 选择代际 | 真实 SandboxRuntime 重连同一 sandbox ID，观察 selectionId 更新，再经 Remote 访问旧 target | 旧 watcher 结束，旧 target 的读取、Stop 和 manage 失效，旧 callback 不改新选择或缓存，新命令仍可运行 | 待执行 |
| 4 · SDK 与缓存 | 使用锁定 e2b 2.51.0 的真实 Commands.start 与 CommandHandle，以受控 Connect Transport 逐片输入字节，经 CommandManager 正常回调处理 | SDK 真实 `_stdout/_stderr`、工具结果、Host 保留窗口及慢订阅快照均在逻辑限额内，stderr 尾部、UTF-8 和截断准确 | 待执行 |
| 4 · 内存观测 | 输入分阶段增长至固定总量，记录每阶段实际保留字符、分片数、采样 heapUsed/RSS、GC 后保留量和最大入站片段 | 记录实际数值、采样间隔及测量边界，区分缓存逻辑上界、采样峰值和入站暂态 | 待执行 |

生产模块沿用现有 `src/runtime/commands.ts`、`src/commands/*` 和 `src/panel-remote.ts`。新增测试限定为真实策略与 SDK 实例缺口，分别放入独立测试文件，并遵守文件行数限制。若观测到生产缺陷，在上述模块内最小修复。重型测试和高输出采样按技能申请 Box，由 Box fetch 本分支最新远端头执行。

撤销某个 Remote peer 的授权后，该 peer 的输出读取和控制按当前策略拒绝。Agent 前台命令由原工具调用持有，继续通过有界缓存完成既有结果契约。切换选择通过 selectionId 同时拒绝旧调用读写，并清理旧输出。测试将分别观察这两个边界。

受控 Transport 提供 SDK 协议字节事件，实际 SDK 处理解码、累积、回调和 wait。测量对象为真实 SDK 与插件实例。云后端传输层的最大分片、真实服务进程树及服务端内存继续以已有证据范围记录。

Desktop 补验保持短消息和实际面板操作，计划在取得 FIFO 名额并明确唤醒后执行。

```text
专属 DSH 会话
  短消息  在当前沙箱运行 25 秒，每秒输出一条带序号的中文
  面板    展开命令详情，确认运行中的新分片
  短消息  重新连接当前沙箱
  面板    选择代际更新，旧详情关闭或清空，旧 Stop 失效
  短消息  输出“新选择可用”
  面板    新命令输出可读，当前选择仍可用

撤权佐证
  真实 Client Remote / Host Gateway 的受控 policy 测试
  授权 → 已打开详情 → 撤销 binding → 旧流结束
  旧 watch / Stop / manage → denied，SDK 副作用不增加
```

完成补证后更新本文件、Issue #2 和 #15，向调度申请 Desktop FIFO，再结束本轮并等待明确唤醒。

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理与设计 | 核对 Issue #2/#1/#15、仓库规则、工作树和基线；完成源码、测试、dist 与 SDK 2.51 调用路径审计，提交并推送开发文档 | 需求梳理评论 `https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7871821626`；不可变文档评论 `https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7871873808`；主线同步评论 `https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7871894901` | 完成实现、自测并申请 Box |
| 2026-12-20 | 实现与集成 | 新增命令管理器、SDK/结果/面板三层有界缓冲、命令输出订阅限额、session-scoped detail/stop Remote 和面板输出 UI；补充错误尾部、准备期间停止、SDK 句柄就绪前停止、重复停止、kill 已结束进程、序号缺口、旧 Host 快照及 Remote 撤权覆盖；在实现提交后合入最新主线 `2e30be67740d33f797bcce035196c69ed88f82e5` | 提交 `21efa1acbbf1c29b440a52dee3d72a6c9d5144e3`；集成提交 `a25974ff09e5ad4ff3223564806536a8da4ecbd1`；Node 24 语法检查和 `git diff --check` 通过；Node 24 对 200,000 次交替 stdout/stderr callback（25.6 MB 输入）的模块模拟通过，SDK/结果各不超过 100,000 字符，Host 窗口 24,000 字符/188 个分片，GC 后 heap 为 9,014,584 B，GC 样本最大 9,024,528 B；该模拟使用模块和句柄 stub，不代表真实 E2B SDK 实例或进程 RSS 峰值。本机无依赖，Vitest/typecheck/build 和 `dist/` 尚未运行，真实 E2B 进程树与 Box 验证待执行 | 更新文档并推送候选 SHA，申请 Box 执行专项、完整测试、类型检查和 build |
| 2026-12-20 | Box 候选专项 | main1 对候选 SHA `3fe364308d176ac26ac8cc5c04b51704923afb12` 完成 `npm ci`；专项 37 项中 35 项通过，2 项 mock 断言失败，另有 `panel-remote.test.ts` 变量重复声明导致套件解析失败；专项失败后 shell 按 `set -e` 停止，因此全量测试、typecheck 和 build 未运行 | 两个断言分别未模拟 stdout 回调导致自然退出结果缓冲为空、以及空 stderr 时错误地期望 75,000 字符上限（实际单流上限为 100,000）；已按实际契约修复测试变量冲突和断言。主机工作树有改动前候选失败日志；`npm ci` 成功 | 推送修复后的精确 SHA，请调度更新 main1 登记后继续专项与全量验证 |
| 2026-12-20 | Box 候选复测 | main1 对修复候选 `3beb7ae200f2e6200480fb61b809bb20b26fd147` 的专项运行 42 项中 41 项通过，1 项失败 | 剩余失败来自 stale-selection 测试把 mock `wait` 写成 Promise 而不是 `CommandHandle.wait()` 方法；同步修正 mock，并提前附加预期拒绝断言以消除未处理拒绝警告。全量测试、typecheck、build 尚未运行 | 推送修复后的精确 SHA，请调度更新 main1 登记后再次复测 |
| 2026-12-20 | Box 全量测试首轮 | main1 对 `4155972b38493722bed8ae4cb288afe223cb99a8` 的专项 42 项通过；完整 `npm test` 为 74/76 项通过，2 项失败，其余 9 个测试文件通过 | `test/panel-lifecycle.test.ts` 两个旧 fixture 仍 spy `Sandbox.commands.run`，而实现使用 `commands.start()`；mock 未拦截调用导致 E2B SDK 访问测试端点并收到网络错误。已将 fixture 更新为 mock `CommandHandle`，使生命周期测试覆盖新调用入口。typecheck/build 尚未运行 | 推送修复后的精确 SHA，请调度更新 main1 登记后继续全量验证 |
| 2026-12-20 | Box typecheck 首轮 | main1 对候选 `0a4c1f43f6cf0d2749f88d25fda45a3588654a1f` 的专项 54/54 项、完整 `npm test` 76/76 项通过；`npm run typecheck` 发现 5 个类型错误，build 尚未运行 | SDK `Commands.start` 私有声明导致直接类型查询失败，回调参数失去推导；SDK kill Promise 可选属性未收窄；工具 `callId` 输入类型过窄；测试引用 SDK 私有方法类型。已改为局部结构接口并显式收窄这些边界 | 推送类型修复候选，更新 #15 的精确 SHA 后重跑测试、typecheck 与 build |
| 2026-12-20 | Box 最终代码/产物复验 | main1 从 GitHub 检出 `e3ce776687799efe13159aa26a6414460ecf1b8a`，tree `585782a67c80e670d1f14f09db38bb529788db2e`；专项 54/54、全量 `npm test` 76/76、`npm run typecheck`、`npm run build` 均通过；build 后 `git diff HEAD -- dist` 为空 | `dist/index.js`、`dist/client.js`、`dist/index.d.ts`、`dist/client.d.ts` SHA-256 与提交中分别一致，为 `2f632ab6a2eb33d74dba6011bdbbdc4505e3c16d62ec0be0cc779dc8d5340847`、`0c2d29e3bd6820a57ab7ed12b384cef736868e7c0ed7e120ce5c561f2c05d949`、`8d07e272b6efaee678bc13400f009371ea717f4a9e801e031b2b69e3b501809d`、`3f28870b19fcbacda58f5afda847ad78f035bf39afeb1380368a6c3b55bc8bd6`。Box 无真实 E2B API key，远端并行、停止与进程树未验证；main1 已在 #15 释放并回读空闲 | 更新验证矩阵和文档阶段，按最新文档 SHA 做最终检查后创建 draft PR |
| 2026-12-20 | 文档候选 Box 复验 | main1 对开发文档候选 `9678253427403e3dff09c1960e7da2e276f0a1b6`、tree `a16c1309ee55d3f8bcd08c963022b40287593fa3` 运行专项 54/54、全量 `npm test` 76/76、`npm run typecheck` 和 `npm run build`，全部通过 | Build 后四个受跟踪 `dist/` 文件无差异，SHA-256 分别与已提交产物一致 | 校准文档状态、PR 链接和交接项；复验最新 SHA 后交接 |
| 2026-12-20 | Draft PR 与 Box 最终复验 | Draft PR #26 面向 `main` 创建；main1 对 SHA `7ff23545bea2f4b2519b0e78e880c8d149a098d4`、tree `dd8f794c4b89c759850600f60b4a5200d3d035b0` 运行专项 54/54、全量 `npm test` 76/76、typecheck/build，全部通过 | Build 后 `git diff HEAD -- dist` 为空，四个产物摘要一致。PR https://github.com/admintertar/dsh-e2b-sandbox/pull/26。main1 已释放并回读空闲；真实 E2B、Remote/Host/UI 与 Desktop 场景未验证 | 补齐文档交接字段后按新 SHA 最终复验，更新 PR 文档链接和 Issue 状态 |
| 2026-12-20 | Desktop 返修首轮 Box 专项 | main1 从 GitHub 检出 `c1388ef174c53b4ffa9ccb4210faa5aea15b047c` 并完成 `npm ci`；Issue #2 专项 69/78 项通过、7 个文件中 4 个通过、3 个失败 | 三类根因已定位并在本地修复：旧 panel fixture 缺 `commands`、command-panel 未 mock DSH primitives、panel-lifecycle 仍 mock 旧 `commands.run` 入口。专项失败后未运行全量测试、typecheck、build 或 dist 检查；`git diff --check` 通过 | 推送修复后的分支头，在 main1 重跑专项、`npm test`、typecheck/build 和 dist 无漂移核对 |

## 首轮交接记录（历史）

- 代码和 `dist/` 的已验证提交  `a7fb8f62086065cff19709cc505327575b3c1e49`
- 最终分支头为文档/进度说明提交；Box 已验证源码、测试和 dist 的 SHA 为 `a7fb8f62086065cff19709cc505327575b3c1e49`
- 远端分支  `codex/issue-2-2ada14b1`
- Draft PR  [#26](https://github.com/admintertar/dsh-e2b-sandbox/pull/26)，面向 `main`，当前为 draft
- 当前已运行测试和构建  `main1 在 a7fb8f6 上专项 49/49、npm test 76/76、typecheck、build 通过；build 后 dist 无漂移。后续仅文档/进度提交未改变这些被测内容`
- 需求矩阵结论  `自动化测试、缓存上限和构建通过；四个用户目标的真实服务验收未验证，矩阵按项列出证据范围`
- 未验证项和下一步  `缺少 E2B API key，未测真实 A/B 服务端并行、kill 与 shell 子进程；未实例化 SDK 2.51 CommandHandle 验证字节级 UTF-8；真实 Remote/Host/UI 及本机 Desktop 验收待后续验收`

## Desktop 返修记录

首轮真实 DSH 会话中 A 超时后 B 才启动，未能操作独立停止。第二轮复验在同一助手批次中观察到两条命令同时运行并成功单独停止 A。[首轮失败报告](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7879387313) · [第二轮复验报告](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7880932553)

对照 DSH 工具调度包 0.3.0-rc.4，未显式声明并发安全的工具默认归为 exclusive。命令管理器原本分别维护每个命令句柄，A/B 串行由工具管线调度引起。本轮已给 e2b_run_command 声明独立调用可并行，并补注册工具 classifier 断言。

最新 origin/main 为 caa13f180b611edabe942f82ad5ccf3a069a018b。返修分支已合入该主线，并保留 Issue #4 的 lifecycle 管理与 Issue #2 的命令输出、Remote、UI 的功能联合。恢复命令在 selection 校验期间提前登记，Remote stream 取消仅取消订阅，命令 Stop 仍对单个 CommandHandle 执行。真实输出缓存、SDK 累积、授权与进程树行为尚待重验。

本机专属工作树没有 `node_modules`，未运行本机 Vitest、typecheck 或 build。Box 首轮对 `c1388ef174c53b4ffa9ccb4210faa5aea15b047c` 完成 `npm ci` 后运行 Issue #2 专项，7 个测试文件中 4 个通过、3 个失败，69/78 项通过。`test/client-panel.test.ts` 的 8 项失败来自旧面板快照 fixture 未提供 `commands`；`test/command-panel.test.ts` 在无 `window` 的 Box 环境加载 DSH UI primitives 失败；`test/panel-lifecycle.test.ts` 仍 spy 已不再使用的 `Sandbox.commands.run`，导致测试落到真实 E2B SDK 请求并 fetch failed。专项失败后停止，因此该候选没有运行完整 `npm test`、typecheck、build 或 dist 核对。
本轮修复让 `SandboxDetails` 对缺少 `commands` 的历史快照使用空列表，增加 `parseSnapshot()` 归一化旧快照的直接断言，给 `command-panel.test.ts` 加入与现有 client panel 测试一致的 DSH primitives mock，并将 paused/unknown 生命周期 fixture 改为 mock `commands.start()`、stdout/stderr callback 和非零退出时的 `CommandExitError`。`git diff --check` 已通过。main1 随后从合并后的源码重新构建四个产物，最终复验结果见下文。

## 返修复验补记（2026-12-20）

本补记记录 Box 阶段自动化结果。首轮交接与验收失败记录保留在前文，当前真实验收结论见末尾“Desktop 第二轮复验”。

| 编号 | Box 自动化证据 | 覆盖范围 |
| --- | --- | --- |
| 1 | `17520bf` 的命令输出和运行时专项通过 | 分片、stdout/stderr、非零退出、错误尾部与截断 |
| 2 | `17520bf` 的并发与停止专项通过 | DSH 工具并发声明、独立句柄、单命令 kill、关闭订阅，以及并发 Stop 等待后复核授权和选择代际 |
| 3 | `17520bf` 的输出缓存和 Remote 专项通过 | 旧快照兼容、缺片、选择代际和撤权后旧订阅拒收后续快照 |
| 4 | 高输出测试和缓存约束通过自动化验证，逻辑字符串保留上界为 40,960,000 UTF-16 code units，约 78.1 MiB，另含有限分片和订阅元数据 | 插件缓存自动化通过，真实 SDK 私有缓冲与进程 RSS 未测。单个入站分片及序列化瞬时副本未量化 |

main1 从 GitHub fetch 并检出 SHA `6ed69963766ce0c8d007bb64e37162d29348e53a`，tree `de0f40b0159c42968702d3f82471db2e75742372`。`npm ci`、Issue #2 七个专项文件 81/81、全量 `npm test` 11 个文件 107/107、`npm run typecheck` 与 `npm run build` 均通过。构建更新了四个受跟踪 dist 文件。Box SHA-256 为 `dist/index.js` `929cf8b82f57cc94119e2a75f8ecea348447ea252edc47f91825c25c22968121`，`dist/client.js` `dd5fc776f572b2bce05705bc8a086ba38cfe58f49264cd7b519ba2a9e8feeb1a`，`dist/index.d.ts` `b0e1465de8f4852c859934e5818baf12b2e1ed50d497519edbaa937a2765b0ef`，`dist/client.d.ts` `cd4d5a47d2e2f80adfb3a5a88d1e976482b061569ae4f1f8e2687cbd6f51be87`。这些产物已取回，本地 SHA 与 Box 一致，bundle 语法检查通过。

在 `6ed6996` 之后，Stop 的并发调用现在等待正在运行的同一个 Stop attempt，再对第二个调用复核授权和选择代际。`test/runtime-commands.test.ts` 新增延迟 kill 断言。该修复已在最终候选 `17520bf` 的 Box 专项、全量测试、typecheck/build 和 dist 无漂移复验中通过。main1 已释放，#15 已回读为空闲。

Agent 命令执行保留既有前台结果契约。面板 Remote 授权被撤销时，该授权的输出订阅结束，后续快照和 Stop 请求重新检查授权。Agent 命令继续运行并按既有调用完成前台结果，新获授权的订阅可以读取有界最近输出。已发出的在途快照无法撤回。新增 Remote 集成断言覆盖撤权后底层命令流又产生快照时旧订阅的访问拒绝，已随 `17520bf` 在 Box 通过。

## Box 返修交接

- 远端分支为 `codex/issue-2-2ada14b1`，已包含 `origin/main@caa13f180b611edabe942f82ad5ccf3a069a018b`。源码、测试和 dist 的已验证提交为 `17520bf60c709d87ceba994864a55468cc5dee45`，tree 为 `48612c740a7a4d21d175de57af8db4c2db384375`。本次后续提交仅更新开发文档。
- 本机轻量检查 `git diff --check`、`node --check dist/index.js` 和 `node --check dist/client.js` 均通过。专属 worktree 缺少 `node_modules`，Vitest、typecheck 和 build 在 main1 执行。
- main1 从 GitHub fetch 分支并检出 `17520bf`。冻结依赖已通过 `npm ci`，最终复验的 Issue #2 七个专项文件为 82/82，全量 `npm test` 11 个文件为 108/108，`npm run typecheck`、`npm run build` 和构建后 `git diff --exit-code HEAD -- dist` 均通过。
- Box 检查进程已结束，main1 已 release，`sandbox.py status` 与 #15 均回读为空闲。
- 该阶段将分支交给原执行会话进行 Desktop 复验。[Draft PR #26](https://github.com/admintertar/dsh-e2b-sandbox/pull/26)

最终构建产物在 main1 与本地逐一核对一致。

| 跟踪产物 | SHA-256 |
| --- | --- |
| `dist/index.js` | `3b303ff671051d2df6cf71658f511a39c7e5ac336e700217b79a11268b4e0972` |
| `dist/client.js` | `dd5fc776f572b2bce05705bc8a086ba38cfe58f49264cd7b519ba2a9e8feeb1a` |
| `dist/index.d.ts` | `b0e1465de8f4852c859934e5818baf12b2e1ed50d497519edbaa937a2765b0ef` |
| `dist/client.d.ts` | `cd4d5a47d2e2f80adfb3a5a88d1e976482b061569ae4f1f8e2687cbd6f51be87` |

## Desktop 第二轮复验（2026-12-20）

第二轮预算为 30 分钟。台账于 04:45 UTC 启动，04:54 确认插件加载，05:07:38 结案并释放 Desktop，累计约 22 分 36 秒。

- 验证码 `v256e8dea`，验收分支 `codex/issue-2-2ada14b1`，分支头 `3d66d0155a3755ffe705215234aa1152f6dec42c` 与 Box 通过的 `17520bf` 仅有开发文档差异。安装包 SHA-256 为 `bedb0acc1d9e108d6032e47cb2ef8f4e37b57d7b78f2f91eae55e4b3b18515fa`。同版直接安装后仍检测到旧文件，停用、移除并重装后，四个安装产物的摘要与 main1 逐一匹配，Desktop 显示组件运行中。
- 目标一通过。真实面板在 A/B 运行期间显示中文半行、续行、stdout/stderr 交错分片。B 仍运行时已经显示 `B-错误尾部`，完成时退出码为 7、`truncated=false`。D 输出约 110,000 个数字字符，完成时退出码为 9、`truncated=true`，stderr 尾部显示 `D-错误尾部`。
- 目标二通过。A/B 同批发起，两条详情同时显示运行 59 秒。仅点击 A 的“停止命令”后，A 显示已取消，B 仍在运行并以 7 退出。随后 C 在同一沙箱返回 `C-沙箱仍可用` 和退出码 0。D 在 53 秒时显示缺片提示，收起、重开后仍在运行，最终自然结束。
- 目标三未验证。D 重开后显示最近内容、“部分输出已被回收”和“部分输出片段已无法恢复”。按调度收尾指令结束本轮，真实 Remote 撤权和选择切换后旧调用的读写及 Stop 请求仍需验证。
- 目标四未验证。D 的前台结果和面板显示截断与回收。Agent 对长度的估计无法确定缓存上限。真实 SDK `_stdout`、`_stderr` 和插件缓存的峰值尚待测量，单个入站分片与进程 RSS 也缺少实测值。
- 结案为 `inconclusive`。A 已停止，B、C、D 均已结束，详情订阅已关闭，Harness 已退出。台账回读 `desktop_released=true`。测试沙箱采用默认十分钟到期销毁，面板显示到期时间 05:08:37 UTC，未另行查询销毁结果。[第二轮验收评论](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7880932553)
- 当前已暂停，任务码 `2ada14b1` 和分支由原执行会话负责。待调度协调名额后，最小补验范围为撤权、选择代际和真实 SDK 与插件缓存上限。
