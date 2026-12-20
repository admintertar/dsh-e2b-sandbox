# Issue #6 开发文档

- 任务码  8a0c6e8b
- 初始基线  origin/main caa13f180b611edabe942f82ad5ccf3a069a018b
- 本轮同步基线  origin/main e8778778026f90f10ec5cefbb2028f720ad9852a
- 分支  codex/issue-6-8a0c6e8b
- Worktree  /Users/ping/.codex/worktrees/e4f6/e2b-sandbox
- 执行会话  执行会话 #6 · 交互式 PTY 终端 · 8a0c6e8b
- 文档状态  主线同步与 main2 复验完成，待 Desktop 第三轮验收

## 需求目标

在现有沙箱详情中增加多个独立 PTY 终端。每个 PTY 绑定清晰的 sandbox、Host session、远端 PID、PTY 身份、cwd 和状态，使用 E2B SDK 2.51 的 pty.create/connect/sendInput/resize/kill 传输原始字节。终端可以持续超过 SDK 默认 60 秒连接时限，断开后重连同一存活 PTY，输入由独占租约保护，关闭观察不会杀死远端进程。暂停、恢复、销毁、凭据撤销、选择切换和 runtime dispose 必须断开或清理本地流与租约，并拒绝旧输入。普通命令和后台任务的现有契约保持不变。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 多 PTY、独立 shell、中文/粘贴/ANSI/Ctrl+C/resize、持续超过 60 秒 | 沙箱详情“打开终端”、PTY Remote、E2B sandbox.pty | 同一 sandbox 可打开多个 tab，每 tab 有独立 PID/cwd/状态，输入字节和 resize 到达对应 PTY，显式长时 timeout 保证持续输出 | tab 共享 PID、输入串台、半行或非 ASCII 字节损坏、60 秒后断流 | PTY core/provider 专项、wire 字节顺序、Box build、Desktop 真实会话 | 未验证 |
| 2 | 断线重连并保留程序状态，无法确认身份或沙箱状态时拒绝旧输入 | PTY connect(pid)、selection/凭据/生命周期核验 | 断开观察后可重连同一 sandbox/session/PID，cwd 和程序状态继续，身份或状态无法核验时返回失效原因 | 重连到其他选择，旧输入写入新 PTY，过期/暂停/凭据撤销仍可写 | reconnect/identity、selection fencing、Desktop 网络断开/暂停/过期 | 未验证 |
| 3 | 独占输入租约、交还/接管、拒绝第二输入者及迟到输入，只读订阅可单独取消 | PTY pool lease RPC、终端 UI 控件 | 第二输入者得到 lease-held，租约代际变化后迟到输入被拒绝，交还和接管可观察，取消 output subscription 不杀 PTY | 第二写入者能发送，旧 token 继续写，关闭 tab 杀远端进程 | core lease、remote access、Desktop takeover/readonly | 未验证 |
| 4 | 生命周期和 runtime dispose 清理流/租约，旧连接不能写入新选择 | SandboxLifecycle、SandboxSelections、SandboxRuntime.dispose | pause/resume/destroy/dispose 关闭本地流并清租约，resume 后重新 connect 或显示失效，selection/connection 代际检查阻止旧句柄 | PTY 泄漏、租约残留、destroy 后写成功、旧 sandbox 流影响新选择 | lifecycle/pty-pool、runtime dispose、Box 回归 | 未验证 |
| 5 | Host/Client Remote 有序字节、心跳、流关闭、重连和状态反馈，UI 覆盖全部状态 | 独立 PTY wire/remote/source/terminal | output frame 保持 sequence 和 Uint8Array 字节顺序，心跳不误当输出，取消/关闭收敛，客户端重连并显示状态 | 快照通道丢字节或去重错误，长流被 30 秒 manage 超时截断，断开无反馈 | wire/remote/client tests、Desktop UI | 首轮未通过，修复后待实测 |
| 6 | 生产源码单文件不超过 400 行，测试文件不超过 600 行，保留现有 API | 新增独立模块，最小修改 runtime/index/client | 行数、typecheck、既有 #2/#5 命令和生命周期测试均通过 | PTY 字节塞入 PanelSnapshot，修改普通命令契约或超大文件 | wc -l、npm test、npm run build、dist 检查 | 通过 |

## 开发前基线审计

### 已实现

- src/runtime.ts 已提供按 DSH Session 的 sandbox selection、活动 credential connection 核验和 withSelected 入口。
- src/runtime/selection-store.ts 已有 selectionId、connection、生命周期 fencing、过期刷新和 replaceHandles，可作为 PTY 身份与旧连接拒绝的基础。
- src/runtime/lifecycle.ts 已集中处理 pause/resume/renew/destroy 的锁和状态恢复。
- src/panel.ts、src/panel-remote.ts、src/client/panel-source.ts 已提供低频 PanelSnapshot、session access gate 和断线重试。
- 既有 panel wire、session-panel、panel-details 及测试覆盖生命周期详情和 remote session 权限。
- package.json 固定 E2B 2.51.0。SDK PTY API 已核对为 sandbox.pty.create/connect/sendInput/resize/kill，onData 接收原始 Uint8Array，连接默认 60 秒并使用 keepalive。

### 部分实现

- Panel 只保存 sandbox metadata 与短期 activity，不能承载高频 PTY 字节。
- Remote 只有 watch 与 30 秒生命周期 manage，没有 PTY byte stream、heartbeat、lease 或长连接超时。
- selection/lifecycle 只管理 Sandbox handle，没有每 sandbox 的 PTY pool、PID/PTY 身份、cwd 或输入租约。
- Client 详情可展示 running/paused/unknown，但没有终端 tabs、输入、resize、重连、接管、过期和租约状态。

### 缺失

- 独立 provider adapter 和 PTY pool，封装 SDK bytes、PID connect、序列化输入、resize、kill、disconnect。
- session/selection/connection 绑定的 lease 代际与只读 output subscription。
- 独立 wire/remote/client source，含 sequence、heartbeat、close、reconnect 和可观察错误原因。
- 详情 UI 和英文/中文 locale。
- PTY 专项、生命周期和 UI harness 测试。

### 未验证

- 当前 main 没有任何 PTY 代码或真实 E2B PTY 会话。
- 本机没有安装依赖，Box 尚未执行 npm ci、专项、全量测试、typecheck/build。
- Desktop 真实 DSH Agent 消息、网络断线、暂停/恢复/到期及多 tab 行为均未验证。

## 修改范围

### 纳入本任务

- 新增 src/runtime/pty-core.ts，维护 PTY 公开状态、序列、输入租约和状态转换，不依赖 E2B 或 React。
- 新增 src/runtime/pty-provider.ts，将 E2B 2.51 Sandbox.pty API 适配为长连接字节事件，并显式传 timeoutMs: 0、requestTimeoutMs/signal。
- 新增 src/runtime/pty-pool.ts 与 src/runtime/pty-pool-watch.ts，按 connection + sandbox + selection 管理多个 PTY，负责 create/connect、订阅、lease、send/resize/kill/disconnect 和清理。
- 新增 src/pty-wire.ts 与 src/pty-remote.ts，定义严格的 PTY descriptor、output frame、heartbeat、lease/result 和流生命周期。
- 新增 src/client/pty-source.ts、src/client/pty-terminal.tsx、src/client/pty-terminal-surface.tsx 与 xterm 视图模块，独立于 PanelSnapshot 订阅字节、合并连接状态并渲染 tabs/input/resize/重连/接管/失效。
- 最小修改 src/runtime.ts、src/index.ts、src/panel-remote.ts、src/pty-remote.ts、src/pty-wire.ts、decorators.ts、src/client/panel-details.tsx 和 src/client/locales.ts 进行接线；复用现有 src/runtime/lifecycle.ts 与 src/runtime/selection-store.ts API。
- 新增不超过 600 行的 PTY core/provider/remote/client 测试文件。

### 共享入口接线

- SandboxRuntime 继续使用现有 selection/resolveSelection 的 connection、credential、session fencing，将 PTY 操作委托给 pool；普通命令仍沿原来的 selection / afterRequest 入口执行。
- SandboxLifecycle acquire、pause/resume/destroy 和 SandboxSelections forget/replaceHandles 使用既有 lifecycle hooks 清理 PTY stream/lease 或重连，不改变既有命令结果。
- 最新同步基线为 `origin/main=e8778778026f90f10ec5cefbb2028f720ad9852a`，包含 #5 后台任务和 #12 沙箱列表、选择器、配置与网络策略。#6 在此基础上保留独立 `PtyPool`，同时合入主线任务授权与释放、创建和连接选择回调、后台任务菜单。
- `servePanel` 将 panel、task 和附加 PTY descriptors 注册到同一个 Host package-face，`TaskController` 与 `PanelController` 同处一次接线；`servePty` 仍只建立 PTY controller，不重复注册。PTY stream 使用自己的 lifetime 和显式长连接超时。
- Client 侧一次 Remote mount 同时挂载 panel、tasks、PTY descriptors，并在两个详情 slot 的共同 inject scope 声明三个 Remote namespace。详情先保留 #12 selector 和 #5 TaskMenu，再单独渲染 #6 PTY 视图。
- connectForSession 成功替换同资源 sandbox handle 后异步请求既存 PTY 重连，PTY pool 继续检查 connection、sandbox、selection 和 lifecycle lock。暂停、终止、过期、凭据更换、重复失效和请求取消均有独立状态路径。
- registerPanel 继续使用现有活动 item，终端只在详情区域懒加载，避免把每个输出字节放进 PanelSnapshot。

### 明确排除

- 不实现 #2 的普通命令实时输出、改变 #5 后台任务契约或加入 #7 的 Web 预览。
- 不修改 e2b_run_command 结果契约、普通命令超时、现有生命周期按钮协议或文件工具。
- 仅为满足 ANSI/VT 控制序列、IME、粘贴和终端 cell resize 加入 xterm.js 与 fit addon，不引入其他服务商、持久化或泛化 UI 依赖。
- 不在本轮增加未被 Issue 要求的多服务商性能基准、持久化 PTY 历史或远端日志存储。

## 模块和接口设计

pty-core 定义不可变 PtyIdentity（sessionId、connection、sandboxId、selectionId、pid、cwd）、PtyState（connecting/connected/disconnected/exited/paused/expired/invalid）、递增 sequence 的 PtyFrame 和 InputLease。它只接受经身份与 lease 代际检查的操作，并返回 stale、lease-held、invalid-selection、sandbox-paused、sandbox-expired、credential-revoked 等原因。

pty-provider 对每个 SDK handle 注册 onData(Uint8Array)，按收到顺序把 bytes 交给 core。create 使用独立登录交互 shell、cwd、cols/rows、带 PTY UUID 的环境标记和 timeoutMs: 0。connect(pid) 只在 pool 保存的 PID、cwd、命令行、环境标记和 selection identity 通过核验后调用。sendInput、resize、kill 串行化，disconnect 只关闭观察，不调用 kill。

pty-pool 以 connection/sandbox/selection 为资源边界，tab 是独立 PID。output subscription 是只读、可独立取消；最后一个客户端 observer 清理时尽力释放本地 input lease。input lease 包含随机 token、owner（agent/user）和 generation，交还/接管递增 generation，旧 token 在 provider 调用前拒绝。selection 变化、凭据变化、生命周期写入和 runtime dispose 均使对应 pool generation 失效。

pty-wire 通过 JSON-safe metadata 传输身份和状态，通过 byte codec 传输 output/input bytes，并携带 sequence、kind=data|heartbeat|closed|status、lease generation 和退出码。pty-remote 对每个 session 检查 remote access，长流仅受调用 signal 和 runtime lifetime 控制，心跳帧保持连接，关闭时完成 generator。

pty-source 为每个详情 session 建立独立 stream，按 tab 保存 sequence 和状态，忽略 foreign/stale frames，断线指数重连同一 identity，手动重连会替换旧观察者，服务端拒绝旧 lease 后回到只读。pty-terminal.tsx 通过 xterm.js 处理 ANSI/VT、中文 IME、粘贴和 Ctrl+C，fit addon 根据真实 cell 尺寸发送 cols/rows，并对 lease/paused/expired/invalid 状态禁用输入。sandbox/selection 改变时重建视图，避免旧 PTY 首帧残留。

## 保留行为

- 既有 PanelSnapshot、PanelRemote.watch/manage、工具结果和生命周期 API 保持兼容。
- 既有 session selection、credential connection、selectionId 和 lifecycle lock 继续作为授权边界。
- 关闭 panel/tab 只取消 output subscription 或本地 provider observation，不隐式 kill 远端 PTY。
- 普通命令与 PTY 使用不同入口，#2/#5 的实现和未合入分支不复制进本分支。

## UI 示意图

    沙箱 sbx-a8f32b · cn-shenzhen · 剩余 26分48秒
    交互式终端  [PTY 1] [PTY 2] [+ 新终端]
    PTY 1 · PID 132 · ~/workspace · ● 已连接
    ┌──────────────────────────────────────────────────────────────┐
    │ $ python3                                                   │
    │ >>> print("你好")                                           │
    │ 你好                                                        │
    │ >>> ▌                                                       │
    └──────────────────────────────────────────────────────────────┘
    只读观察 · Agent 控制输入                 [接管输入] [关闭标签]
    已接管 · 你控制输入 · 可输入 / 粘贴 / Ctrl+C   [交还 Agent] [断开观察]
    网络断开 · 正在重连…                         [重新连接]
    PTY 已重连 · cwd ~/workspace · 程序仍在运行
    沙箱已暂停 · 输入暂不可用                    [恢复沙箱]
    PTY 已失效 · 无法确认 PID/凭据/选择           [重新打开]
    PTY 已退出 · 退出码 0                        [关闭标签]

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | core 状态机、lease 代际、UTF-8/ANSI bytes、sequence、resize、watch backpressure 和授权缓存 | npm exec vitest run test/pty-core.test.ts test/pty-pool.test.ts test/pty-watch.test.ts、npm run typecheck、git diff --check、行数检查 | 纯逻辑专项通过且文件行数符合限制 | 本机 |
| PTY/Remote 专项 | provider create/connect/send/resize/kill、disconnect 不杀进程、显式长 timeout、remote heartbeat/close/reconnect、selection/lifecycle fencing 和退出码 | npm exec vitest run test/pty-core.test.ts test/pty-pool.test.ts test/pty-watch.test.ts test/pty-provider.test.ts test/pty-wire.test.ts test/pty-remote.test.ts | 伪 SDK 字节顺序、权限、租约和清理场景全通过 | 本机/Box |
| Client 测试 | tabs、xterm ANSI/IME/粘贴/Ctrl+C、fit resize、重连、接管/交还、observer 取消、退出、paused/expired/invalid 状态 | npm exec vitest run test/pty-source.test.ts test/pty-terminal.test.ts test/pty-surface.test.ts | source 与 UI harness 能观察完整状态和按钮行为 | 本机/Box |
| 全量测试 | 既有 #2/#5/lifecycle/panel 回归 | npm ci && npm test | 全量通过 | Box |
| 类型与构建 | 类型、bundle、dist | npm run build（含 typecheck）与 git diff --exit-code HEAD -- dist | 通过且跟踪 dist 无漂移 | Box |
| Desktop 验收 | 真实 DSH Agent 消息打开多个 PTY，中文/ANSI/Ctrl+C/resize，断线重连，readonly/接管/交还，暂停/恢复/过期 | 按 FIFO 取得 Desktop 后启动 DSH 0.3.0-rc.4 | 逐项记录通过/未通过/未验证并释放 Desktop | 本机验收会话 |

## 云沙箱验证计划

- 申请用途为 Issue #6 专项、npm ci、全量 npm test、npm run build 和 dist 无漂移，预计 10–15 分钟，使用调度分配的空闲 Box。
- 远端分支为 codex/issue-6-8a0c6e8b，冻结为推送后回读的完整 SHA。Box 只从 GitHub fetch/checkout 该 SHA。
- 在 /workspace/e2b/6-8a0c6e8b 使用独立 DSH_HOME 和端口，从 GitHub fetch 专属分支最新头，先 git status/分支核对，再执行 npm ci、PTY/Remote/UI 专项、全量测试、typecheck/build。
- 核对 dist/index.js、dist/index.d.ts、dist/client.js、dist/client.d.ts 与 SHA 及源码一致。若构建产生受跟踪 dist 变化，取回到本 worktree 后提交，再让 Box 对最终 SHA 重跑。
- 所有进程结束、日志和产物核对完成后 release Box，并回读 #15 空闲状态。

## 风险和未验证项

- E2B PTY timeoutMs 默认 60 秒，必须显式设置长时值并保留 onData 的原始 Uint8Array，不能把流转成普通字符串后再拼接。
- SDK connect(pid) 只能证明服务端 PID 可连接，插件仍需用 selection/connection/sandbox identity 和公开状态核验避免 PID 重用。Commands.list 可提供 pid、cmd、args、envs、cwd，但没有显式 PTY 标记。
- 真实 E2B 凭据、服务商暂停能力和 Desktop 网络中断条件可能不可用。缺少条件时只记录未验证，不把 mock 结论写成真实通过。
- 原生 pre 只能保留 ANSI 字节，不能执行屏幕控制语义；计划用 xterm.js 和 fit addon 处理控制序列、IME 与实际 cell 尺寸，真实 Agent/UI 交互仍需 Desktop 验收。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理/审计 | 核对 Issue #6/#1/#2/#5/#15、AGENTS、origin/main caa13f1、源码/测试/dist；确认无 PTY 现状并识别 #2/#5 共享 selection/lifecycle 入口 | 只读审计、wc -l、GitHub issue JSON、E2B 2.51 类型与实现 | 推送文档并同步 Issue/看板，随后按本设计实现独立模块 |
| 2026-12-20 | 实现中 | 新增 pty-core/provider/pool、独立 pty wire/remote、client source/terminal、locale 和生命周期接线；原始 Uint8Array base64 传输、sequence/heartbeat、连接身份核验、独占租约/接管、pause/resume/destroy/dispose 清理已实现 | 本机 `vitest run test/pty-core.test.ts test/pty-wire.test.ts test/pty-pool.test.ts` 10/10；`tsc --noEmit` 通过；生产文件均低于 400 行，测试文件低于 600 行 | 推送候选 SHA，申请 Box 完成全量测试、构建和 dist 核对 |
| 2026-12-20 | 修复/客户端验收补齐 | 本机独立安装依赖后复现 PTY pool 首次观察无状态帧导致测试超时，补当前 snapshot 状态回放；`pty-remote.ts` 改为显式应用 Remote 元数据，排除 Vitest 装饰器语法解析失败。UI 只读审查发现 pre 无 ANSI/VT 解释、IME 中间事件、外层 resize 和重连/租约过期状态缺口，调整为 xterm.js 与 fit addon 并补 source/UI 测试计划 | `npm test -- test/pty-core.test.ts test/pty-pool.test.ts test/pty-remote.test.ts test/pty-wire.test.ts test/runtime.test.ts test/panel-lifecycle.test.ts test/credential-refs.test.ts` 7 个文件、48 项通过；`npm run typecheck` 通过。旧的失败完整错误记录为 `test/pty-pool.test.ts:43` 超时 | 完成 xterm/source 修复和专项测试，再推送最新分支头让 main2 重跑全量验证 |
| 2026-12-20 | 主线同步 | 合入主线 e877877，解决 Host 两处、Client 三处源码冲突。保留 #5 任务授权与释放、#12 沙箱选择和 #6 独立 PTY。取消请求保留原租约，重复暂停保留首次原因，替换 SDK 句柄后触发重连 | 本机专项 19 个文件、159 项通过，含 PTY pool 22 项。typecheck、diff-check 通过。单跑 runtime 有 8 项通过、1 项超时 | 在 main2 复核本机超时及构建结果 |
| 2026-12-20 | 主线同步后复验 | main2 依次从 GitHub 拉取 913b972 和 6133b05。第二个提交只包含从 main2 取回的四份产物 | 两次全量各 237 项通过，最终构建与仓库产物一致。进程检查通过，释放并回读 main2 空闲 | 由调度复核原 FIFO 项 v8a0c6e8br3，等待唤醒 |

## 最新验证记录

- 2026-12-20：拆分 watch 与 xterm surface，补 source disconnect、最后 observer 清理 lease、终端退出码传递和高频输出授权缓存；修复 reconnect lifecycle 时序用例。
- 2026-12-20：Desktop cycle 1 真实 Agent 成功创建 running sandbox，但展开 Session Panel 后详情槽为空。根因为 client slot 注入只声明 `remote.e2bSandboxPanel`，而 `SandboxDetails` 读取 `remote.e2bSandboxPty`，Cordis 抛出 `cannot get property "remote.e2bSandboxPty" without inject`，错误边界保留活动行并渲染空 anchor。修复为同一注入声明两个 Remote，并新增真实 Cordis/Gateway/TypertRegistry 回归。
- 2026-12-20：补齐 PtyPool lifecycle 专项直接断言，发现 `invalidateEntry` 遇到已有 paused `closedFrame` 时早退，导致后续 `expired` 或 `invalid` 无法升级，旧恢复路径可能继续。移除早退并让 PtyCore 在状态变更时替换 closed frame，paused → expired/invalid 现在保留终态与失效原因。
- main2 对远端头 0ef08e7 曾完成 npm ci、PTY 专项 12 个文件 85 项、全量测试 17 个文件 129 项、typecheck 与 build。构建更新四个受跟踪 dist 文件。
- 首轮产物审查发现客户端仍引用外部 xterm 包。客户端打包增加覆盖 @xterm 包及 CSS 子路径的 alwaysBundle 规则，构建产物已确认 JS/CSS 内联。
- 客户端补齐暂停后的显式重连、终态和退出码保留、旧 lease generation 回放拒绝、迟到 acquire/release 回复保护，以及输入 RPC 串行发送与失效队列取消。PTY source 专项 18 项通过。
- 本机重新运行 PTY/Remote/lifecycle 专项 12 个文件、97 项通过，npm run typecheck 与 git diff --check 通过。
- 生产源码最大 370 行，测试文件最大 496 行。最终 Box 复验通过并确认 dist 无漂移。Desktop cycle 1 已执行并因详情槽空白失败，修复后待重新入 FIFO。
- 当前主线合并候选源码检查：`src/runtime.ts` 363 行，`src/runtime/pty-pool.ts` 377 行，`test/pty-pool.test.ts` 438 行，均符合文件长度上限。
- 合并候选 913b972 以主线生成文件为基础。main2 构建更新了四个受跟踪文件，已通过 Box read_file 取回压缩差异，在独立临时目录应用并核对四份 SHA-256 后提交。
- 主线同步后的真实 Remote 注入测试同时调用 panel、task 和 PTY 的 `list`，验证三个 namespace 均在声明的 Cordis scope 中。PTY pool lifecycle 专项 22 项通过，包含暂停、暂停后过期/失效升级、取消输入请求和 runtime dispose。
- 本机单跑 `test/runtime.test.ts:128` 时，TimeoutError 用例超过 Vitest 的 5 秒限制。测试文件和列表实现来自主线。main2 两轮完整测试中该文件均为 9/9（914 ms 和 927 ms），本机超时原因仍未确定。

### 同步主线前的 main2 产物验证

- 修复后最终源码输入为远端分支 `1ed7a15df72eb5e5f0618cb915dc3320d35ae990`。main2 再次执行 npm ci、PTY 专项 14 个文件 122 项、全量 npm test 18 个文件 150 项、npm run typecheck 和 npm run build，全部退出 0。
- dist/client.js 为 729352 字节，包含 xterm JS 与 CSS，`require/from/import @xterm/*` 外部引用检查为 0。
- 四个受跟踪 dist 文件通过 Box read_file 分片取回。压缩归档及各文件 SHA-256 均已在本机核对，git diff --check 通过。
- build 后 `git diff --exit-code HEAD -- dist` 通过，四个文件 SHA-256 与已提交产物一致。验证日志保留于 main2 `/home/user/evidence/issue-6-8a0c6e8b/final-1ed7a15/`。

| 产物 | SHA-256 |
| --- | --- |
| dist/index.js | 0c6d999f386fcb555373310238893ac953d62ff2cc3ced5194815a891ace98c2 |
| dist/index.d.ts | 095b64d47f204c84278a93809099324b7d191acf7277149bdce42023c9e9af55 |
| dist/client.js | 87f4f48c292f07986f186e2551de8170919c09cef280d9eb53b6892d55bc06cc |
| dist/client.d.ts | c91e90486e0cb34d27fb7c5e3d53dc6744e5fe7161fff6361209f9e2a380b47e |

### 主线同步后的 main2 复验

在 main2 的 `/workspace/e2b/6-8a0c6e8b` 从 GitHub fetch 专属分支，按 FETCH_HEAD 检出并确认主线 e877877 为祖先。环境为 Node v24.21.0、npm 11.19.0。各轮使用独立的 DSH_HOME。

| 检查 | 合并候选 913b972 | 产物提交 6133b05 |
| --- | --- | --- |
| npm ci | 通过 | 通过 |
| PTY、面板、后台任务与沙箱选择专项 | 19 文件，159/159 | 19 文件，159/159 |
| npm test | 28 文件，237/237 | 28 文件，237/237 |
| npm run typecheck、npm run build | 均通过 | 均通过 |
| git diff --exit-code HEAD -- dist | 退出 1，四份产物更新 | 退出 0，工作树干净 |

Host 与 Client 的 JS 均包含 panel、tasks、pty 三个 Remote 服务。客户端包含 xterm JS 和 CSS，外部 @xterm 导入计数为 0。最终构建、本机取回文件与已提交产物的 SHA-256 一致。

| 产物 | 字节数 | SHA-256 |
| --- | ---: | --- |
| dist/client.d.ts | 3505 | 7ac0bb1034c36d982d2d85d2b73bd9b79240d0342339fb302636948b22c1c48c |
| dist/client.js | 773099 | a8cfa9f8dd18589f5638592a368a53ce1b5a7441cd62382d08a79669592ad0bd |
| dist/index.d.ts | 21496 | 4f26b03a2bc25e713588a211458c7210119f0efb7669fb44647303a51034cf68 |
| dist/index.js | 1328674 | 255b57ca08ca84e2f965b1b961a7564d61380af7ec2df20cad72b1e090611127 |

- [合并候选](https://github.com/admintertar/dsh-e2b-sandbox/commit/913b97273fa1767e07b615714b2fccc16fb5f181) 的日志位于 main2 `/home/user/evidence/issue-6-8a0c6e8b/sync-913b972/`。
- [产物提交](https://github.com/admintertar/dsh-e2b-sandbox/commit/6133b05c8f58cd96c532f1eb90bdfc7f31826e3f) 的日志位于 main2 `/home/user/evidence/issue-6-8a0c6e8b/final-6133b05/`。run.log 记录命令和退出码，target.log、full.log、types.log、build.log、drift.log、hashes.json 和 cleanup.log 记录检查结果。
- 两轮进程均已结束，任务目录和独立 DSH_HOME 无残留进程。释放后 sandbox.py status 与 #15 均显示 main2 空闲。

### 逐项目标当前结论

| 目标 | 结论 | 已有证据 | 待验收内容 |
| --- | --- | --- | --- |
| 1 多 PTY 与终端交互 | 未验证 | provider/core/wire/surface 专项通过，xterm 已内联。Desktop cycle 1 因详情槽空白未进入终端 | Desktop 多标签、中文/粘贴/ANSI/Ctrl+C/resize、超过 60 秒真实交互 |
| 2 断线与身份恢复 | 未验证 | 同 PID 连接、身份拒绝与客户端重连专项通过，证据来自伪 SDK/本地 harness | 真实断线后目录和交互程序状态、凭据撤销与过期反馈 |
| 3 独占输入租约 | 未验证 | 第二写入者拒绝、代际、迟到 acquire/release/send、串行字节与只读取消专项通过，证据来自伪 Remote/内存状态 | Desktop 接管/交还、只读观察、关闭页面保留 PTY |
| 4 生命周期清理 | 未验证 | 新增 PtyPool invalidateResource/invalidateSession/dispose、paused → expired/invalid 断言通过，runtime/panel 回归仍主要验证 sandbox/selection 元数据 | 真实暂停/恢复及切换后旧连接失效、真实凭据撤销后的 PTY 输入拒绝 |
| 5 Remote 与 UI | 未通过（cycle 1） | 真实 Session Panel 活动行可见，详情槽因未声明 Remote 依赖为空。修复后需重新 Desktop 验收 | Desktop 状态可见性、PTY tabs、故障反馈与真实 Remote 传输 |
| 6 模块边界与兼容 | 通过 | 生产最大 377 行、测试最大 496 行。两个 Remote 注入槽与 Host 单次注册已回归，main2 全量 237 项、typecheck/build 和产物一致性通过 | 真实交互见目标 1–5 |

### 早期装饰器 SyntaxError 证据

- 当前保留的 Box 专项和全量测试日志都是通过结果。没有找到首轮 SyntaxError 错误输出，因此无法从证据确认用户指出的三个 SyntaxError 各自对应哪个测试文件和行号。
- Git 历史可核实当时 `decorators.ts:9` 的转换器只匹配 `panel-remote.ts`，没有处理新加入的 `pty-remote.ts`。该模块首个 `@Remote` 位于 `src/pty-remote.ts:34`。直接测试导入点为 `test/pty-remote.test.ts:10`。
- `test/runtime.test.ts:6`、`test/panel-lifecycle.test.ts:6` 与 `test/credential-refs.test.ts:3` 通过 `src/index.ts` 间接加载 `pty-remote.ts`。它们是可能受同一 decorator transform 缺口影响的导入入口，现有日志没有证明它们就是那三个报错测试。
- 该根因已通过让 `decorators.ts` 同时转换 `pty-remote.ts` 修复；当前上述 4 个 Remote/runtime/lifecycle/credential 套件及 17 个文件全量测试均通过。
- Desktop cycle 1 已失败并释放，公开证据为 [验收失败评论](https://github.com/admintertar/dsh-e2b-sandbox/issues/6#issuecomment-7882388739)。测试会话创建的 sandbox 只记录脱敏 ID `sbx-68fa…a1915`，未在本轮发送销毁命令，下一轮 Desktop 先核实已过期或销毁，仍存活时只清理这一只。

## 交接结论

- Box 复验通过的代码与产物提交  6133b05c8f58cd96c532f1eb90bdfc7f31826e3f
- 远端分支  codex/issue-6-8a0c6e8b
- Draft PR  Box 全量复验和之后的 Desktop 真实验收通过后交接
- Box 资源  main2 已释放并回读空闲
- 测试和构建结果  主线同步后本机专项 159 项与 typecheck、diff-check 通过。独立运行 runtime 出现一次 TimeoutError 用例超时。main2 两次 npm ci、专项 159 项、全量 237 项、typecheck 和 build 全部通过，最终 dist 无漂移。
- 需求矩阵结论  目标 1–4 的桌面交互未验证，目标 5 首轮未通过且修复后待复验，目标 6 通过。
- Desktop 第二轮因六项目标被登记成单项而以 inconclusive 结案。[第二轮记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/6#issuecomment-7884274037)
- 未验证项和下一步  保留 FIFO 第三轮 v8a0c6e8br3，调度复核分支版本并唤醒后，按真实换行传入六项目标，回读确认条数。取得 Desktop 后先通过 DSH Agent 核实 sbx-68fa…a1915 的状态，若仍存活只清理本任务创建的该实例，再检查多 PTY、中文输入、粘贴、ANSI、Ctrl+C、resize、超过 60 秒、断线恢复、接管、交还与状态反馈。
