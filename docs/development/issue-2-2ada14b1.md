# Issue #2 开发文档

- 任务码  `2ada14b1`
- 派发基线  `de2420c10a4af428c26e3912d75345841a59ca27`
- 当前同步主线  `origin/main` `e8778778026f90f10ec5cefbb2028f720ad9852a`，含 #5 后台任务和 #12 设置入口，已并入候选 `bd863da67d401cadd04a97b18b8564941c69d0da`
- 分支  `codex/issue-2-2ada14b1`
- Worktree  `e2b-issue-2-2ada14b1`
- 执行会话  `执行会话 #2 · 命令实时输出与停止 · 2ada14b1`
- 文档状态  主线同步后的 main2 自测已通过并释放 Box。Desktop r3 终态为 inconclusive 且已释放，r4 `v2ada14b1r4` 保留原 FIFO 排位并处于 queued，等待调度唤醒原线程做最小加载核对。

## 需求目标

在 DSH 会话面板显示当前 Agent 命令的实时 stdout/stderr，允许单独停止命令并在详情关闭、重开或连接中断后恢复查看最近输出。命令输出和控制均按 DSH Session、当前沙箱选择代际及命令 ID 授权。保留 `e2b_run_command` 的前台 JSON 结果 `{ exitCode, stdout, stderr, truncated }`。

派发后先后同步 `81b4d56` 和 `2e30be6`，对应首轮集成提交为 `a25974f`。返修时在 `c1388ef` 合入 `caa13f1`，并将命令输出与主线的生命周期管理接线合并。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 分片 stdout/stderr、中文、未换行半行及结束前错误输出可见 | e2b_run_command → E2B 命令句柄回调 → Remote command stream → 会话面板详情 | 运行中首个分片可见；stdout/stderr 顺序、UTF-8 字符和半行保持；最终显示真实退出码、错误尾部及准确截断状态 | 只有工具结束后才显示，中文替换字符，丢失尾部错误、退出码或截断状态不准确 | A/B 运行时面板可见中文半行、续行和双流输出。B 在退出前显示错误尾部，退出码 7，truncated=false。D 超限后退出码 9，truncated=true。Box 的真实 SDK 2.51 专项覆盖拆分 UTF-8 字节和 decoder flush | 通过。实际云端最大协议帧未测 |
| 2 | A/B 并行且单独停止 A，关闭详情仅取消订阅 | 两个独立 `e2b_run_command` 调用和各自的“停止命令”按钮 | 两个 SDK 句柄并行存活；停止 A 只 kill A，B 后续输出和沙箱仍正常；关闭详情保留命令运行；真实服务检查命令子进程 | A 的取消使 B、其子进程或沙箱失效；关闭详情 kill 命令 | A/B 同时运行 59 秒。单独停止 A 后 B 继续，C 在同一沙箱返回 0。关闭 D 的详情后 D 运行至自然结束 | 通过。未单独观测远端 shell 子进程 |
| 3 | 重开恢复最近输出、指出缺片段、切换或撤权后阻止旧调用读写 | 命令详情展开/重连、session-scoped Remote、选择代际校验 | 重开取到有界保留窗口；首尾回调序号可识别缺片；撤权后旧 Remote watch 结束，新读取与控制被拒；过期选择不能更新缓存、回传输出或通过 Stop | 撤权后旧 peer 仍读取/控制；切换选择后旧调用污染新选择状态 | 最新 main2 的 test/command-remote-access.test.ts 4/4 通过，真实 policy/Gateway/Client Remote/SandboxRuntime 覆盖撤权、Agent 与 Panel connect 两条选择路径。Desktop r3 重连同一沙箱后旧命令详情与 Stop 不再出现，新选择命令返回 0 | 通过。主线同步后的实际面板入口由 r4 最小核对 |
| 4 | SDK 累积输出与插件缓存均有界 | SDK 2.51 CommandHandle 输出回调、插件输出保留窗口和前台结果聚合 | 常驻 SDK/工具/面板/Remote watcher 缓冲有明确定量上限；stderr 尾部与截断准确；记录真实 SDK 单帧暂态和采样内存 | 完成后 SDK 私有缓冲、插件历史或订阅对象无上限 | test/commands-sdk.test.ts 真实 SDK 2.51 句柄/受控传输 3/3 通过。32 MiB 高输出、1 MiB 单帧、Host cache/watcher 限额、历史 GC 采样与本轮普通采样 heap/RSS 均已记录 | 通过受控 SDK/Host/插件路径。实际服务传输最大帧尺寸及真实 E2B 云进程内存未覆盖 |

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
- 新增输出缓冲、运行时并行/停止、准备与撤权竞争、Remote 授权和旧快照覆盖。`test/command-remote-access.test.ts` 以受控命令句柄验证真实 Gateway/policy/Runtime；`test/commands-sdk.test.ts` 通过真实 e2b 2.51.0 `Commands.start()` 实例化 `CommandHandle`，覆盖分字节 UTF-8、半行和 end decoder flush。
- 此前 main2 在 `c525c93da0c789e53f6f4864d8c8649edefb8419` 通过撤权专项 3/3、真实 SDK/高输出专项 3/3、完整测试 114/114、typecheck、build 和 dist 无漂移。最新主线同步后的验证另记于文末。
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
- **有界内存**锁定 `e2b@2.51.0`。SDK 私有 `_stdout`/`_stderr` 字符串合计最多 100,000 字符，工具结果聚合器另行最多 100,000 字符；这两层的每条命令总预算分别计算。单 stream 最多保留 100,000 字符，混合输出时给 stderr 尾部最多 25,000 字符并压缩 stdout 前缀。面板常驻缓存最多 3,072,000 字符（128 项 × 24,000）、32,768 个输出分片；最多 512 个命令订阅器，每个订阅最多持有一个 24,000 字符快照。CommandManager 最多持有 128 个活动句柄，单会话最多 16 个。按每项 SDK 缓冲 100,000、工具结果另 100,000、面板缓存 24,000 及每项最多 4 个订阅快照 96,000 字符计算，常驻字符串上界为 40,960,000 UTF-16 代码单元，约 78.1 MiB，另加分片对象。此逻辑缓存上界不代表进程 RSS 峰值，E2B 单个入站事件的最大尺寸与 JavaScript 拼接/序列化的瞬时副本没有锁定上限，受控输入、真实 SDK 路径和插件缓存峰值已实测，实际云端最大 frame、远端进程树和服务端 RSS 仍未覆盖。SDK 私有字段依赖由固定版本测试保护。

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
| 快速检查 | 两命令并行及单独 kill、准备/句柄就绪前停止、重复 Stop、授权撤销和选择代际改变 | `test/runtime-commands.test.ts`、`test/panel-remote.test.ts`、`test/command-remote-access.test.ts` | stop A 不调用 B/Sandbox kill；实际 policy 撤权后旧 Remote watch 结束、新读写拒绝；旧代际无缓存写入 | 本机或 Box |
| 快速检查 | 旧 Host 快照和撤权后的命令输出订阅 | `test/client-panel.test.ts`、`test/panel-remote.test.ts` | 缺少 `commands` 的旧快照安全补空；非法值拒绝；撤权后流结束且 UI 清除旧 frame | 本机或 Box |
| 快速检查 | SDK 与插件内存保留上限 | `test/commands-sdk.test.ts` 使用固定 e2b 2.51.0 `CommandHandle`、受控 Connect Transport 和高输出多批次采样 | SDK、SDK result、工具结果、Host 窗口及 watcher 均有计数上限；记录输入帧、截断、stderr 尾部及 heap/RSS 样本 | 本机或 Box |
| 专项测试 | 真实 E2B 命令增量输出、退出和单独停止 | 对应 `npm test` 专项与 `test/aliyun-smoke.mjs` 可用服务路径 | 运行中首段可见，真实 exitCode 可靠，A/B stop 隔离，检查 shell 子进程是否随目标 stop 退出 | Box/配置服务 |
| 全量验证 | `npm ci`、`npm test`、`npm run build`，检查生成的入口与声明 | 按精确 SHA 在已分配 Box 执行 | 全量通过，build 含 typecheck，取回 dist 后 diff 与源码、测试一致 | Box |
| Desktop 验收 | 真实 Agent 会话看首段、展开/关闭/重开、stop、重连和 UI 状态 | 原执行会话按 FIFO 取得 Desktop 唯一名额后执行，单轮 30 分钟 | 按需求矩阵真实入口逐项记录通过、未通过或未验证及证据 | 本机 DSH Desktop |

## 云沙箱验证计划

- 最终代码、测试和 dist 已在 `c525c93da0c789e53f6f4864d8c8649edefb8419` 通过 Box 全套复验。本轮实际服务云端 E2B 没有配置在 Box，SDK 2.51 对受控 Connect 协议传输执行真实解码与缓存路径。
- main2 已按分支最新头重新执行 `npm ci`、两项专项、`npm test`、`npm run typecheck`、`npm run build` 和 dist 无漂移核对。
- Box 从 GitHub fetch 专属分支最新远端头，回读 HEAD 和 tree SHA 后执行 `npm ci`、Issue #2 专项、`npm test`、`npm run typecheck`、`npm run build` 并检查 dist。
- 若 build 改变受跟踪 `dist/`，取回生成产物，在本 worktree 与源码/测试同一提交推送；之后由 Box fetch 分支最新远端头并复验。只修改开发文档或进度说明时不另行登记或启动 Box。
- 所有 Box 进程已结束，main2 已按技能 release，`sandbox.py status` 和 #15 均回读空闲。下一步由调度登记 Desktop FIFO。

## 风险和未验证项

- E2B SDK 2.51.0 在公开 CommandHandle API 下会累计 stdout/stderr。代码使用锁定版本的真实字段裁剪，`test/commands-sdk.test.ts` 验证字段和结果副本。方法依赖 SDK 2.51.0 私有 `Commands.start()` 与 `_stdout/_stderr` 实现。
- 真实 SDK 对受控 byte protocol 的 UTF-8 拆帧、半行和 decoder flush 已通过。DSH Desktop 的 selection 切换、旧详情关闭与旧 Stop 仍待 FIFO 补验。
- SDK 在调用 callback 前追加输入帧。32 MiB 测试最大帧为 16,384 bytes，回调前最多 105,468 个 SDK 字符，回调后及 SDK `result` 上限均为 100,000。单独 1 MiB 帧测得回调前 349,532 个字符，之后降至 100,000。服务实际最大协议帧没有锁定，因此该入站单帧暂态随帧尺寸变化。RSS 和 heap 仅为本机 Linux Node 运行时的采样，不代表真实 E2B 云进程。
- 大输出工具最终结果仍需要返回有界字符串。stderr 出现后会按 stderr 尾部长度缩减 stdout 前缀预算，并准确设置 `truncated`。
- `CommandHandle.kill()` 针对命令 PID。上游报告 shell 子进程可能在 kill 成功后存活，Box 能使用真实配置时需核验进程树，否则该项保持未验证。https://github.com/e2b-dev/E2B/issues/1034
- 第二轮已观察到同一沙箱中两个命令并行，停止 A 后 B 继续，并可执行 C。远端子进程缺少独立观测。
- Remote policy 撤权、旧 watcher、stop/manage 和真实 SandboxRuntime selectionId 代际已在 Gateway/Client Remote 自动化通过。该测试使用内存 RPC bridge、受控 E2B metadata HTTP 与模拟命令句柄。实际 Desktop 的选择切换 UI、真实 E2B 服务端行为和真实服务进程 RSS 未验证。

## 开发记录

### 本轮目标三、四补证计划

本轮保留原任务码、分支、worktree 和 draft PR #26。已同步最新主线 `23dd80d`。第二轮真实会话目标一、二的结论继续沿用，目标三 Host/Remote 测试和目标四真实 SDK、缓存与内存 Box 测量已完成。

| 目标 | 入口与方法 | 本轮通过条件 | 当前状态 |
| --- | --- | --- | --- |
| 3 · 撤权 | 真实 DSH 0.3.0-rc.4 Client Remote → Host Gateway → PanelController → SandboxRuntime，guest session policy revoke + invalidate | 已打开命令流空闲撤权后结束；新 watch、Stop、manage 拒绝；句柄未就绪时在途 Stop 撤权不 kill | 自动化通过，Desktop UI 待验 |
| 3 · 选择代际 | 真实 SandboxRuntime 重连同一 sandbox ID 生成新 selectionId，经 Remote 访问旧 target | 旧 watcher 结束，旧 target 的读取、Stop 和 manage 失效，旧 callback 不写缓存或前台结果，新命令可读可停 | 自动化通过，Desktop UI 待验 |
| 4 · SDK 与缓存 | 使用锁定 e2b 2.51.0 的真实 Commands.start 与 CommandHandle，以受控 Connect Transport 逐片输入字节并经 CommandManager 回调 | SDK 字段与结果、工具结果、Host 保留窗口及慢订阅快照均在限额内；stderr 尾部、UTF-8 和截断正确 | Box 通过，限额实测 |
| 4 · 内存观测 | 输入 32 MiB 分阶段流，记录实际保留字符、分片、heapUsed/RSS、GC 阶段值和最大入站片段 | 区分逻辑缓存限额、GC 后阶段采样、进程采样峰值和单帧暂态 | Box 通过，受控 transport 测量 |

生产模块沿用现有 `src/runtime/commands.ts`、`src/commands/*` 和 `src/panel-remote.ts`。两项专项各自放在独立测试文件。真实 SDK 测量发现结束解码 callback 对应的 `handle.result` 副本保留两个 replacement char 超出 100,000 字符上限，已在 `src/commands/result-buffer.ts::truncateSdkOutput` 最小修复，并更新 `dist/index.js`。

撤销某个 Remote peer 的授权后，该 peer 的输出读取和控制按当前策略拒绝。Agent 前台命令由原工具调用持有，继续通过有界缓存完成既有结果契约。切换选择通过 selectionId 同时拒绝旧调用读写，并清理旧输出。测试将分别观察这两个边界。

受控 Transport 提供 SDK 协议字节事件，实际 SDK 处理解码、累积、回调和 wait。测量对象为真实 SDK 与插件实例。云后端传输层的最大分片、真实服务进程树及服务端内存仍未观测。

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

目标三、四补证已写入本文和 Issue #2。下一步向调度提交 Desktop FIFO 请求，待明确唤醒后按图执行当前选择重连、详情恢复和旧 Stop/UI 检查。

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
| 2026-12-20 | 目标三、四补证与最终 Box 复验 | main2 从 GitHub fetch 最终 SHA `c525c93da0c789e53f6f4864d8c8649edefb8419`；真实 policy/Gateway/Client Remote 测试 3/3，真实 E2B 2.51 UTF-8 测试 1/1，32 MiB 高输出与 1 MiB 帧测量均通过；完整 `npm test` 13 文件 114/114、typecheck、build 均通过 | SDK 结果对象尾部超限 2 字符被实测发现并在 73c/c525 修复；32 MiB 的前后回调字符、Host 缓存和 heap/RSS 数据见末尾补证记录。`git diff --exit-code HEAD -- dist` 通过，四个 SHA 与本地一致。main2 release 后 #15 回读空闲 | 提交 Desktop FIFO 补验请求，按 UI 图检查新旧 selection、详情重开与旧 Stop |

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

## Box 目标三、四补证（2026-12-20）

最终候选 `c525c93da0c789e53f6f4864d8c8649edefb8419` 在 main2 (`apple`) 从分支最新远端头检出。`npm ci` 成功。`test/command-remote-access.test.ts` 3/3、`test/commands-sdk.test.ts` UTF-8 专项 1/1、高输出专项 1/1、1 MiB 单帧专项 1/1 通过。完整 `npm test` 13 个文件 114/114、`npm run typecheck`、`npm run build` 均通过。最终 `git diff --exit-code HEAD -- dist` 为空，main2 工作树 clean。主机 #15 已 release 并回读空闲。

`test/command-remote-access.test.ts` 经过真实 DSH 0.3.0-rc.4 Client Remote descriptor、Host Gateway、RemoteAccessService policy、PanelController 和 SandboxRuntime。非 owner guest 的命令 watch 在空闲撤权后结束；新 watch、Stop、manage 被 Gateway 拒绝；待 CommandHandle 就绪的 Stop 在撤权后返回 `stale` 且不 kill。重连同一 sandbox 后 selectionId 更新，旧 watcher 结束、旧 target 的 Stop/manage stale，旧 callback 不写回收缓存，新命令仍可读取和停止。该测试使用内存 RPC bridge、本地 synthetic Sandbox metadata HTTP 和受控 CommandHandle。

`test/commands-sdk.test.ts` 对锁定 `e2b@2.51.0` 的真实 `Commands.start()` 和 `CommandHandle` 使用受控 Connect protocol transport。SDK 自己执行字节解码、stdout/stderr 累积、回调和 wait。它验证拆分中文字节、运行中半行、结束 decoder flush、退出码、错误尾部和真实 SDK/private plugin 缓冲。SDK 结果字段在 end event 先复制后 flush。两个 UTF-8 replacement char 因而短暂保留超过 100,000 字符，上限修复在 `src/commands/result-buffer.ts` 与已跟踪构建产物 `dist/index.js`。前台 JSON 仍返回原有四字段。

32 MiB bulk payload 之后另附一条 stderr 错误尾部，共 2,049 个输出 callback，最大输入帧 16,384 bytes，最大回调 5,468 字符。SDK 的 callback 前峰值为 105,468 字符，callback 后 `_stdout`/`_stderr`、真实 SDK `result` 与前台 result 均不超过 100,000，stderr 错误尾部正确。Host 每项不超过 24,000 字符，最多 6 个 chunks；四个延迟 watcher 各持一个快照，共 96,000 字符，第五个 watcher 被拒绝。128 项缓存饱和时总计 3,072,000 字符，每项 24,000 字符及 2 个流 chunk。

文档中的逻辑文本窗口按每项 SDK 100,000 + 工具结果 100,000 + Host 24,000 + 四个 watcher 快照 96,000 计算，每项 320,000 UTF-16 单元；128 项上界为 40,960,000 UTF-16 单元，约 78.1 MiB。这一逻辑值说明已计数的常驻文本窗口，不等于 V8 字符串物理容量或 RSS 上限。

32 MiB 测量使用 Node `--expose-gc`，每阶段触发 `global.gc()` 后采样。baseline heapUsed/RSS 为 18,297,536 / 98,996,224 bytes。累计 8、16、24、32 MiB 时 GC 后 heapUsed 为 18,965,776、19,123,056、19,134,760、19,151,176 bytes，对应 RSS 123,469,824、123,854,848、124,006,400、124,461,056 bytes。128 项缓存饱和后 heapUsed 为 25,325,496 bytes，RSS 为 136,519,680 bytes。全程 sample 峰值 heapUsed/RSS 为 49,764,576 / 138,424,320 bytes，`process.resourceUsage().maxRSS` 为 135,180 KiB。峰值样本包含 callback 前临时分配，GC 后阶段值与瞬时峰值分别记录。

单独的 1 MiB event 测试输入 1,048,576 bytes，SDK callback 前实际达到 349,532 UTF-16 单元，callback 后 `_stdout/_stderr` 和 SDK `result` 回到 100,000 字符。该独立进程的 sampled peak heapUsed/RSS 为 20,988,736 / 100,237,312 bytes，`maxRSS` 为 98,428 KiB。SDK 先追加当前 protocol frame 再调用回调，因而单帧暂态随 frame 尺寸增长。当前测试量化 1 MiB 输入，本轮未测真实云服务最大 frame。

最终四个 `dist` SHA-256 为 `dist/index.js` `6034635df9ff2ddd37bd52069faabdbd5000e820c5013d740f94b17d4bc9d302`、`dist/client.js` `dd5fc776f572b2bce05705bc8a086ba38cfe58f49264cd7b519ba2a9e8feeb1a`、`dist/index.d.ts` `b0e1465de8f4852c859934e5818baf12b2e1ed50d497519edbaa937a2765b0ef`、`dist/client.d.ts` `cd4d5a47d2e2f80adfb3a5a88d1e976482b061569ae4f1f8e2687cbd6f51be87`。

## Desktop 补验历史

第二轮已通过的目标一、二继续沿用，[Desktop 第二轮报告](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7880932553)。目标三、四的 Host/Remote 自动化和 Box 数据已补齐。本节后的 Desktop 第三轮记录补充了同一 sandbox 重连、selectionId 切换、旧详情清除、旧 Stop 控件消失和新选择输出可用的现场结果，撤权由真实 Gateway policy 测试覆盖。

## Desktop 第三轮补验（2026-12-20）

验收码 v2ada14b1r3，分支头 1b68b2406aa8852224a74baa8e2d3e8fa307f1c1，插件包来源 /tmp/dsh-issue-2-r3/dsh-e2b-sandbox-0.2.0.tgz，包 SHA-256 为 e89702a78174f407726b8112f91a52896d6da48c72368037d9862b4be516f05a。Desktop 重启后显示 dsh-e2b-sandbox 0.2.0 运行中，代码来源为本轮包。

- 目标一沿用第二轮真实 Desktop 通过证据。r3 在新沙箱 sbx-0966c54e-8641-495d-8ff2-5021ccb8867b 复核了命令完成结果 exit_code: 7、truncated: true，并在持续命令详情中看到分次 [stdout] R3-持续-0 到 R3-持续-28。
- 目标二沿用第二轮真实 Desktop 通过证据。r3 的持续命令在面板点击“停止命令”后显示“已取消”，前台结果为超时 exit_code=-1、truncated=false，因此该次不能作为 E2B shell 独立 Stop 通过证据。
- 目标三通过组合证据。r3 先连接同一运行中的沙箱，再调用 e2b_connect_sandbox 重连。重连成功后面板只显示沙箱状态，旧命令详情和旧 Stop 控件不再出现。新选择随后运行命令并返回 exit_code: 0、truncated: false。Box 的 command-remote-access.test.ts 3/3 进一步证明撤权和 selectionId 切换后旧 watcher、读取、写入、Stop/manage 返回拒绝或 stale，旧 callback 不写新缓存。
- 目标四通过受控 SDK/Host/插件路径。Box 已记录真实 e2b@2.51.0 CommandHandle、32 MiB 与 1 MiB 输入、Host cache/watcher 窗口、heapUsed 与 RSS。实际云服务最大协议帧、云端远端进程树和服务端 RSS 未验证。

本轮没有修改生产源码或测试。清理时持续命令已停止，测试沙箱随后自然到期并从面板消失，Harness 已退出。r3 Stop 前台超时结果不作为新的 E2B shell 独立停止证据，目标二沿用第二轮独立停止证据。目标四按原 Issue 范围的真实 SDK、Host/cache/watcher 和 heap/RSS 证据通过，实际云服务最大协议帧、云端远端进程树和服务端 RSS 作为额外未测量边界记录。verification.py r3 终态为 inconclusive，Desktop 已释放。调度已把原 Issue 四项目标排入后续 r4，本工作树等待调度唤醒。

## 最新主线同步与复验准备（2026-12-20）

主线 `e8778778026f90f10ec5cefbb2028f720ad9852a` 合入 #5 后台任务和 #12 沙箱选择设置。原分支在合并接线中同时保留前台命令 Remote 与 #12 的 list/connect/create。后台 TaskController 与前台命令使用独立 manager、输出 store 和任务标识。选择替换、撤权导致 forget、过期和 session dispose 均清理前台命令输出并使旧选择失效。后台 `releaseSession` 只结束当前 Host 订阅并清理输出缓存，runner 进程生命周期仍归任务 manager 管理。

前台和后台启动都会通过 `e2b_run_command`，但只有匹配 `PanelSnapshot.commands` 中 `commandId` 的前台命令显示输出详情和 Stop。后台启动活动不查询前台命令缓存，TaskMenu 仍从 #5 Remote 访问已登记任务。前台工具仍用原四字段 JSON，结果由 `CommandResultBuffer` 截断并保留 stderr 尾部，工具层不再二次裁剪。

界面共存示意

```text
E2B 沙箱  [当前选择 sbx-a ▼]
  当前命令
    $ npm run build  [查看完整输出] [停止命令]
    后台任务启动
  [更多 ⋯] → [后台任务]

切换到 sbx-b 后，sbx-a 的输出详情与 Stop 消失；后台进程由任务记录和任务入口管理。
```

沿用第二轮真实 DSH 的目标一、二证据、r3 的重连与新选择现场证据，以及 Box 上真实 Remote policy/Gateway 和 E2B 2.51 CommandHandle 的授权、缓存和内存证据。本次补充 #12 Panel Remote connect 的授权拒绝与重连后旧命令失效回归，以及详情在命令结束、收起和重新展开时的输出与退出码检查。候选 merge commit 为 `bd863da67d401cadd04a97b18b8564941c69d0da`。本机相关专项 10 个文件 98/98 通过，真实 SDK 分片 UTF-8 专项 1/1 通过，`git diff --check` 通过。Box 需从 GitHub 拉取原分支最新头，执行 `npm ci`、Issue #2 专项、全量测试、typecheck、build 和 dist 无漂移核对。若构建改动 dist，由 Box 生成并取回，之后再对分支最新头复验。r3 inconclusive 历史与 r4 `v2ada14b1r4` FIFO 排位保持不变，本轮未启动 Desktop。

## main2 主线同步候选自测与产物取回（2026-12-20）

main2 从 GitHub 检出 `809f2d87dc92385c300684d9d7dddfcceee718cc`，tree 为 `e61a033b63b30f9d82fb55c7c4fcc885e6bf2015`。锁文件依赖安装 `npm ci` 成功。Issue #2 相关专项 11 个文件 103/103 通过，完整 `npm test` 23 个文件 202/202 通过，`npm run typecheck`、`npm run build` 和 `git diff --check` 通过。此次构建更新四个受跟踪产物，初次 dist 无漂移门槛尚未达到。

四个生成文件经 main2 工具连接取回原任务 worktree。压缩产物补丁两端 SHA-256 同为 `f1f591788a181b267dff1fbce09ef227f83fac982af73472abc508b45e7f0b8e`，应用前 `git apply --check` 通过，应用后各文件摘要与 main2 一致。静态复核确认产物同时保留前台输出/Stop、后台 task Remote 和 #12 selection 接口。

| 跟踪产物 | SHA-256 |
| --- | --- |
| `dist/index.js` | `0a1db0cd7683bb7e48527ea61afd1034353cfd47f6e0634a76c91e35a520f8f6` |
| `dist/client.js` | `981c30ff1fb3ee062cf6a8c4e04381f4caaf3f2ff746e79e9dd54e6d8972accb` |
| `dist/index.d.ts` | `7997c78e661510735f65c4e85045cf30a39b30fceef141180df68184517acc5e` |
| `dist/client.d.ts` | `4c5fef52f0a9aa478321b0f1c0ef1d54ee2595b11fc9d43134b17c44a2165862` |

提交并推送取回的产物后，main2 将重新 fetch 原分支最新远端头，复跑精确专项、全量测试、typecheck、build 和 dist 无漂移核对。最终结果在下一节记录。

## main2 最终复验与本轮交接（2026-12-20）

main2 再次从 GitHub fetch `codex/issue-2-2ada14b1` 并检出 `ce3b99e00bea0d13dc61b7f0188db7950ea6c0b2`，tree 为 `a72fb81e4b8f153bc75a476c9b01ad2b5a66d8b8`，远端分支头与检出版本一致。最终复验在 Box 日志 15:15 完成，工作树 clean，四个受跟踪产物的 SHA-256 与上表一致。后续开发文档更新沿用这一源码、测试和 dist 证据。

```sh
npm ci
npx vitest run test/background-tools.test.ts test/background-output.test.ts test/client-panel.test.ts test/command-panel.test.ts test/command-remote-access.test.ts test/commands-output.test.ts test/commands-sdk.test.ts test/panel-lifecycle.test.ts test/panel-remote.test.ts test/runtime-commands.test.ts test/runtime.test.ts
npm test
npm run typecheck
npm run build
git diff --check
git diff --exit-code HEAD -- dist/
```

- 依赖安装成功。锁定 SDK 为 `e2b@2.51.0`，npm 审计报告 5 项依赖漏洞，其中 2 项 moderate、3 项 high。
- 专项 11 个文件 103/103 通过，包含 Remote 撤权与 Agent/Panel 选择路径 4/4、真实 SDK 分片与输出测量 3/3、前后台工具边界及面板 20/20。
- 完整测试 23 个文件 202/202 通过，typecheck、build、diff 检查和 dist 无漂移均通过。
- 本机额外执行两个生成 JS 入口的 `node --check`，结果通过。相对 main 改动的生产源码均在 400 行内，测试均在 600 行内。
- 测试进程核查为空。main2 已执行 release，随后 `sandbox.py status` 回读 main2 空闲。

### 最终候选的真实 SDK 测量

以下数据来自最终专项命令中执行真实 SDK `Commands.start()` / `CommandHandle` 的 Node worker。Connect transport 输入受控，`gcAvailable=false`。32 MiB bulk payload 加 22 bytes stderr 尾部，总输入为 33,554,454 bytes、2,049 callbacks。32 MiB 和后续 1 MiB 事件测试按顺序运行，`maxRSS` 记录该 worker 的累计高水位。

| 观察项 | 最终专项实测 |
| --- | --- |
| 最大常规输入帧 | 16,384 bytes |
| 32 MiB 路径 SDK callback 前峰值 | 105,468 UTF-16 单元 |
| callback 后 SDK 私有缓冲、SDK result、前台结果各自上限 | 100,000 UTF-16 单元 |
| 单命令 Host 缓存峰值 | 24,000 UTF-16 单元、6 chunks |
| Host 缓存饱和 | 128 项、3,072,000 UTF-16 单元 |
| 四个慢 watcher 持有的快照 | 合计 96,000 UTF-16 单元，第五个订阅被拒 |
| 32 MiB 路径采样峰值 heapUsed / RSS | 51,634,992 / 138,428,416 bytes |
| 后续 1 MiB 单帧 SDK callback 前峰值 | 349,532 UTF-16 单元，callback 后回到 100,000 |
| 后续 1 MiB 路径采样峰值 heapUsed / RSS | 35,743,216 / 130,654,208 bytes |
| 此 worker 累计 maxRSS | 135,184 KiB |

已计数前台文本窗口的逻辑上界仍为 40,960,000 UTF-16 单元。前台 SDK、Host 缓存及 watcher 的测量与后台 TaskOutput 上限回归分别执行。上述采样值描述本轮前台测量 worker，前后台缓存同时饱和时的联合 RSS 尚无实测值。真实服务最大协议帧、远端进程树与服务端 RSS 继续作为额外未测量边界记录，Issue 原四目标的判定沿用范围更正评论 #7885177188。

### 四项目标交接

1. 通过。保留第二轮真实 DSH 中英文分片、半行、stderr 结束前可见及退出码/截断证据，本轮 SDK 分字节 UTF-8、decoder flush 和前台四字段契约专项再次通过。
2. 通过。保留第二轮真实 A/B 并行、独立停止 A、B 与沙箱继续可用、收起详情后命令自然完成的证据。本轮自动化确认前台调用与后台启动活动分别接入对应生命周期和 UI，命令级停止仍按 commandId 路由。
3. 通过现有组合证据。r3 保留同沙箱重连后旧详情/Stop 消失及新选择命令成功的现场结果。本轮 Remote 专项覆盖非 owner 撤权、新旧读取与控制拒绝、句柄延迟就绪的 Stop 复核，以及 Agent/Panel 两个 connect 入口使旧 callback 与选择失效。
4. 通过。真实 E2B 2.51 SDK/受控 transport 和插件 store 在最终分支版本再次满足保留量、订阅数、stderr 尾部、截断和输出结果上限，并记录本轮 heap/RSS。

### r4 最小短消息与面板计划

r3 的 `inconclusive` 历史及 Desktop 已释放记录保留。`v2ada14b1r4` 仍使用原四项目标和 30 分钟预算，原 FIFO 排位由调度维护。本轮交接后等待明确唤醒，届时使用最终已验证分支产物。

| 原目标 | 沿用证据与短消息 | 本次主线同步后实际面板核对 |
| --- | --- | --- |
| 1 | 沿用第二轮真实输出与本轮 SDK 证据。短消息“运行一个短命令，分次输出中文半行、续行与 stderr 尾部，然后以 7 退出。” | 在结束前展开详情，确认流标签和半行，完成后看到退出码 7。 |
| 2 | 沿用第二轮真实 A/B 独立停止及关闭详情证据。 | 核对前台活动只关联同 commandId 的详情/Stop，后台任务入口与沙箱选择控件共存，收起再展开详情可正常订阅。 |
| 3 | 短消息“重新连接当前同一沙箱，再执行一个输出新选择标记的短命令。”撤权继续引用本轮真实 Host/Remote policy 测试。 | 通过 #12 选择入口复核 selection 更新，旧详情与 Stop 消失，新选择输出可见。 |
| 4 | 沿用本节真实 SDK 2.51、32 MiB 与 1 MiB 实测数据以及 Host/cache/watcher 上限。 | 核对详情保留截断与缺片提示的呈现，逐目标引用既有定量证据。 |

Draft PR 为 #26。等待项是主线同步后最小实际面板核对及 r4 正式结案，当前执行责任仍由原任务 `2ada14b1` 持有。

## Desktop r4 结案（2026-12-22）

验收码为 v2ada14b1r4。本轮通过 verification.py 取得队首独占，正确登记四条原 Issue 目标，准备了持久验收目录 /Volumes/DATA/work-space2/com.waitylyou/e2b-acceptance-issue-2-2ada14b1-r4 和分支包 dsh-e2b-sandbox-0.2.0.tgz。分支仍为 codex/issue-2-2ada14b1，Box 通过代码 SHA 为 ce3b99e00bea0d13dc61b7f0188db7950ea6c0b2，包 SHA-256 为 97f81e811c07e4ff7c5b255334328b8d0cc7967204ac5bf872f58e73367e1bb7。

本机 Desktop 工具在首次和重置后的第二次 cua.getState() 均返回 failed to start helper: No such file or directory。因此本轮没有安装、启用或切换插件，没有登记 loaded，没有发送 Agent 消息，没有创建测试沙箱，也没有启动 Harness。进程检查没有发现本任务的 DSH/Harness/验收进程，台账以 desktop_released=true 安全结案。verification.py 终态为 inconclusive，报告评论为 [Issue #2 r4 验收评论](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7936140102)。

| 原目标 | r4 结论 | 证据范围 |
| --- | --- | --- |
| 1 | 未验证 | 本轮没有实机观察分次中文、半行、stderr 尾部、退出码 7 和截断标识。第二轮真实 DSH 证据保留在 [issuecomment-7880932553](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7880932553)。 |
| 2 | 未验证 | 本轮没有重新发送 A/B 或检查当前 commandId Stop、后台任务和选择控件共存。第二轮真实 A/B 独立停止证据保留在 [issuecomment-7880932553](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7880932553)。 |
| 3 | 未验证 | 本轮没有观察详情重开、缺片提示和选择切换 UI。r3 现场与本分支 Box Remote policy/Agent/Panel selection 4/4 自动化证据保留在 [issuecomment-7885177188](https://github.com/admintertar/dsh-e2b-sandbox/issues/2#issuecomment-7885177188) 和本文前述 Box 记录。 |
| 4 | 通过 | 沿用 Box ce3b99e 对真实 E2B SDK 2.51 CommandHandle、32 MiB bulk output、1 MiB frame、SDK/Host/watcher/cache 上限、heap/RSS 和 dist 无漂移的最终复验。 |

r4 没有修改生产源码或测试。由于 Desktop helper 在插件加载前不可用，后续补验条件是恢复本机 Desktop helper 后沿用同一任务码、分支、持久目录和四条原目标重新排队。
