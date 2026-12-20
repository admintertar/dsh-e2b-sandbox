# Issue #3 开发文档

- 任务码 `85bff044`
- 基线 `origin/main` `2e30be67740d33f797bcce035196c69ed88f82e5`
- 分支 `codex/issue-3-85bff044`
- Worktree 为调度分配的 Issue #3 专属 worktree
- 执行会话 `执行会话 #3 · 复制 CLI 连接命令 · 85bff044`
- 文档状态 本机预合并验收完成，保留未验证项

## 需求目标

从 DSH 会话面板当前沙箱的详情展开本机命令行连接，显示完整 ID、公开 API URL 和 Domain，生成可直接粘贴到 POSIX sh 或 zsh 的连接命令。API Key 由用户在本机配置。阿里云示例说明使用 `@e2b/cli@2.20.0`，连接已有实例后 `exit` 退出本地连接。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | 完整 ID 和当前端点 | 会话面板 → 沙箱详情 → 本机命令行连接 | 阿里云、自定义配置展示完整 ID/API URL/Domain，选择切换后同步 | ID 截断、端点错配或残留旧目标 | Host 快照专项、实际面板观察 | 通过 |
| R2 | 安全命令和凭据边界 | Shell 选择及只读命令文本 | sh/zsh 精确保留空格、单双引号、换行和 shell 元字符，仅投影公开字段 | shell 注入、转义改变参数、泄露凭据 | sh/zsh argv 往返、快照脱敏断言 | 通过 |
| R3 | 复制及降级 | 复制连接命令、全选 | 成功显示反馈，失败或无 Clipboard API 显示错误及完整可全选文本 | 静默失败、命令截断、无法手动复制 | 组件专项、实际 DSH 面板操作 | 未验证 |
| R4 | 目标可连接性 | 详情中的 CLI 区域 | paused 提示先恢复，expired 提示不可连接，缺失信息/未知状态禁用生成与复制，过期截止时间到达立即停止生成 | 对不可用目标提供可执行命令 | 纯函数与组件状态专项、DSH 状态核对 | 未验证 |
| R5 | 真实连接 | Box CLI → Agent 已连接实例 | CLI 读取 Agent 写入文件，退出后实例仍运行 | 连接到新实例或退出后实例销毁 | CLI 版本和操作证据，有环境限制时说明 | 未验证 |
| R6 | 模块边界与契约 | 源码、测试和 dist | 生产文件 ≤400 行、测试 ≤600 行，既有工具、权限及文件行为通过回归 | 超限、契约变化、回归失败 | 行数检查、Box 专项/完整测试/typecheck/build/dist 核对 | 通过 |
| R7 | 可追溯交付 | 本文、Issue 评论、draft PR | 先推送本文再改源码，冻结最终 SHA 经 Box 验证，逐项记录结论 | 证据与 SHA 不一致 | GitHub 不可变链接、Box 结果和 PR | 未验证 |

## 当前实现审计

### 已实现

- `src/client/session-panel.ts` 注册 DSH 原生 activity item content slot，实际详情组件为 `SandboxDetails`。
- `src/client/panel-details.tsx` 展示完整 ID、服务商、地域、模板、状态、剩余时间以及暂停/销毁。
- `src/panel-remote.ts` 通过 session 资源授权并持续复核，`panel-source.ts` 在撤权/断连时清空快照。
- `src/config.ts` 校验 HTTP(S) API URL，拒绝用户密码、query、fragment，Domain 仅主机名。
- `src/runtime.ts` 选择与配置/凭据连接绑定，`selection-store.ts` 保留选择代际、状态更新与到期重试。
- `test/client-panel.test.ts`、`panel-lifecycle.test.ts`、`panel-remote.test.ts` 已覆盖投影、SDK 生命周期、过期清理、授权及旧目标保护。

### 部分实现

- `PanelSandbox` 已有公开 ID、状态与 endAt，尚无 API URL/Domain。增加可选字段以兼容旧快照。
- `dist/client.js`/`index.js` 与声明已跟踪，已有详情和 SDK 打包，无 CLI 功能。需要由本次 Box build 生成产物。

### 缺失

- CLI 命令生成、安全 shell quoting、Shell 选择、复制反馈、错误/手动复制回退及该功能的专项测试。

### 未验证

- 当前分支的真实 DSH UI、云端 CLI 可达性、同 Team 本机凭据及目标实例。
- 全量测试、类型检查、构建和 dist 漂移待 Box，最终 Desktop 验收由调度安排的独立会话负责。

## 修改范围

### 纳入本任务

- 新增 `src/client/cli-command.ts`，负责公开连接信息校验、状态门控、POSIX quoting 和完整命令生成。
- 新增 `src/client/panel-cli.tsx`，负责 Shell 选择、端点显示、只读文本、复制/全选与反馈。
- 新增 CLI 专项测试，必要时在现有运行时测试补公开端点投影断言。
- 更新本文及 Box 生成的 `dist/`。

### 共享入口接线

- `src/panel-types.ts` 新增可选公开 `apiUrl`、`domain`。
- `src/runtime.ts` 的 `select()` 从本次已验证连接的 settings 明确投影两项公开字段。
- `src/client/panel-details.tsx` 挂载 CLI 组件并按当前选择/端点重新挂载，`src/client/locales.ts` 补中英文文案。
- 已向调度报告与 #4 的共享文件接线位置，后续按串行集成安排同步最新 main。

## 模块和接口设计

- 命令模型输入 `PanelSandbox`、当前时间和已支持的 Shell，输出可执行命令或明确的本地化原因。只从 ID/API URL/Domain 三个字符串生成文本。
- POSIX 引用使用单引号包裹参数，将内部单引号拆为安全的单双引号序列。换行保留在引用内。NUL 不能作为 shell argv 表达，显示不可用。命令使用 `--` 结束 CLI 选项，保护以连字符开头的参数。
- 命令显式设置 `E2B_API_URL` 和 `E2B_DOMAIN`，保留用户本机 `E2B_API_KEY` 的独立配置。UI 只提供 POSIX sh 和 zsh。
- 暂停优先提示恢复。服务明确返回 expired/deleted 时不可用。running 的 endAt 超时只能提示到期待确认，未知状态提示等待确认，避免把本地时钟判断当成服务确认。
- 服务确认过期/删除后，现有运行时清空选中项及详情。CLI 跟随清空，不保留过期可执行命令。
- UI 在详情内展开，命令 textarea 只读、等宽、宽度自适应，支持全选和键盘复制。Clipboard API 拒绝/缺失时统一显示可读错误，保留完整文本，不展示底层异常内容。
- 组件复制状态绑定选择代际、目标、端点和可连接性。切换目标或端点后旧成功/失败反馈清除。复制前重新检查时间，阻止到期边缘误复制。
- 无新增 Remote 方法。沿用已有 session 授权快照和撤权清理。

## 保留行为

- 既有工具输入输出、SDK 错误脱敏、会话选择和暂停/销毁结果契约。
- 既有会话权限、凭据更新失效、文件路径/覆盖限制、活动预览白名单。
- 既有过期确认与重试行为、服务确认过期后清空选择行为。

## UI 示意图

```text
E2B 沙箱 → 当前沙箱行 → 展开详情
  ID       sbx-full-current-id
  服务商   阿里云极速版 / 自定义 E2B
  状态     运行中
  [暂停] [销毁]
  ▾ 本机命令行连接
    API URL  https://api.example.test
    Domain   sandbox.example.test
    Shell    [POSIX sh ▾]  / zsh
    ┌────────────────────────────────────────────────────────────┐
    │ export E2B_API_URL='https://api.example.test'                │
    │ export E2B_DOMAIN='sandbox.example.test'                    │
    │ e2b sandbox connect -- 'sbx-full-current-id'                │
    └────────────────────────────────────────────────────────────┘
    本机配置同 Team 的 E2B_API_KEY。exit 后沙箱继续运行。
    阿里云 CLI 示例版本 @e2b/cli@2.20.0
    [复制连接命令] [全选]
    成功 → 已复制连接命令
    失败 → 剪贴板不可用，请全选命令并手动复制。

  已暂停 → 请先恢复沙箱再连接。                 [复制按钮禁用]
  已过期 → 沙箱已过期，无法连接。               [复制按钮禁用]
  预计到期 → 已达预计到期时间，等待确认状态。    [复制按钮禁用]
  未知状态 → 等待确认沙箱状态。                 [复制按钮禁用]
  缺少信息 → 连接信息不完整，请重新连接沙箱。    [复制按钮禁用]
  服务确认过期并清空选择 → 原有详情和 CLI 同步消失
```

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | sh/zsh 字符引用、状态门控、UI 复制分支、端点投影 | 专项 vitest、git diff --check、文件行数 | 参数往返精确、命令无凭据、复制失败可全选、旧快照可用 | 本机已有依赖 |
| 专项测试 | CLI 与面板生命周期/权限回归 | `npx vitest run test/cli-command.test.ts test/panel-cli.test.tsx test/panel-lifecycle.test.ts test/client-panel.test.ts test/panel-remote.test.ts` | 全部通过 | Box |
| 全量测试 | 命令、文件、权限与脱敏 | `npm test` | 全部通过 | Box |
| 静态与构建 | 类型、生产产物与声明 | `npm run typecheck`、`npm run build` | 通过且最终提交 dist 无漂移 | Box |
| 真实 UI | 面板实际入口展开/复制/回退/状态/布局 | 任务隔离 DSH web profile | 真实注册入口可用，记录成功/失败/未验证 | Box |
| CLI 联调 | 读取 Agent 文件，exit 后仍运行 | `@e2b/cli@2.20.0` | 记录版本、目标与脱敏结果 | Box 有可用环境时 |
| Desktop 验收 | 合并后真实 Agent 消息 | 独立验收会话持有 Desktop 名额 | 调度完成主线验证后逐项核对 | 独立本机验收会话 |

## 云沙箱验证计划

- 源码推送并回读完整远端 SHA 后向调度申请一台 Box，预计 15–25 分钟，提供用途、分支、冻结 SHA。
- Box 在独立任务目录从 GitHub fetch 后 checkout 精确 SHA，核对 HEAD、tree 和远端 SHA。执行 `npm ci`、专项、`npm test`、`npm run typecheck`、`npm run build`。
- 取回 Box 生成的 `dist/index.js`、`dist/client.js`、`dist/index.d.ts`、`dist/client.d.ts`，在专属 worktree 提交并推送。
- Box 再 fetch 最终 SHA 重跑专项、全量、类型检查与构建，用 `git diff --exit-code -- dist` 验证无漂移。
- Box 阶段使用隔离 DSH_HOME 和端口。后续按调度 FIFO 在本机 Desktop profile 完成本地预合并验收。
- 取回证据，停止任务服务及进程，释放 Box 并回读空闲。通过后创建面向 main 的 draft PR。

## 风险和未验证项

- 本机 worktree 无 node_modules，可复用同一克隆已有依赖做轻量专项，依赖安装在 Box。
- CLI 版本与 `--` 的兼容性须核对目标版本。需要真实连接时记录可达性及凭据条件，公开材料使用示例域名与虚构 ID。
- 实际端点变更会使当前选择失效，重新连接后生成新端点命令。
- UI 自动化证据与合并后的本机 Desktop 验收分别记录各自结果。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理 | 核对 #1/#3/#15、AGENTS、worktree 和远端基线，登记 goals，完成审计及设计 | main 精确 SHA 见文首，#3 无其他执行认领 | 推送本文及 Issue 认领评论，进入实现 |
| 2026-12-20 | 本机预合并验收 | 对齐 Desktop profile 分支包 SHA，真实详情检查命令、复制成功、全选和 Shell 选择 | `verification.py loaded` 回执；Desktop 当前运行沙箱详情。复制失败、paused/expired/unknown 状态及 CLI 联调保留未验证 | 追加 Issue 结论评论并安全释放 Desktop |

### 本机实现与轻量检查

- 已在详情挂载 `SandboxCli`，将命令生成和交互分置于独立模块。快照端点取自 `select()` 最后复核的连接配置。
- `cli-command.test.ts` 和 `panel-cli.test.tsx` 共 45 项通过，覆盖两种 Shell 的 argv/环境往返、完整 ID/端点、私有字段忽略、旧快照、不可用状态、Clipboard 拒绝/缺失、完整文本全选、复制等待/成功和点击边界过期。
- `runtime.test.ts` 增加公开端点投影、凭据隔离及配置切换后更新端点断言。
- 本机执行 `npx --no-install vitest run test/cli-command.test.ts test/panel-cli.test.tsx test/runtime.test.ts test/client-panel.test.ts`，4 个文件 59 项通过，用时 1.20 秒。
- `git diff --check` 通过，源码和测试行数均在约束内。使用克隆已有依赖的临时链接，提交前移除。本机全量测试、typecheck/build 待 Box。
- R1–R4 的自动化专项已通过，实际 DSH 入口交互和 UI 布局仍未验证。R5 CLI 服务联调、R6 Box 验证及 R7 draft PR 尚待执行。
- UI 专项使用真实组件回调和轻量 hook store，无 DOM 依赖。实际浏览器/原生面板观察单独在 Box 记录。

### Box 首轮验证

- main1 在 `/workspace/e2b/3-85bff044` 从 GitHub fetch 分支并 checkout `810ce73cfbbccc6f646ae54a0cefe46ab57c97a5`。HEAD 和 `origin/codex/issue-3-85bff044` tree 一致，工作树初始干净。
- `npm ci` 通过。npm 报告当前锁定依赖含 2 项 moderate、3 项 high 漏洞。本任务未运行修复或变更锁文件。
- Box 装 zsh 后运行 Issue 专项 59 项通过、完整 `npm test` 98 项通过、`npm run typecheck` 和 `npm run build` 通过。
- Box build 更新四个跟踪产物，均通过压缩 Git 二进制差异取回并已提交。最终分支头 4ca5bbaf4c169bbe9dcb38cf8e8e46cac4ede6c6 上专项 59、全量 98、typecheck、build 全通过，build 后 dist 无漂移检查通过。
- 隔离 DSH profile 的 `dsh web --dump-config` 能识别插件包。仅安装 CLI/preset 的试验 profile 缺少基础 settings/credentials 等 Host 服务，插件无法进入可用状态，未显示详情面板。该 Box 环境无法据此完成实际面板布局、复制反馈和 paused/expired 的 UI 人工观察。组件入口与交互回调自动化专项通过。
- R1–R4、R6 的代码及自动化/构建证据已通过；实际完整 DSH 面板观察未验证，原因是隔离 profile 缺 Host settings/credentials 服务，Box 未配置同 Team 的 E2B API Key，R5 CLI 文件往返无法执行。Desktop 最终验收按调度独立会话安排。main1 已停止任务并释放，#15 回读为空闲。

## 本机 Desktop 预合并验收

- 验收登记 `f241b7694fc525ea`，执行线程 `01a29122-7bd1-70f1-b4c7-494b33116cf5`，测试分支 SHA `ea4eb9e23dcaf55cf8eab4bb751ba96981f38305`。已用 `loaded` 回报实际加载分支与 tarball SHA-256 `ae4e81417ff537773f67280c87076d9115109bec1e7809d894ee7891499abb1e`。
- 首次启动时 Desktop 仍装着旧 tarball，实际 `dist/client.js` SHA-256 与分支不符。重新打包、移除旧包后重装并重启 Desktop，profile 内 `dist/client.js` 与分支文件 SHA-256 均为 `439dd2d200b8b1f6f5ed74701142d509e9ad8c0f1b852e85a66629d2c5b6a71d`。之后在真实会话创建运行中沙箱并进入会话面板 → E2B 沙箱 → 当前沙箱详情。
- 真实面板先显示折叠项“本机命令行连接”。展开后展示完整 ID、当前阿里云 API URL、Domain、POSIX sh/zsh 选择、带单引号参数的完整命令、API Key 本机配置提示、CLI 版本提示、复制按钮和全选按钮。内容在窄侧栏中换行，命令使用等宽文本框并可全选。
- 点击“复制连接命令”显示“已复制连接命令。”，点击“全选”成功选择整段命令，Shell 可切换至 zsh。界面未记录 API Key 或其他凭据。
- 真实 Clipboard 拒绝分支没有在 Desktop 强制触发。Box 专项 `panel-cli.test.tsx` 覆盖 Clipboard API 缺失/拒绝、错误文案和完整文本选择路径。
- 点击真实沙箱的“暂停”返回“操作失败，请稍后重试。”，阿里云函数当前不允许暂停。本机没有构造 expired、unknown 或缺失信息的真实状态。`cli-command` 与 `panel-cli` 专项已覆盖这些禁用提示，但实际 Desktop 状态观察未验证。
- 本轮没有使用 CLI 连接实例或测试 Agent 文件往返。Box 环境未配置同 Team 的 CLI API Key，R5 保持未验证。
- R1、R2、R6 通过；R3、R4、R5、R7 未验证。DSH Desktop 已退出并释放。Issue 保持待验收，PR #28 继续 draft。

## 最新主线同步增量

- 原 PR 分支 `feb7e8517bbde5f61f618e3389e68917a3f9fd2d` 干净，最新主线为 `e8778778026f90f10ec5cefbb2028f720ad9852a`。三方合并预览确认真实内容冲突位于 `src/client/panel-details.tsx`、`src/client/locales.ts`、`dist/client.js` 与 `dist/client.d.ts`。
- 本轮纳入 #12 的服务感知 selector、双配置设置、端点/网络生命周期契约，以及 #5 的 TaskMenu、后台任务面板、命令输出和资源生命周期接线。保留各模块当前行为，仅恢复 CLI 详情组件和公开端点投影的最小交集。
- 冲突策略 `panel-details.tsx` 保留主线生命周期/后台任务详情及其控件，并恢复 `SandboxCli` 在当前沙箱详情中的单处挂载。`locales.ts` 合并两类功能完整 locale key。跟踪的 `dist` 由最终 Box build 生成并核对，不手工拼接打包产物。
- 本轮先执行与合并冲突相关的快速专项和静态检查，推送原分支；随后按调度分配请求 Box 重跑 Issue #3 专项、`npm ci`、`npm test`、typecheck、build 和 dist 无漂移。Desktop 验收仍由后续 FIFO 事件分配。
- 合并接线复核确认详情入口同时保留 #12 selector、续期控件和 #5 TaskMenu，并挂载 `SandboxCli`；CLI 使用选择快照投影的公开 `apiUrl`/`domain`。`src/` 与 `test/` 文件行数、冲突标记和 `git diff --check` 检查通过。本次恢复会话时 worktree 没有 `node_modules`，按本机轻量检查边界未执行 Vitest，待 Box 从远端分支安装依赖后覆盖专项与完整套件。
- 约束保持生产单文件 ≤400 行、测试单文件 ≤600 行，保留完整 Issue #3 shell quoting、复制回退及状态门控契约。

## 交接结论

- Box 最终分支头 4ca5bbaf4c169bbe9dcb38cf8e8e46cac4ede6c6 已完成专项、完整套件、typecheck、build 和 dist 无漂移复验
- 远端分支 `codex/issue-3-85bff044`
- Draft PR 面向 main，创建后填写链接
- Box main1 已复验最终分支头并释放
- 最终分支头测试、构建与 dist 无漂移全部通过
- 需求矩阵结论 R1、R2、R6 通过；R3、R4、R5、R7 未验证。R3 的组件失败分支有 Box 自动化证据，但实际 DSH Clipboard 拒绝状态未触发。R4 的状态门控自动化通过，当前服务不支持暂停且 Desktop 未构造 expired/unknown。R5 未联调。
- 下一步 保持 Issue 待验收及 PR #28 draft，向调度回报本机预合并验收结果和未验证项
