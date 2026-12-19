# Issue #2 开发文档

- 任务码  `2ada14b1`
- 基线  `origin/main` `de2420c10a4af428c26e3912d75345841a59ca27`
- 分支  `codex/issue-2-2ada14b1`
- Worktree  `/Volumes/DATA/work-space2/com.waitylyou/e2b-issue-2-2ada14b1`
- 执行会话  `执行会话 #2 · 命令实时输出与停止 · 2ada14b1`
- 文档状态  设计完成

## 需求目标

在 DSH 会话面板显示当前 Agent 命令的实时 stdout/stderr，允许单独停止命令并在详情关闭、重开或连接中断后恢复查看最近输出。命令输出和控制均按 DSH Session、当前沙箱选择代际及命令 ID 授权。保留 `e2b_run_command` 的前台 JSON 结果 `{ exitCode, stdout, stderr, truncated }`。

基线来自最新 `origin/main`，HEAD 和调度派发 SHA 均为 `de2420c10a4af428c26e3912d75345841a59ca27`。已确认 Issue #2 当前没有其他执行会话评论，#15 中 #2 为待认领、main1/main2/main3 为空闲。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 分片 stdout/stderr、中文、未换行半行及结束前错误输出可见 | `e2b_run_command` → E2B 命令句柄回调 → Remote command stream → 会话面板详情 | 运行中首个分片可见；stdout/stderr 顺序、UTF-8 字符和半行保持；最终显示真实退出码、错误尾部及准确截断状态 | 只有工具结束后才显示，中文替换字符，丢失尾部错误、退出码或截断状态不准确 | Command stream、输出缓冲单测、Remote/UI 专项测试和 Box `npm test` | 未验证 |
| 2 | A/B 并行且单独停止 A，关闭详情仅取消订阅 | 两个独立 `e2b_run_command` 调用和各自的“停止命令”按钮 | 两个 SDK 句柄并行存活；停止 A 只 kill A，B 后续输出和沙箱仍正常；关闭详情保留命令运行 | A 的取消使 B 或沙箱失效；关闭详情 kill 命令 | 命令句柄并发/停止测试、面板关闭与重订阅 Remote 测试 | 未验证 |
| 3 | 重开恢复最近输出、指出缺片段、切换或撤权后阻止旧调用读写 | 命令详情展开/重连、session-scoped Remote、选择代际校验 | 重开取到有界保留窗口；序号间隙及保留窗口前的丢失范围可识别；撤权立即结束订阅且不再下发；过期选择的命令不能更新缓存、回传输出或通过 Stop 操作 | 重开空白或把缺片段误报完整；撤权后仍能看或停；切换选择后旧调用污染新选择状态 | 输出游标/缺口、session access revoke、selection generation 和 stale control 测试 | 未验证 |
| 4 | SDK 累积输出与插件缓存均有界 | SDK 2.51 `CommandHandle` 输出回调、插件输出保留窗口和前台结果聚合 | SDK 句柄内部 stdout/stderr 累积限制、插件每命令缓存限制和最终工具结果限制均有明确常量与专项高输出断言；高输出时仍能保留末尾错误 | 只限制 Remote 快照或工具返回，而 SDK 私有累积或插件历史缓存仍随输出增长 | 针对锁定 SDK 2.51 的缓冲边界测试、可计算保留字节/字符上限及 Box 构建/测试结果 | 未验证 |

## 当前实现审计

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

- 未在真实 Remote/Host 或 DSH Desktop 中验证用户可见的首段延迟、重连及授权撤销。按派单约束，本轮不启动本机 Desktop 验收。
- E2B SDK 的命令级 `CommandHandle.kill()` 可从打包代码确认，A/B 在目标云端点并行及停止的行为仍需 Box/服务端验证。
- 当前 worktree 未安装依赖，专项测试、typecheck、build 和 `dist/` 漂移尚未验证。

## 修改范围

### 纳入本任务

- `src/tools/commands.ts` 与 `src/tools/commands/*`：前台工具接入运行期间输出，保存其 JSON 结果契约和有界聚合。
- `src/runtime.ts` 及最小新增命令管理/缓冲模块：启动并发的 SDK 句柄、独立取消和 stop；以 Session、sandbox selectionId、callId 绑定命令，拒绝过期调用的输出读写。
- `src/panel-types.ts` 和新增命令 wire/Remote：会话授权的命令快照、序号、缺失范围、停止命令入口。
- `src/client/panel-source.ts` 及命令详情 UI：展开订阅、重开恢复、输出间隙/保留窗口提示、单命令停止和停止反馈。
- 相关 `test/*.test.ts` 专项覆盖。最终由 Box 更新 `dist/index.js`、`dist/client.js`、声明。

### 共享入口接线

- `src/index.ts::apply` 和 `src/runtime.ts::SandboxRuntime` 建立/释放命令管理资源并提供到 Remote controller。
- `src/tools.ts::registerTools` 对命令工具沿用现有 `trackTool`，不得让一次 panel watcher 取消传播到运行中命令。
- 复用 session `remoteAccess` 资源声明和每次帧发送前授权检查。Stop 操作同时验证当前 `selectionId`、sandbox ID 和命令归属。
- 每个输出分片写入 Host 缓存前检查当前选择代际和 session 活性。选择改变时使旧命令失效并拒绝继续输出到客户端。

### 明确排除

- 不新增后台任务列表/进程历史（#5）、PTY 输入（#6）、长任务调度、文件/日志导出或额外厂商环境矩阵。
- 不改变 E2B 工具外层 JSON 结果字段和既有权限边界，不改 sandbox 级 pause/destroy 语义。
- 本轮不做 Desktop 手工验收，不合并 PR，不在本机运行依赖安装、全量测试或构建。

## 模块和接口设计

- **命令执行**由 `src/tools/commands/*` 把 SDK 输出回调交给 Runtime command manager，并等待该命令句柄完成。stdout/stderr 使用独立 UTF-8 解码后的文本流，分片不要求行边界。命令 id 采用原有 DSH callId，工具最终仍返回相同字段。非零退出码走 SDK `CommandExitError`，最终错误对象保留真实 exitCode 和有界输出。
- **命令登记与输出缓存**按 `(sessionId, selectionId, callId)` 关联 SDK CommandHandle、AbortController、状态、每流计数器、最近分片环形缓存和工具结果聚合器。每命令控制 SDK 私有 stdout/stderr 累积、插件 watcher 缓存和最终响应上限。高输出到达时滚动淘汰旧分片并保留明确的最早/最新序号。错误尾部在固定预算内优先保留。
- **Stop 与生命周期**的 Remote stop 只调用目标 CommandHandle 的 `kill()`，通过目标 commandId 查到关联 sandbox handle，不调用 Sandbox.kill。Agent 原工具 signal 和用户 Stop 均只作用于该 commandId。详情取消订阅只关闭 watcher，不触发 AbortController、kill 或 SDK disconnect。命令自然结束、取消、选择失效和 Host dispose 会释放登记资源。
- **Wire/Remote**以 sessionId 为授权资源。Watch 返回命令详情快照与新的序号范围，后续快照带 stdout/stderr 分片或有界文本窗口。客户端按序号合并；跳号时记录缺口，快照 `firstSequence` 大于客户端下一个期望值时显示已淘汰片段。Host 每帧重验 session 授权，Stop 在调用前和等待期间校验授权与选择/命令绑定。
- **客户端订阅**按展开的命令 id 延迟启动，关闭详情只 abort 当前 Remote watcher。重新展开后读取 Host 最近保留窗口，按序号与已有数据合并并提示无法补回的片段。收到撤权后立即清空命令输出和活动订阅，不安排重试。
- **UI**沿用会话面板当前命令和短预览，在运行中的命令行提供“查看完整输出”和“停止命令”。详情明确显示运行/成功/非零失败/停止中/停止结果/连接中断，stdout 与 stderr 有流标签，显示退出码、截断或缺片段说明。停止按钮仅禁用目标命令。
- **有界内存**锁定 `e2b@2.51.0`。通过 `Commands.start` callback 的每次调用后将 SDK handle 私有 `_stdout` / `_stderr` 修剪至已知上限，避免 `CommandHandle` 自身持有完整历史；插件自己的结果聚合与重连环形缓存各自独立限制。该 SDK 内部字段依赖需由精确版本检查和专项测试保护，随 SDK 版本变化时测试须能提示失配。单个到达分片的临时峰值之外，常驻字符预算必须有确定上界。

## 保留行为

- `e2b_run_command` 入参、cwd 校验、工具名称、timeout 和成功/非零退出处理方式继续兼容现有调用方。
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
| 快速检查 | 命令回调、UTF-8、半行、stdout/stderr 顺序、退出码与截断聚合 | 新增命令输出单测，`npx vitest run test/commands-output.test.ts test/panel-commands.test.ts`（按最终文件调整） | 分片在完成前可观察，结果四字段与既有 schema 一致，超过上限有明确标记并保留错误尾部 | 本机 |
| 快速检查 | 两命令并行及单独 kill、详情关闭后继续输出、选择代际改变 | Runtime/Remote mock 测试 | stop A 不调用 B/Sandbox kill；过期代际无读写；重订阅快照的 gap 可判定 | 本机 |
| 快速检查 | SDK 与插件内存保留上限 | 针对固定 E2B 2.51 CommandHandle 的多批次输出测试 | SDK `_stdout/_stderr`、Host ring 和前台结果均不超过记录的常量，截断和尾部断言正确 | 本机 |
| 专项测试 | 真实 E2B 命令增量输出、退出和单独停止 | 对应 `npm test` 专项与 `test/aliyun-smoke.mjs` 可用服务路径 | 运行中首段可见，真实 exitCode 可靠，A/B stop 隔离 | Box/配置服务 |
| 全量验证 | `npm ci`、`npm test`、`npm run build`，检查生成的入口与声明 | 按精确 SHA 在已分配 Box 执行 | 全量通过，build 含 typecheck，取回 dist 后 diff 与源码、测试一致 | Box |
| Desktop 验收 | 真实 Agent 会话看首段、展开/关闭/重开、stop、重连和 UI 状态 | 由调度安排的唯一验收会话执行 | 按需求矩阵真实入口逐项给出通过证据 | 本机验收会话，当前明确不由本执行会话启动 |

## 云沙箱验证计划

- 推送源码/测试候选分支并回读分支 SHA 后，向调度申请 Box；需在实际运行重型命令前按 `#15` 台账分配并 `sandbox.py start/check` 回读。审计时 #15 显示 main1、main2、main3 空闲，尚未分配。
- 用途为安装冻结依赖、运行命令流/Remote 专项、`npm test`、`npm run build`（含 typecheck），预计约 10–15 分钟。先在 issue 评论给调度 Issue、任务码、会话标题、用途、时长、远端分支和完整候选 SHA。
- Box 从 GitHub fetch 分支并 checkout 指定 SHA，确认 HEAD 和 tree SHA 后执行 `npm ci`、`npm test`、`npm run build`，记录 SDK 2.51 缓冲上界专项结果。
- 若 build 改变受跟踪 `dist/`，取回生成产物，在本 worktree 与源码/测试同一提交推送；让 Box fetch 最终 SHA 重跑相关测试、全量 test 和 build，核对 dist 无漂移。
- 完成后停止进程，按技能释放 Box 并回读空闲。DeskTop 验收不属于本任务会话的权限。

## 风险和未验证项

- E2B SDK 2.51.0 在公开 CommandHandle API 下会累计 stdout/stderr。对私有 `_stdout` / `_stderr` 修剪依赖锁定 SDK 实现。测试应明确断言 SDK 版本和私有字段存在，升级或形态改变时让测试失败，避免静默丢失内存限制。
- SDK callback 在句柄内部先追加文本再调用插件，因此单个协议分片可能短暂超出缓存限额。常驻缓冲上界可量化为 SDK 修剪上限、插件聚合上限与 ring 上限之和，再加当前单分片解码值。
- 大输出工具最终结果仍需要返回有界字符串。固定输出预算需保留 stdout 可用头部与 stderr 末尾，并准确设置 `truncated`。此分配策略应由现有返回契约和错误诊断目标共同覆盖测试。
- 真实服务是否允许同一 Sandbox 多个命令句柄以及 kill 目标隔离需 Box 验证；本地 mock 只证明插件路由没有串扰。
- 真实 Remote 撤权与窗口重连、UI 接入未经真实 Host/DSH Desktop 验收。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理 | 核对 Issue #2/#1/#15、仓库规则、工作树和基线；完成源码、测试、dist 与 SDK 2.51 调用路径审计 | Issue #2 进度评论 `https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7871821626`；审计发现 `Commands.run → start → CommandHandle.wait` 与私有输出缓存 | 提交本开发文档并评论不可变 blob，再实现 |

## 交接结论

- 最终提交 SHA  `待填写`
- 远端分支  `codex/issue-2-2ada14b1`
- Draft PR  `待填写`
- Box 机器和验证 SHA  `待填写`
- 测试和构建结果  `待填写`
- 需求矩阵结论  `逐项填写通过 / 未通过 / 未验证`
- 未验证项和下一步  `待填写`
