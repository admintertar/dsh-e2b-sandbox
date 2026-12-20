# Issue #5 开发文档

- 任务码  `565f7b8d`
- 基线  `origin/main` `caa13f180b611edabe942f82ad5ccf3a069a018b`
- 分支  `codex/issue-5-565f7b8d`
- Worktree  `e2b-issue-5-565f7b8d`
- 执行会话  执行会话 #5 · 后台任务与进程管理 · 565f7b8d
- 文档状态  Box 对同步 main 后代码头完成专项 69/69、全量 166/166、typecheck/build 和 dist 无漂移复验；Desktop FIFO cycle 3 四项目标通过，draft PR #33 已创建，等待独立合并会话

## 需求目标与授权

[Issue #5](https://github.com/admintertar/dsh-e2b-sandbox/issues/5) 为当前会话选中的沙箱提供受控后台命令及任务列表、连接、等待、输入和停止。长任务通过显式 `background=true` 立即返回引用，保持原前台命令的退出码和 stdout/stderr 结果。入口沿用 [总览 #1](https://github.com/admintertar/dsh-e2b-sandbox/issues/1) 的更多菜单。资源和状态通过 [看板 #15](https://github.com/admintertar/dsh-e2b-sandbox/issues/15) 登记。

调度已更正旧派单中的 Desktop 文字。本执行会话负责实现、Box 自测和本机分支 FIFO Desktop 验收，取得 FIFO 名额后安装并启动。分支验收通过后创建或更新面向 main 的 draft PR，合并及 main 完整检查交由合并会话。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | 超过 120 秒的后台命令 | e2b_run_command background=true | 启动后返回会话任务引用，Agent 可继续工作 | 等待命令完成或受前台 115 秒期限限制 | 工具/manager 专项，Box 与真实长命令 | 通过。cycle 2 真实 Agent 的 125 秒任务立即返回 taskRef，Box 启动握手专项通过。见 [cycle 2](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340) 和 [Box 结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886541940) |
| B2 | 三种超时 | start、wait、任务详情 | 任务 deadline、单次订阅 wait deadline、sandbox endAt 独立展示和执行 | 订阅超时误杀进程或暗改沙箱寿命 | manager、UI 和真实会话 | 通过。cycle 2 观察 wait timeout 时任务继续运行、任务 timeout 终态和沙箱 endAt。见 [验收结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340) |
| B3 | list/connect/wait 和退出结果 | Agent 任务工具、后台任务列表 | 仅列本会话受管普通进程，显示耗时、状态、退出码，支持断连再连 | 暴露其他会话、普通 PID 即获得控制 | manager、registry、Remote 专项 | 通过。cycle 2 真实 Agent 以同一引用完成 list/connect/wait 并观察退出结果和重连。见 [验收结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340) |
| B4 | sendStdin | 任务工具、详情输入框 | 仅显式 stdin=true 的受管运行任务接受限长输入 | 向未开启 stdin 或 PTY 写入 | manager、工具和 UI 专项 | 通过。cycle 2 实测 stdin=true 中文输入并展示 stdin=false 状态。见 [验收结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340) |
| B5 | Host 重启与身份核验 | 持久清单、连接和每次控制 | 对照 Host 清单核实 owner、nonce、UUID、connection、sandbox、cwd、摘要和 Linux 进程身份 | 仅凭 PID 或沙箱返回自述即可控制 | process、registry、manager 专项，真实恢复 | 通过。Box 专项覆盖 Host 恢复、PID startTicks 不同 fail-closed 和共享 session/旧 connection 拒绝控制，cycle 2 真实 reconnect 显示 historyGap。见 [Box 结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886541940) 和 [cycle 2](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340) |
| B6 | 日志有界与历史缺口 | 远端日志、Host 输出缓存、详情 | 持续写入有上限，重连或回收后显示缺口 | SDK 或远端文件持续无界增长 | process、output 和 UI 专项 | 通过。最终 Box 专项验证有界日志，cycle 2 真实 reconnect 和 cycle 3 详情显示历史缺口。见 [Box 结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886541940) 和 [cycle 3](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886666690) |
| B7 | 精确停止与资源清理 | kill、停止按钮、Host/session dispose | 停止目标后回读端口和其他任务，释放订阅及授权资源 | 停错进程、隐藏未确认端口、遗留订阅 | manager、runner、Remote 专项，Desktop | 通过。cycle 3 单独停止 HTTP server 后确认端口关闭、sleep 继续并完成，Box 专项覆盖订阅和权限清理。见 [cycle 3](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886666690) |
| B8 | UI | 更多 → 后台任务 | 列表、输出、受控输入、重连、停止和失效提示均可达 | 缺少入口或状态误导 | 组件/Remote 专项及 FIFO Desktop | 通过。真实 Desktop 查看任务列表、普通进程详情、输出、停止结果、disabled stdin 与 historyGap；Box 面板专项通过。见 [cycle 2](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340) 和 [cycle 3](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886666690) |
| B9 | 契约和模块边界 | 原前台工具与 #2 输出模块 | 前台结果保留，生产文件 ≤400 行，测试文件 ≤600 行 | 改变默认前台行为或越过 #2 责任边界 | 既有回归、行数检查、接口审查 | 通过。前台真实调用成功，Box 全量测试、typecheck/build 和 dist 无漂移通过，#2 输出边界未变更。见 [Box 与加载产物记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886541940) |

## 开发期现状审计快照（历史记录）

本节保留开发和首轮验收阶段的审计记录。“部分实现”“缺失”和“未验证”表示对应历史时点，不能代表当前交付状态。当前结论以末尾“当前目标状态”和 cycle 3 验收记录为准。

### 已实现

- `src/tools/commands.ts` 注册前台 `e2b_run_command`，执行超时 120 秒，结果包含 exitCode、stdout、stderr、truncated，总输出上限 100000 字符。
- `src/runtime.ts` 的 run 使用 SDK 115000 毫秒 deadline，保留 CommandExitError 的退出码和双流。连接签名包含 API endpoint、domain、credential ref 和实际凭据摘要，每次 resolveSelection 重新核对。
- `src/runtime/selection-store.ts` 按 DSH session 保存选中沙箱和 selectionId，凭据变化、失效、销毁和 session disposal 会清理选择。
- `src/panel-remote.ts` 与 `src/panel-wire.ts` 已有 session 资源授权、取消和显式 wire descriptor。`test/panel-remote.test.ts` 覆盖 Gateway 拒绝和断流。
- `src/tasks/` 现在提供私有 registry、identity、runner/probe、普通进程 adapter、manager、输出适配和 Remote wire。`e2b_run_command` 的 background 分支只返回公共任务快照，`e2b_background_task` 提供 list/connect/wait/sendStdin/kill。
- 选中沙箱、凭据或设置变化会递增任务授权 epoch 并取消订阅。旧 connection 记录在列表中以历史缺口和待核实状态呈现，控制路径拒绝越权。
- `src/client/background-tasks.tsx` 和 `src/client/task-menu.tsx` 已接入会话面板，显示任务/订阅/沙箱期限、输出、输入、停止后的端口及其它任务状态。

### 开发期间的中间状态记录（已完成）

- 中间版本曾由 main3 Box 构建并取回 dist。最终同步 main 后代码头 601e6cd 由 main1 复验，Issue #5 专项 69/69、全量 166/166、typecheck/build 和 dist 无漂移均通过。
- Desktop 第 1 轮曾复现长命令启动身份失效，属于历史失败记录。启动握手随后返修，cycle 2 和 cycle 3 的目标证据见后文验收记录。
- #2 分支已确认稳定的 `output-store.ts` 与 `types.ts` 接口。本分支只复制 `CommandOutputStore` 和类型，后台任务使用独立实例和四元身份，不复用 #2 `CommandManager`。

### 首轮记录的缺项（后续已修复）

- 首轮 Desktop 曾未能在后台启动时及时返回可控制引用，list/connect 返回 identity_unconfirmed。返修后 cycle 2 实测长任务立即返回稳定 taskRef，Box 及 cycle 3 补充证据通过，见后文验收记录。

### 开发中途尚未验证的项目（后续已补证）

- 代码提交 05b4cb8 的 Box 结果是首轮实现快照。后续端口返修和主线同步后的最终头已通过专项 69/69、全量 166/166、typecheck/build 和 dist 无漂移，cycle 2/3 完成真实 Desktop 验收。
- 开发期确认 E2B 2.51 SDK 的公开 CommandHandle 会累计 stdout/stderr，commands.list 也包含普通进程与 PTY。实现将普通任务放入独立 runner 并限制双流日志，PTY 继续使用独立终端入口。相应专项和 Desktop 证据见后文。

## 修改范围

### 纳入本任务

- `src/tasks/` 下独立维护任务类型、持久清单、身份和远端普通进程 runner、后台 manager。
- `src/tools/background-tasks.ts`、任务 Remote/wire、`src/client/background-tasks.tsx` 及必要的 locales。
- 仅在明确公共接口后修改 runtime、工具注册、面板更多菜单和 Remote 注册接线。
- `test/background-*.test.ts` 覆盖本轮新增行为，Box 构建后同步四个受跟踪 dist 入口与声明。

### 共享入口接线

- 原前台 e2b_run_command 默认参数和结果契约保持稳定，background 选项需要与 #2 的命令核心接口协调。
- 输出展示复用 #2 已确认的 `begin`、`append`、`status`、`snapshot`、`watch` 公共接口，后台 manager 保持自己的生命周期和停止边界。
- SandboxRuntime 提供授权选择上下文，任务控制重新核实会话、连接、沙箱和 selection generation。关闭详情只释放订阅，后台进程持续到显式停止、任务 deadline 或沙箱寿命。

### 范围边界

- PTY 交互由 #6 承接，本轮任务注册表只接纳本模块创建的普通进程。Web 访问入口依赖 #7。其它 Issue 分支由对应会话维护。

## 模块和接口设计

### 受管普通进程

后台启动通过 SDK commands.run 的 background=true 返回普通进程句柄。独立 runner 管理实际命令的 stdin、限量 stdout/stderr、任务期限和退出记录。初始 SDK 订阅尽早断开，持续输出落在限量远端窗口，后续通过短请求取得增量，避免公开 SDK 句柄无界保留。任务超时由 runner 计时并停止其子进程，wait 超时只结束本次等待，sandbox endAt 使用现有元数据。

### 持久清单与控制授权

Host 私有持久清单记录 owner、随机 nonce、任务 UUID、所属 session、connection 摘要、sandbox ID、规范 cwd、命令摘要、runner 进程启动标识与状态。远端控制请求必须与 Host 清单吻合。恢复清单时进行结构和上限校验，无法确认的条目返回失效状态。清单不保存 API key。

每次连接或控制核对远端普通进程的 env 标识、cmd/args 摘要、cwd 和 `/proc` boot ID/starttime。PID 重用时 fail closed。控制由该身份对应的 runner 接收 nonce 验证请求，避免验证后直接向可重用 PID 发送信号。任务终止后回读监听端口和其它已授权任务状态，无法确认的项目明确显示未核实。具体 Linux 能力与兼容服务支持在专项和真实验收中验证。

### 状态、输出与资源

任务状态覆盖 starting、running、stopping、completed、failed、timed_out、disconnected、invalid、expired。公共快照仅包含会话允许读取的任务引用、命令显示、cwd、时间、输入开关、退出码和可读状态，nonce、完整连接签名留在 Host。输出采用远端双流窗口与 #2 的有界 Host 输出缓存。回收、重连和 Host 重启都保留历史缺口标记。

任务 list/connect/wait/sendStdin/kill 走统一授权与串行任务控制入口。Remote 使用 session resource，在读写前和每次输出帧重新检查访问权。选择变化、权限撤销、session/Host disposal 取消订阅及授权闭包，持久任务条目保留供明确重连后验证。

## UI 示意图

与 Issue 原图保持入口和状态语义，普通进程详情显示 stdin 开关和三种期限。

```text
┌───────────────────────────────────────────────────────────────┐
│ 沙箱 sbx-a8f32b                           [更多 ⋯]             │
│                                             └ 后台任务        │
├───────────────────────────────────────────────────────────────┤
│ 后台任务                                  [刷新] [关闭]       │
│ 任务           PID   状态       已用         操作             │
│ dev-server     132   运行中     12分30秒     [查看]             │
│ data-import    156   输入已开   08分12秒     [查看]             │
│ project-build  213   已完成     32秒         [结果]             │
├───────────────────────────────────────────────────────────────┤
│ data-import · PID 156                    [重新连接] [停止任务] │
│ 任务期限 30分     本次等待 20秒      沙箱剩余 26分48秒         │
│ stdout  Choose dataset (sales / inventory)                     │
│ [ sales                                           ] [发送]    │
│ stdin 关闭时显示 当前任务未开启输入                            │
│ 断开时显示 任务状态待核实 · 连接后提示较早输出存在缺口          │
│ 结束时显示 退出码 0 · 已用 32秒                                │
│ 停止后显示 服务端口已关闭 / 仍监听 / 未核实，及其余任务状态     │
│ 失效时显示 无法确认此进程身份，请刷新任务列表                  │
│ PTY 终端入口见“打开终端”                                     │
└───────────────────────────────────────────────────────────────┘
```

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 清单解析、引用授权、PID/nonce/cwd/摘要不符、期限分离 | 单个 background 专项文件、语法和 git diff --check | 缺口全部显式、拒绝无副作用、前台契约保留 | 本机 |
| 专项 | runner 真实子进程、有界双流、输入开关、两任务停止、端口、恢复 | Issue #5 专项 vitest 文件及 Python runner 测试 | 同一沙箱其它任务继续，订阅取消可清理 | Box |
| 回归 | 工具注册、Remote wire、面板状态和前台输出 | npm test | 既有测试全部通过 | Box |
| 类型与构建 | 全部生产源码和 dist | npm run build，含 typecheck | 构建成功，最终代码版本 dist 无漂移 | Box |
| Desktop | 超过 120 秒、并发继续、任务输入/停止/重连/失效 UI | 本机分支 FIFO，真实 Agent 消息 | B1–B9 逐项记录通过/未通过/未验证及证据 | 本机独占名额 |

## 云沙箱验证计划

- 实现和轻量检查完成、远端分支推送后向调度申请一台 Box，预计 20–30 分钟，用于 npm ci、Issue #5 专项、完整 npm test、npm run build/typecheck 和 dist 核对。
- 每次 Box 操作前按 sandbox.py check 回读 #15 归属，使用分配的机器别名，在 `/workspace/e2b/5-565f7b8d` 从 GitHub fetch 本任务分支并 checkout 最新远端头。
- 保存命令结果、精确验证代码版本和产物摘要。Box 产生四个 dist 文件后取回本地任务 worktree，提交推送，再从远端拉取最终代码执行复验并检查 dist 漂移。
- 结束时核对进程、端口、日志证据与临时凭据清理，通过 #15 释放并回读。

## Box 验证结果（首轮实现）

- 机器 `main3`，工作目录 `/workspace/e2b/5-565f7b8d`，分支头 `05b4cb897350e771e1dc13c3e92729ac21e56515`。验证完成后已按 #15 释放。
- `npm ci` 退出 0。Issue #5 专项为 7 个文件、57 项通过，完整 `npm test` 为 15 个文件、138 项通过。
- `npm run typecheck` 退出 0，`npm run build` 退出 0。构建后 `git status --short --untracked-files=all` 为空，`git diff --exit-code` 通过。
- 四个 dist SHA-256 为 `index.js bf788964f2482d6000358b8b8fba72b21d73442abd3db2572d2c387be58569eb`、`index.d.ts 142488f3edde0c3e9fdcffa1bed29fd81ce2231e53edb10898e6fd037201121c`、`client.js 235b9c1df617d766884aadc924e2c3344e43538d6b3fab3d9fbf530533fff2d2`、`client.d.ts 4cf09dba552be48d7505bc307400344904e997c1d2f111dadb203ad993dc3d0b`。本地取回文件摘要一致。

## Desktop FIFO 验收（第 1 轮）

- 2026-12-20 04:16 UTC 开始，最长时限 30 分钟。远端分支 codex/issue-5-565f7b8d 的代码基线为 be1aa7b91b877b34d952e24b83ece267c5ad762b。
- 从 Box 验证产物构建 tarball 并安装到 DSH Desktop 的 desktop profile，SHA-256 为 0e4fe4d1f2f21e00d72fe9be8588ee5182552263b75a912308d2130213d36cc9。重启 Desktop 后，安装目录的 dist/index.js 和 dist/client.js 与任务工作树逐字节一致，台账登记 loaded。
- 在 DSH Desktop 新建真实会话 E2B 后台任务验收测试。e2b_create_sandbox 返回 running 沙箱 sbx-7ec03b7c-01c6-4255-b495-4a79781fb5e4，endAt 为 2026-12-20T04:36:14.091Z。
- B1 未通过。Agent 使用 e2b_run_command 执行 sleep 125; printf 'issue5-long-task-ok\n'，设置 background=true、task_timeout_ms=180000 且未开启 stdin。工具没有在命令结束前返回 taskRef，而是报 Error: task result is unavailable。随后 e2b_background_task action=list 才返回 taskRef 11d4971a-e77f-471c-b708-bac594cb73b5，status=invalid、historyGap=true、message=identity_unconfirmed，首次 list 的 elapsedMs 为 6527，后续观测到 151649，未返回 pid、exitCode 或 stdout。action=wait、wait_timeout_ms=1000 立即返回同一失效记录且没有 waitTimedOut；后续 wait 和 connect 仍为 invalid。Agent 额外等待 95 秒后记录仍无退出结果。此记录说明后台启动与身份核验失败，不能据此认定任务已得到控制或读取到命令结果。
- 前台 e2b_run_command 在同一会话返回 exitCode=0、stdout=agent-continued-while-background-running，前台契约的真实调用路径正常。session panel 显示 E2B 沙箱 1。由于后台任务身份不可用，没有打开任务详情进行输入、停止或重连 UI 验收。
- B2–B8 均为未验证。等待超时与任务期限未能在有效任务上区分；未验证 stdin、PTY、Host 重启、PID 重用、共享沙箱、持续输出上限、有效重连、停止后的端口及其它任务状态。失效记录显示 identity_unconfirmed 和 historyGap=true，未发起写入或停止。
- 本轮仅在确认性清理阶段销毁本会话创建的测试沙箱，e2b_destroy_sandbox 返回 Destroyed: true；随后 e2b_get_sandbox_info 返回 Sandbox not found。未向其它任务发送控制操作。DSH Desktop 已正常退出，应用主进程和 Host 子进程查询均无匹配项。Desktop 本轮功能验收未通过，已在 04:41 UTC 按 repair_required 结案并释放名额。

## 最小返修范围（已恢复）

- 根因尚未定位。现象落在 background task start 的 runner/Host 身份握手与初始结果交接：真实 Agent 收到 task result is unavailable，registry 随后保留 identity_unconfirmed 的 invalid 记录。
- 返修只检查 src/tasks/manager.ts、src/tasks/process.ts 及 runner/probe 启动身份快照的直接交接点，补上启动过程身份快照未确认时的原子失败/清理行为，确保成功启动能即时返回可控制 taskRef。owner、nonce、任务 UUID、sandbox、cwd、命令摘要和进程身份核验继续 fail-closed。
- 只为该启动交接补回归测试，覆盖 background=true 启动立即返回引用、身份握手不完整时不留下可误控的任务记录，以及有效任务可 list/connect/wait 并取得结果。保持前台命令契约和 #2 输出模块边界。
- 调度已恢复任务码 565f7b8d。当前在原分支仅修复启动时 runner 身份握手与稳定任务引用交接，并补齐身份失败清理、有效任务 list/connect/wait/sendStdin/kill 及有界输出专项证据。继续保持 fail-closed、historyGap、前台命令契约和 #2 输出模块边界。完成轻量专项、typecheck 和 diff-check 后推送，再申请 Box 与 FIFO Desktop 复验。

## 启动交接返修实现与轻量证据

- 旧启动路径在 SDK 返回句柄后立即断开，再用最长 3 秒的 probe 等待 state.json，首轮 Desktop 的错误落在此交接。现在 runner 先原子保存初始身份快照，再只向 SDK stdout 写一个有界回执。首个快照发布不再依赖 TCP listener 表读取。端口扫描仍在运行及停止清理时执行。
- Host 最长等待首帧 1 秒，收到后核对完整任务绑定及 SDK 启动 PID，再解除 SDK 订阅。回执延迟时仍返回同一 taskRef，私有清单保留 launchPid 与 SDK 命令摘要，公共状态为 starting 并带 historyGap。启动 PID 单独不授予控制权。
- 首帧、SDK 列表和持久快照同时晚到时，已有启动绑定的条目进入可重试 disconnected。后续 connect/list 可在同一 taskRef 上补齐完整身份。owner、nonce、UUID、connection、sandbox、cwd、命令摘要和进程身份不符仍进入 invalid，sendStdin/kill 在完整核实前拒绝。
- refresh 与控制之间自然退出时，无 SDK row 的请求降为只读终态读取。probe 遇到退出竞态也只重读匹配终态，不重放输入或停止。已确认终态继续保存状态、耗时、退出码和尾部输出。
- 修改限于 src/tasks 的启动、身份和清单交接，以及对应 background 专项。前台命令、#2 分支、#2 核心及 UI 接口沿用既有边界。
- 新增 background-handshake.test.ts 使用真实 bash、Python runner/probe、registry、manager 和输出适配，模拟 SDK 传输层。Linux /proc 场景覆盖 sleep 125 提前返回、wait=0、stdin 关闭拒绝、两任务精确停止、Host 重建、同 PID 不同 startTicks 拒绝、中文输入、exitCode=7、远端和 Host 双流限量及历史缺口。该项在本机 macOS 跳过，待 Box 执行。
- 本机命令为 node node_modules/vitest/vitest.mjs run test/background-handshake.test.ts test/background-manager.test.ts test/background-output.test.ts test/background-process.test.ts test/background-registry.test.ts test/background-remote.test.ts test/background-tools.test.ts test/client-background-tasks.test.ts test/client-panel.test.ts --maxWorkers=1 --no-cache，结果 82 项通过、2 项 Linux 专项跳过，耗时 4.35 秒。npm run typecheck 和 git diff --check 退出 0。生产文件最多 360 行，测试文件最多 334 行，均满足本轮模块行数上限。
- 以上为本机轻量证据，现已由下方 main2 最终头复验补足 Linux /proc 证据。真实 Desktop 仍待 FIFO 验收。首轮失败记录保留供对照。

## Box 验证结果（启动交接返修）

- 机器 `main2`，连接 apple，工作目录 `/workspace/e2b/5-565f7b8d`，分支 `codex/issue-5-565f7b8d`。最终代码和 dist 提交 `bc62156bb4f116dd9d48631480e4a865fe6e4b3e`。验证完成后已释放并回读 main2 空闲。
- 最终头 `npm ci` 退出 0。Issue #5 后台任务和会话面板专项 9 个文件、84 项通过，包含 Linux `/proc` 真实 runner、后台启动、Host 重建、stdin、停止及输出上限。完整 `npm test` 为 16 个文件、149 项通过。
- `npm run typecheck` 与 `npm run build` 均退出 0。最后从远端再次 fetch 并核对 HEAD 与 `origin/codex/issue-5-565f7b8d` 一致。build 后 `git diff --check`、`git diff --exit-code` 和工作树为空检查均通过。
- 最终四个 dist SHA-256 为 `index.js 9f2f85aff1ec02e4a0885f8980c113daf2eed319c1507b7550ea53a9539749e7`、`index.d.ts 509fe396ad4112f1b274519ccd8bcbc67c91567164e9b3d0e21524e87bf8d585`、`client.js 235b9c1df617d766884aadc924e2c3344e43538d6b3fab3d9fbf530533fff2d2`、`client.d.ts 4cf09dba552be48d7505bc307400344904e997c1d2f111dadb203ad993dc3d0b`。前两项从 main2 取回并提交，最终头 build 后四项均无漂移。
- 收尾检查未发现本轮 `sleep 125`/Vitest 进程或 `/tmp/dsh-e2b-tasks` 条目；本轮 `/tmp/issue5-dist-82b2381.tar.gz` 临时导出归档已移除。`sandbox.py release main2` 后 `sandbox.py status` 显示 main1、main2、main3 均空闲。

## Desktop FIFO 验收（第 2 轮）

- Cycle 2 v81a2e49b 于 2026-12-20 08:05 UTC 开始，登记 30 分钟。本轮加载分支 codex/issue-5-565f7b8d 的安装包 SHA-256 为 7008b078adb3cd9d6399722d572848e6eb021c6224c9f1662249bb86a0f6e850。分支头 cf981485569f7879dca0c94356eb0afd766915f1 在已通过 Box 的代码/dist 头 bc62156bb4f116dd9d48631480e4a865fe6e4b3e 后只增加文档提交。
- 目标一通过。真实 DSH Agent 的 sleep 125; printf ... 以 background=true 立即拿到 taskRef ae8728e2-3fd8-43a9-83bc-6b2a82b5037c，首次状态 running、elapsedMs=0。wait 1000ms 返回 waitTimedOut=true 且任务仍运行，最终 125010ms 后以 exitCode=0 完成。另一个 task_timeout_ms=2000 的任务返回 timed_out、exitCode=-9。沙箱 endAt 独立返回，销毁后同 ID 查询为 not found。
- 目标二通过。stdin=true 任务接收 issue5-input-中文 并以 exitCode=0 完成。stdin=false 任务不发送输入，任务面板显示当前任务未开启标准输入。列表和详情呈现状态、耗时、输出和退出码。单独停止目标 c7ab47ef-4b7b-4fa7-825c-f21a2c4c8a4f 返回 stopped、exitCode=-9，其它任务状态与随后 list 一致。
- 目标三通过。真实 Agent 的 list/connect/wait 针对稳定 taskRef 工作，connect 显示 historyGap。Box Linux 自动化测试 test/background-handshake.test.ts 重建 manager 后连接同一 runner 并断言 running/historyGap，使用同一个 PID 并修改 startTicks 后断言 TaskIdentityError。test/background-manager.test.ts 断言共享沙箱内另一 session 和旧 connection 不能控制或 kill 任务。此处区分真实 Agent 证据与 Linux 自动化证据。
- 目标四未通过。后台 python3 -m http.server 18765 --bind 0.0.0.0 经 curl 实际响应 HTTP 200。随后只 kill server taskRef 65aa4044-3c31-4f1c-b5d8-74df352907f6，任务变为 stopped、exitCode=-9，但返回 cleanup.ports=[]、portsVerified=false，无法确认端口清理。其它任务状态仍与 list 一致。
- 收尾时只销毁本轮沙箱一次，E2B 返回 Destroyed: true，再次查询为 Sandbox not found。DSH Desktop 主进程起初未因 UI 退出操作结束，随后对确认的应用主进程发送 TERM，进程复查没有 Desktop 或 Host 匹配项。verification.py fail 以四项逐目标结案并设置 --desktop-released。验收评论为 https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340，#15 与 Issue 状态已同步到开发中。
- 端口失败最小返修范围与当前实现。静态审计显示 src/tasks/runner-script.ts 的 task_ports() 遍历 /proc/net/tcp* 和进程 fd。一般 OSError 会进入 stop() 与后台扫描的失败分支并保持 portsVerified=false，runner 再返回空 ports。实测没有捕获异常 errno 或阶段，当前不能确认失败由 PermissionError、缺失可选 TCP6 表还是其它 OSError 导致。当前修改先调用 os.getpgid(pid) 筛选目标进程组，再读取对应 stat 和 fd，避免读取无关 PID 的受限 stat。缺失 tcp6 表作为 IPv6 表不可用处理。目标进程组 fd 或必需 TCP 表无法读取时继续 fail-closed。
- 新增回归启动一个无关 sleep 进程，在 runner 内对其 stat 注入 PermissionError，并要求扫描写入 marker、命令完成且 portsVerified=true。现有缺失 TCP 表用例继续断言 portsVerified=false。这个测试将在 Linux Box 运行。
- 本机检查通过 node --experimental-strip-types --check 对 runner 和测试文件检查，Python runner compile 和 git diff --check 通过。Vitest 与 tsc 本机不可运行，工作树没有 node_modules；未在本机安装依赖，留待分支推送后由 Box 执行专项、全量和 typecheck/build。

## 风险和未验证项

- #2 公共输出接口已按调度确认在本分支以独立实例接线，未修改 #2 分支。
- Issue #5 四项目标在 cycle 3 后均已通过。长任务期限、受控输入和重连由 cycle 2 真实 DSH Agent 消息覆盖。Host 恢复、PID startTicks 校验、共享 session/旧连接拒绝控制、有界日志和权限清理有最终 Box 专项证据。端口关闭由 cycle 3 真实 HTTP server 补验。
- cycle 3 的测试操作和临时沙箱销毁在登记的 12:25:27 UTC deadline 前完成。验收评论和 verification.py pass 于 12:26:46 UTC 写入，比 deadline 晚 79 秒。deadline 后未继续测试，延迟发生在状态回填阶段。
- Box 执行 npm ci 曾报告 5 项依赖漏洞，其中 2 项 moderate、3 项 high。本次 Issue #5 没有修改依赖。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理 | 读取 #5、#1、#15、AGENTS 和 issue-development，核对最新 main 与独立分支，登记 goals | main caa13f1，#5 无历史认领 | 推送本文档，追加首次进度评论 |
| 2026-12-20 | 现状审计 | 审查前台 run、连接作用域、Remote、面板、测试与 dist，记录 SDK stdout/stderr 累积及流 deadline 边界 | 上述源码与 SDK 2.51 声明和实现 | 独立模块实现与 #2 最小接口协调 |
| 2026-12-20 | 实现 | 完成任务 registry、身份核验、runner/probe、manager、Remote、工具和面板 UI，补充旧 connection 历史缺口与输出 markGap 兼容 | `src/tasks/`、`src/tools/background-tasks.ts`、`src/client/background-tasks.tsx`，生产文件均 ≤400 行 | 本机专项和静态检查 |
| 2026-12-20 | 本机验证 | Issue #5 专项 7 文件 57 项、全量 15 文件 138 项、typecheck 和 diff-check 通过，Mac runner 无 `/proc` 分支 fail-closed | `vitest run --maxWorkers=1 --no-cache`，`tsc --noEmit -p tsconfig.json` | 推送分支并申请 Box |
| 2026-12-20 | Box 自测 | main3 上 npm ci、Issue #5 专项 57 项、全量 138 项、typecheck、build 和 dist 无漂移通过，取回四个入口并推送最终 SHA | #15 main3 记录，最终分支头 `05b4cb8` | 申请 FIFO Desktop，完成逐项目标验收 |
| 2026-12-20 | Desktop FIFO 第 1 轮 | DSH Desktop 加载 Box 产物后，真实 Agent 的 background=true 长命令未返回 taskRef，list/connect 得到 identity_unconfirmed 失效记录；测试沙箱已销毁 | Agent 工具结果、taskRef 11d4971a-e77f-471c-b708-bac594cb73b5、Sandbox not found、Desktop 进程退出 | 等待调度安排返修名额；本轮不改源码、不申请 Box |
| 2026-12-20 | 返修恢复 | 按调度恢复同一任务码和分支，开始诊断 TaskProcess.start 的 runner/SDK 身份握手与 taskRef 交接；计划新增集成专项覆盖状态清单/SDK 可见性顺序 | 首轮真实 Agent 错误 task result is unavailable；manager 测试此前 mock 掉 process adapter | 完成最小实现和专项，本机轻量验证后推送 |
| 2026-12-20 | 启动交接返修 | 初始原子快照与 SDK 回执、持久启动绑定、双延迟恢复、自然退出只读恢复完成；未核实控制继续拒绝，新增真实 runner 集成专项 | 本机 82 项通过、2 项 Linux 专项跳过，typecheck/diff-check 通过 | 推送本分支，申请约 20 分钟 Box 执行 Linux 专项、全量、build 和 dist 核对 |
| 2026-12-20 | Box 返修自测 | main2 对最终代码与 dist 头复跑 npm ci、Linux 专项、全量测试、typecheck/build 和产物核对，随后检查临时文件/runner 并释放 | 84/84 专项、149/149 全量、typecheck/build/dist 无漂移通过，main2 已空闲 | 按当前 FIFO 自行入队，若非队首则等待调度唤醒 |
| 2026-12-20 | Desktop FIFO 第 2 轮 | 目标一至三通过，端口清理目标未通过；单独停止实际 HTTP 服务器后端口结果仍未核实，沙箱和 Desktop 已安全清理，验收名额已释放 | verification.py fail 逐项记录；Issue #5 cycle 2 验收评论 https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340 | 修复 runner 端口扫描异常边界，完成轻量检查和 Box 复验后重新申请 FIFO |
| 2026-12-20 | 端口清理返修 | 分开检查 proc 目录 owner 和 stat/fd，缺失 TCP6 表可选处理，并新增无关 UID PermissionError 回归 | Node TS 语法检查、Python runner compile、git diff --check 通过；Vitest 与 typecheck 因本机未安装 node_modules 未运行 | 推送候选分支并申请 Box 运行 Linux 专项、npm test、typecheck/build 和 dist 核对 |
| 2026-12-20 | 端口清理返修 Box 复验 | main3 对 `93bc6e9cc40eddafe47c254af45b468bd9e2710d` 重跑 Issue #5 专项、全量测试、typecheck/build，并检查 dist 无漂移与无残留 runner | 专项 8 文件 69 项通过，全量 16 文件 150 项通过，dist/index.js SHA-256 `381cdfb2a10a284c04539f8d769b36d416b48944039a26a77aba1e57010518aa`，main3 已释放 | 等调度登记下一轮 Desktop FIFO，届时只复验 Issue #5 四项目标 |
| 2026-12-20 | main1 分支头复验 | main1 fresh-clone 最新分支头 `4dd5b63aa0abfec7ee00220c36cb54ddb796cabd`，npm ci 后重跑专项、全量、typecheck/build 和四个 dist 摘要，检查测试进程并释放 | 专项 8 文件 69 项、全量 16 文件 150 项通过；四个 dist 摘要与本地完全一致，工作树无漂移 | 更新最新文档和 Issue/#15 记录，申请新的 Desktop FIFO 周期 |
| 2026-12-20 | Desktop FIFO cycle 3 入队 | 按调度授权将 Issue #5 当前远端分支登记到新 FIFO 周期，最新入队验证码 `v9f367ffa` | 入队时 active #9，#6、#2、#12 排队；后续回读时 #9 已结束并释放 Desktop，#6、#2、#12 仍排在 #5 前面 | 等待队首可用并由调度明确唤醒后按四项目标实测 |
| 2026-12-20 | 同步 PR #32 合并后的主线 | 合入 `origin/main` 的 `ab75885bfdbb2bbe507702c9485921a2a4cafd75`，在 #5 原分支解决面板/Remote/runtime 七处源码与 dist 文本冲突，推送候选合并提交 `0e8cca65d01a47dbf40a671b290d19775bf0668a` | 保留 #12 sandbox selector、列表/连接/创建与 #5 task menu；Panel Controller 同时注册两组接口，runtime 同时保留 provisioning/network policy 与 BackgroundTaskManager | 主线含运行时代码和面板源码变化，申请 Box 对合并后分支做完整复验并刷新 dist；FIFO cycle 3 保持原码和队列位置 |
| 2026-12-20 | main1 同步主线后 Box 复验 | main1 对源码合并头 `98cd60d0e46a1f38fd7573c16b2eec7e2238f1ce` 和含 Box 产物的最终头 `601e6cd3870bdb7ff3266057a9775dbf9cc1fa2d` 分别重跑检查 | 两次均专项 8 文件 69 项、全量 18 文件 166 项、typecheck/build 通过；最终 dist 无漂移、clean，main1 已按 #15 释放 | 更新 Box 证据和 FIFO 测试提交，保留 cycle 3 验收码和队列位置 |
| 2026-12-20 | main1 释放及 Desktop FIFO 队首复核 | 回读 #15 和 verification.py，沿用 cycle 3 `v9f367ffa` | 三台 Box 按 #15 回填空闲；Desktop active 为空，#5 已为 FIFO 队首，后续为 #10、#6、#11、#2 | 推送本文档后以原验证码刷新同一队列项，再次核对队首并由本执行会话启动验收 |
| 2026-12-20 | Desktop FIFO cycle 3 通过 | 沿用 cycle 2 的前三项真实 Agent 证据，补验 HTTP 服务端口停止、其它任务状态和任务面板 UI；确认销毁临时沙箱 | [cycle 3 验收评论](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886666690)，verification.py pass 逐项目标记录通过。功能检查与沙箱清理在 12:25:27 UTC 前完成，状态回填于 12:26:46 UTC | 更新文档、推送并创建 draft PR |
| 2026-12-20 | draft PR 交接 | 推送验收矩阵和 cycle 3 证据文档，创建面向 main 的 draft PR #33 | [PR #33](https://github.com/admintertar/dsh-e2b-sandbox/pull/33)；本提交仅修改开发文档，不改变 Box 验证代码与 dist | 等待合并会话接手审查与集成 |

## Box 验证结果（端口清理返修）

- main3 在 `/workspace/e2b/5-565f7b8d` 从 GitHub 拉取 `codex/issue-5-565f7b8d`。首轮依赖安装和 build 输入头为 `e8aebefc9ccc013e84c67e6362bb06dd0380b095`，`npm ci` 退出 0。生成的 `dist/index.js` 取回本地并提交后，main3 对最终代码/dist 提交 `93bc6e9cc40eddafe47c254af45b468bd9e2710d` 重跑检查。`package-lock.json` 在两头之间未变化，最终头复用已安装依赖。
- 最终头 Issue #5 专项命令 `npm exec vitest run test/background-manager.test.ts test/background-handshake.test.ts test/background-process.test.ts test/background-registry.test.ts test/background-output.test.ts test/background-remote.test.ts test/background-tools.test.ts test/client-background-tasks.test.ts` 退出 0，8 个文件、69 项通过。Linux `/proc` 专项确认无关 PID 在读取 `stat` 前被进程组筛选。
- 最终头 `npm test` 退出 0，16 个文件、150 项通过。`npm run typecheck` 和 `npm run build` 均退出 0。build 后 `git diff --exit-code -- dist`、`git diff --check` 均通过，Box worktree 干净。`dist/index.js` SHA-256 为 `381cdfb2a10a284c04539f8d769b36d416b48944039a26a77aba1e57010518aa`。
- 收尾检查未发现测试 runner、任务 runner 或端口测试进程；`/tmp/dsh-e2b-tasks` 存在但为空。main3 按 #15 释放并回读空闲。
- `npm ci` 输出 npm audit 提示 5 项依赖漏洞，其中 2 项 moderate、3 项 high。

## PR #32 合并后主线同步审计

- 按调度指令等待合并会话完成 PR #32 的 main 复验后，再从 GitHub fetch `origin/main`。PR #32 已以 merge commit `ab75885bfdbb2bbe507702c9485921a2a4cafd75` 合入；合并会话回报精确 main SHA 的 `npm ci`、`npm test` 97/97、typecheck/build、dist 无漂移与干净工作树均通过，main1 已释放。
- `origin/main` 相对 #5 分支基线包含 #12 的配置/网络策略 service modules、Session Panel sandbox selector 与 list/connect/create Remote、runtime provisioning/error redaction 及对应测试。同步后改动路径包括 `src/runtime.ts`、`src/panel-remote.ts`、`src/client/panel-details.tsx`、`src/client/session-panel.ts`、settings/config modules、Issue #12 tests 和 `dist/`。
- 合并树有七处内容冲突，涉及 `src/client/panel-details.tsx`、`src/client/session-panel.ts`、`src/panel-remote.ts`、`src/runtime.ts` 及三份冲突 dist 文件。已合并 PanelFace 和面板注入的两组 Remote 属性；Panel Controller 保留 #12 入口并可选注册 #5 task controller；runtime 同时保留 provisioning/network-policy/authorization 校验与 BackgroundTaskManager、selection 释放和任务授权清理。生成文件先保留 #5 侧以避免手工拼接，Box build 将从合并源码重新生成全部 dist。
- 三方合并没有触及 `src/commands/output-store.ts` 或 `src/commands/types.ts`，这些 #5 分支文件在 main 中不存在，当前没有观察到 #2 输出模块公共接口冲突。
- 候选合并提交 `0e8cca65d01a47dbf40a671b290d19775bf0668a` 经 main1 自测后，Box 产物已在本地提交为 `601e6cd3870bdb7ff3266057a9775dbf9cc1fa2d`；main1 对最终头再次复验通过并释放。
- Desktop FIFO cycle 3 使用验证码 `v9f367ffa` 和原位置。台账已进入 `preparing`，#15 行同步为 `preparing · 验收中`。插件管理器显示 E2B Sandbox v0.2.0 已启用，并要求先卸载再安装本分支。
- main1 第一次在 `98cd60d0e46a1f38fd7573c16b2eec7e2238f1ce` 上执行 `npm ci`、Issue #5 专项 8 文件 69/69、完整测试 18 文件 166/166、typecheck/build 均通过。build 后更新 `dist/index.js`、`dist/client.js`、`dist/client.d.ts`。四个 Box dist SHA-256 为 `index.js 0f349834d3ce1c6ad43df9e598660b68655e228a44d106469af2e039a52b543b`、`index.d.ts 55b61b558c97c549b2889bb8424fa1c4f317747d53e576cfde08fdcb05b7c681`、`client.js ba68ee2c31fd71a9b020159aff1a292a220aa454bda18df8eab25b44301e12ea`、`client.d.ts 2dd1dc1e7556ad904d97bd03bd40f50757e1f8af4c17e3a1dc260d16a57f95ab`；回传本地后逐个 hash 一致。
- Box 对最终头 `601e6cd3870bdb7ff3266057a9775dbf9cc1fa2d` 重跑 Issue #5 专项 69/69、全量 166/166、typecheck/build，`git diff --exit-code -- dist`、`git diff --check`、clean worktree 检查均通过。收尾未发现测试或 runner 进程，`/tmp/dsh-e2b-tasks` 为空。
- `npm ci` 输出 npm audit 提示 5 项依赖漏洞，其中 2 项 moderate、3 项 high。Box CLI 只列出 main3，更新产物通过 Primary 连接的 main1 shell 分块回传，并逐个 SHA-256 校验。

## 当前目标状态

| Issue #5 目标 | 状态 | 证据 |
| --- | --- | --- |
| 超过 120 秒的后台命令立即返回稳定 taskRef，并区分等待超时、任务期限和沙箱期限 | 通过 | cycle 2 真实 DSH Agent 启动 125 秒任务时立即返回 taskRef。wait timeout、任务 timeout 与沙箱 endAt 独立观察，见 [cycle 2 验收评论](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340) |
| 受控 list/connect/wait/sendStdin/kill、状态/输出/退出码、stdin 限制、单独停止与其它任务状态，普通进程与 PTY 分开处理 | 通过 | cycle 2 真实 Agent 覆盖 enabled stdin 中文输入、状态/耗时/输出/退出码、list/connect/wait、单任务 kill 和其它任务继续运行。cycle 3 面板显示普通进程详情及 disabled stdin，PTY 通过独立终端入口处理 |
| Host 重启、PID 重用、共享沙箱与无法确认身份时 fail-closed/historyGap | 通过 | cycle 2 真实 reconnect 复用 taskRef 并显示 historyGap。最终 Box 专项覆盖 Host/manager 重建、同 PID 不同 startTicks、共享 session 和旧 connection 拒绝控制，见 [Box 与加载产物记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886541940) |
| 停止后核实服务端口与其它任务状态，限量日志并清理订阅和权限资源 | 通过 | cycle 3 HTTP server 的 task-only kill 确认 port 18767 closed 和 portsVerified=true，sibling sleep 仍运行后以 exit 0 完成，端口复查返回 exit 7/HTTP 000。最终 Box 专项通过有界日志和资源清理 |

## Desktop FIFO cycle 3 验收

- 本轮安装产物 SHA-256 为 480dc080694094f25b0c8b8aefd470d1a5c4496c9bcc22c42c7dc66a1497b9d0。远端测试头 495450a525146be8f21f119f76eb1ddda31e3379 相较 Box 代码头 601e6cd3870bdb7ff3266057a9775dbf9cc1fa2d 仅有开发文档变化。Box 的 Issue #5 专项 69/69、全量 npm test 166/166、typecheck/build 和 dist 无漂移通过。
- cycle 2 的前三项目标真实验收证据沿用 [cycle 2 验收评论](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340)。该轮第四项目标曾失败，因为实际 HTTP server 停止后 portsVerified=false，所以 cycle 3 仅补该目标的真实服务端口停止反馈、其它任务状态和面板可达性。
- DSH Agent 在沙箱 sbx-5595bc67-d4a6-4a13-972b-329e0be0da41 启动 python3 -m http.server 18767 --bind 0.0.0.0 和 sleep 20。两个后台命令各自立即返回 taskRef。HTTP 检查返回 200。仅停止 HTTP task 返回 status=stopped、exitCode=-9、cleanup.ports 中 port 18767 的 state=closed、portsVerified=true，并报告 sleep task 仍运行。停止后 curl 返回 HTTP 000 和 exit code 7。sleep 随后以 exit code 0、elapsedMs 20009 完成。
- 会话面板“更多 → 后台任务”列出两个普通命令。停止任务详情展示命令、PID、状态、耗时、退出码、任务/等待/沙箱期限、输出、history-gap 提示和 stdin disabled。PTY 通过独立终端入口展示。
- 收尾确认销毁临时沙箱。环境面板中沙箱条目消失，server 已停止、sleep 已完成，无存活沙箱任务。验收评论为 [cycle 3 结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886666690)。
- cycle 3 登记的 deadline 是 12:25:27 UTC。真实任务检查和沙箱清理于 deadline 前完成。verification.py pass 与 Issue 结果评论记录于 12:26:46 UTC，状态回填晚 79 秒。

## 交接结论

- Issue #5 四项目标均通过，逐项证据见上表、[cycle 2 真实会话结果](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7883409340)、[最终 Box 与产物回读](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886541940) 和 [cycle 3 Desktop 验收](https://github.com/admintertar/dsh-e2b-sandbox/issues/5#issuecomment-7886666690)。
- main1 对同步 PR #32 后的最终代码/dist 分支头完成 Issue #5 专项 69/69、完整测试 166/166、typecheck/build、dist 无漂移复验。cycle 3 安装包与 Box 核对一致，验收结束后 Desktop FIFO 名额已释放。
- 验收后仅更新本开发文档并推送，已创建面向 main 的 [draft PR #33](https://github.com/admintertar/dsh-e2b-sandbox/pull/33)，等待合并会话审查和集成。文档更新没有改变已通过 Box 验证的源码、测试或 dist。
