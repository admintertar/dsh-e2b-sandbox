# Issue #10 开发文档

- 任务码  `c15de870`
- 初始基线  `origin/main` `caa13f180b611edabe942f82ad5ccf3a069a018b`
- 已同步主线  `origin/main` `e8778778026f90f10ec5cefbb2028f720ad9852a`
- 分支  `codex/issue-10-c15de870`
- Worktree  `/Users/ping/.codex/worktrees/9be9/e2b-issue-10-c15de870`
- 执行会话  `执行会话 #10 · 快照与副本 · c15de870`
- 文档状态  开发中。修复深圳端点快照删除前的 ID 过滤误判，目标 1、3 待补验。

## 需求目标

在当前沙箱更多操作中提供快照保存、分页列表、删除和从快照创建新沙箱。创建前核实源实例处于 running，明确展示快照状态和每个副本结果。快照操作中断原流时恢复订阅或提示重新打开。新副本只在用户明确选择后成为当前会话的沙箱。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 仅对可用运行实例创建快照，并反馈处理中 | Agent 快照工具与会话面板操作状态 | 仅 running 可提交；服务端请求超时不少于 300 秒；操作过程可见；同名、过期、忙碌有分类反馈；超时后刷新列表核实是否已创建 | paused/unknown 可创建，或失败提示误报为成功；请求超时后重复创建且未核实 | Runtime/Box 专项和真实 UI | 未验证 |
| 2 | 从同一快照创建两个不同 ID 的副本 | Agent 副本工具，显式连接副本 | 两个结果分别列状态及 ID；文件和进程状态恢复；两副本后续文件修改互相隔离 | ID 重复、恢复数据缺失、失败时吞掉部分结果 | Box 专项和真实 Agent 会话 | 通过 |
| 3 | 处理流中断、显式切换和确认删除 | Agent 选择操作与会话面板 | 操作后重新订阅面板，无法恢复时明确提示重开；仅用户明确选择副本后更新当前目标；删除确认展示名称及 ID | 自动改变选中目标、丢失面板状态、无对象确认直接删除 | Remote/UI 测试及 Desktop 验收 | 未验证 |

## 当前实现审计

### 已实现

- `src/runtime/lifecycle.ts` 按 connection 和 sandbox ID 串行化生命周期写操作，`src/runtime.ts` 用每会话选择和 selectionId 授权。
- `src/tools/sandbox.ts` 已注册沙箱创建、连接、暂停、恢复等工具。工具执行通过 `src/tools/tracking.ts` 关联当前会话选中目标。
- E2B SDK 锁定 `e2b@2.51.0`。当前 `dist/index.js` 内含 `Sandbox.createSnapshot`、`Sandbox.listSnapshots`、`Sandbox.deleteSnapshot` 和 `Sandbox.fork` 实现，fork 支持 count 且返回逐项实例或 Error。
- `src/panel-wire.ts`、`src/panel-remote.ts`、`src/client/session-panel.ts` 已提供会话面板与受控远程操作模式。

### 部分实现

- SDK 快照与 fork 能力已打包于现有 `dist/index.js`，但没有插件层封装。快照 API、超时选项和服务错误分类需在本地依赖安装后以锁定 SDK 类型核对。
- `src/runtime/lifecycle.ts` 有共用锁，但当前只覆盖 pause、resume、renew、destroy；快照创建及 fork 尚未接入。
- 面板远程接口可传生命周期操作，但目前 action 类型不包含快照操作。

### 缺失

- Agent 工具中没有快照创建、分页列出、删除或从快照创建多个副本入口。
- 面板没有快照列表、创建中、删除确认、副本逐项结果和显式切换 UI。
- 当前没有快照、超时核实、fork 部分成功、流中断或副本选择相关测试。

### 未验证

- 当前 worktree 没有安装 `node_modules`，SDK 声明及实际服务错误映射需在 Box 的 `npm ci` 后检查。
- `dist/` 当前只包含既有插件入口。没有本任务实现，需由最终 Box 构建生成新入口并检查无漂移。
- 阿里云/E2B 快照过期、同名冲突、忙碌状态、长超时后结果可查询性及 fork 文件/进程语义未做真实服务验证。

## 修改范围

### 纳入本任务

- 在 `src/runtime.ts` 及必要的 `src/runtime/` 模块加入受授权的快照和副本操作，沿用 connection、selection 和生命周期锁。
- 在 `src/tools/` 增加面向 Agent 的快照列表、保存、删除和从快照批量创建入口，逐副本回报结果。
- 扩展 `src/panel-wire.ts`、`src/panel-remote.ts` 和客户端面板以承载快照操作状态和显式选择新副本。
- 在 `src/client/locales.ts` 和相关测试覆盖 UI 文案与状态。维护 `dist/` 由 Box 最终构建生成。

### 共享入口接线

- `src/tools.ts` 接入快照工具注册模块。
- `src/index.ts`、`servePanel` 与现有 panel Remote descriptor 保持既有 Host/Client 通信入口，只扩展本 Issue 所需操作。
- 生命周期修改复用 `SandboxLifecycle.acquire`，再次解析当前选择并校验 selectionId，锁冲突回报 busy。不得改变 #2/#5 命令句柄、停止或输出契约。

### 明确排除

- 不改变 #2/#5 命令生命周期和进程工具行为。
- 不默认启用原生 fork，除非锁定 SDK 语义与本目标的快照副本语义经测试确认。
- 不增加服务商矩阵、资源计费或性能研究。

## 模块和接口设计

- Runtime 负责将快照操作限制在当前已授权的 connection 和源 sandbox ID，操作前核实实例状态为 running。快照写入和副本创建在同实例生命周期锁范围内执行。
- 快照列表使用 SDK paginator 逐页读取并投影名称、snapshotId 和服务端可用的保留期限。SDK 未提供字段时省略期限。删除结果核实目标 ID 与用户确认值相同。
- 保存请求采用至少 300 秒的服务请求超时。超时或连接中断后查询快照列表，按名称及可用源标识核实结果，显示“结果待核实”直到用户刷新或服务响应确定状态。重名、过期、忙碌映射为可理解的独立结果。
- 副本创建数量为 2，调用两次 SDK Sandbox.create(snapshotId)，逐项回报成功 ID 或脱敏错误。仅当前会话创建的副本 ID 可由该会话选择，用户点击切换后才走现有 connect/select 路径。
- UI 通过新的面板快照数据及受控 Remote 操作显示保存进度、刷新列表、删除确认和每个副本结果。面板源流中断后重新订阅，失败时提示重新打开面板。

## 保留行为

- Agent 的普通沙箱命令、后台任务和文件工具仍使用当前会话选中的 sandboxId。
- 选择变更仍由现有 Runtime `select` 校验服务端元数据后提交，其他 DSH 会话的选择不受影响。
- 原 lifecycle 锁竞争和远程访问授权规则继续生效。
- 分页和错误显示不暴露 E2B 凭据、内部 SDK 响应或敏感进程环境。

## UI 示意图

### 快照列表与创建进度

```text
┌────────────────────────────────────────────────────────────────────┐
│ 快照与副本 · sbx-a8f32b                              [关闭]        │
│ [保存当前快照] [刷新]                                              │
│                                                                    │
│ 名称                  快照 ID                  状态      操作      │
│ project-ready:v1      snap-7ca1…               可用      [选择]    │
│ build-env:v2          snap-19b4…               可用      [选择]    │
│                                                                    │
│ 保存快照                                                         │
│ 名称 [ project-ready:v2                              ]             │
│ 只允许当前运行中的沙箱。保存期间终端流可能短暂中断。               │
│ [取消] [开始保存]                                                  │
│                                                                    │
│ 保存中…  正在核实结果…  [刷新列表]                                 │
│ 失败：名称冲突 / 快照已过期 / 服务忙，请稍后重试                    │
└────────────────────────────────────────────────────────────────────┘
```

### 从快照创建两个副本并显式切换

```text
┌────────────────────────────────────────────────────────────────────┐
│ 快照 project-ready:v1 · snap-7ca1…                                 │
│ [创建 2 个副本] [删除快照]                                         │
│                                                                    │
│ 副本 A   sbx-new-a     已创建      [切换当前沙箱]                  │
│ 副本 B   sbx-new-b     已创建      [切换当前沙箱]                  │
│                                                                    │
│ 删除确认                                                         │
│ 名称 project-ready:v1                                               │
│ ID   snap-7ca1…                                                    │
│ [取消] [确认删除此快照]                                            │
│                                                                    │
│ 操作导致会话流中断时：正在重连…；无法重连时提示“请重新打开面板”。  │
└────────────────────────────────────────────────────────────────────┘
```

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 两副本不同 ID、逐项部分失败；Runtime、面板回归；typecheck 与 diff whitespace | npx vitest run test/snapshot-copies.test.ts test/runtime.test.ts test/panel-lifecycle.test.ts test/client-panel.test.ts、npm run typecheck、git diff --check | 关键状态与授权边界正确，生产文件 ≤400 行、测试文件 ≤600 行 | 本机，已通过轻量检查 |
| 专项测试 | running gate、锁 busy、名称冲突、分页、300 秒超时参数、超时后列表核实、两个不同 ID、部分成功、选择授权 | Issue #10 专项测试与真实云端 smoke | 每条验收对应结果 | Box |
| 全量测试 | npm ci、npm test、npm run build（包含 typecheck） | 仓库脚本 | 全量通过；取回 dist 后最终 SHA 重跑且无产物漂移 | Box |
| Desktop 验收 | DSH 真实 Agent 会话执行快照保存/两个副本/显式切换并查看面板 | 按 `.agents/skills/issue-orchestrator/scripts/verification.py` FIFO | 实际 UI 状态和显式切换符合本图 | 本机 Desktop FIFO 队首 |

## 云沙箱验证计划

- 等远端专属分支推送后申请空闲 Box，按调度分配的机器别名执行。
- Box 从 GitHub fetch `codex/issue-10-c15de870` 最新头，再 checkout 记录的准确 SHA。源码只能从远端 Git 分支获取。
- 在独立 `/workspace/e2b/10-c15de870` 目录运行 `npm ci`、Issue #10 专项测试、`npm test` 和 `npm run build`。检查类型声明和 `dist/` 更新。
- 若构建更新受版本控制的 `dist/`，经 Box 文件传输取回到本 worktree，提交并推送后由 Box fetch 最终 SHA 重跑测试、构建并核对 `dist/` 无漂移。
- Box 通过且 FIFO 队首可用后再进入本机 Desktop 真实会话验收。验收通过后创建指向 `main` 的 draft PR，不合并。

## 风险和未验证项

- 快照和 fork 的具体 API 能力依赖 E2B 2.51.0 与服务端实现，需先从安装后的类型声明核实。
- 快照请求超时后能否可靠按名称查询取决于服务端索引时延，UI 必须允许刷新并保留待核实状态。
- fork 对运行进程状态的恢复由服务语义决定，必须通过专项及可用真实服务验证；若不恢复需明确列为未验证或失败。
- Desktop FIFO 和 Box 均需按共享看板状态申请，不启动本机 Desktop，不抢占正在执行的验收。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理、现状审计、设计 | 从 caa13f1 建立专属 worktree；确认插件层缺少 SDK 快照 API 接线和面板入口；已推送初版文档、登记执行会话 | Issue #10、#1、#15；SDK 2.51.0 声明 | 完成实现并运行轻量检查 |
| 2026-12-20 | 实现与本机轻量检查 | 增加 Runtime 授权与锁、Agent 工具、Remote、面板快照/副本/删除/显式切换 UI、断流提示；副本专项和 Runtime/面板回归及 typecheck 通过 | snapshot-copies 2/2；Runtime/面板回归 51/51；typecheck 与 diff check 通过 | Box 全量验证 |
| 2026-12-20 | Box 全量验证 | main1 Primary 从 GitHub fetch 分支，npm ci、目标专项、npm test、npm run build 通过；最终 SHA 8182cb2294f6f72718a24c4af83628232e508dbd 重跑测试/build 后 dist 无漂移；构建产物 SHA 与本地核对一致 | npm test 9 文件/83 测试通过；typecheck 通过；Box 没有 DSH_E2B_API_KEY | Desktop FIFO 真实会话/UI 验收；云端快照场景保持未验证 |
| 2026-12-20 | Desktop 真实会话与 UI 验收 | 按 FIFO 运行约 16 分钟并从 Box 通过的 tarball 安装。真实 DSH Agent 创建 running 沙箱、写入标记文件并启动后台进程，保存和列出快照；两个不同 ID 副本分别显式连接后核对文件和进程，修改 A 后 B 保持原值；同名重试返回 HTTP 409 already exists。会话面板显示沙箱运行和操作状态 | snapshotId `69ce9557-b93a-4ed7-ae00-cf58656d628a`；副本 `sbx-e4248be3-1d80-4e55-85dc-1e445c654960` / `sbx-a69b1687-130a-4fec-acf7-259d9a63d9b4`；tarball SHA-256 `1221cf5da2384ada57a034bf49e70e744c78401101d1ec2cb6577a1c76fd9ae3` | 删除确认 UI、真实过期/服务忙、300 秒超时核实及流中断恢复没有完整现场证据；按 inconclusive 收尾 |
| 2026-12-20 | 最新主线同步与冲突修复 | 在原分支合入 `e8778778026f90f10ec5cefbb2028f720ad9852a`，保留 #5 后台任务、沙箱选择器和 Runtime 变更；把快照 UI 接入现有“更多”菜单，并修复 RemoteResult 解包、按当前 session/sandbox/selection 精确删除和 SDK 默认别名匹配测试 | 快速测试 5 文件/37 测试通过；`npm run typecheck` 与 `git diff --check` 通过；生产文件 `src/runtime.ts` 398 行 | 提交并推送同步后的分支，申请 Box 复验 |
| 2026-12-20 | main2 Box 最终代码复验 | main2/apple 从 GitHub fetch 最终代码提交 `1d5b4d9c6603c1af2c600841561aed2c72e231d1`。`npm ci`、快照专项和完整测试通过，`npm run build` 内含 typecheck；生成的 dist 已取回并提交为该代码版本的一部分，Box 对最终远端 SHA 重跑后无产物漂移。main2 已停止任务进程并释放，#15 回读为空闲 | 专项 5 文件/37 测试；完整 20 文件/170 测试；typecheck/build 通过；dist SHA-256 `index.js 898a8dc1…`、`index.d.ts e54d39be…`、`client.js 9ecc86a9…`、`client.d.ts 472216a6…` | 等调度确认 FIFO 队首后执行 Desktop 真实 Agent/UI 检查；Box 未配置真实 E2B 服务验证 |

## Desktop 第 2 轮与资源清理

2026-12-20，Mac 锁屏使第 2 轮在插件加载前耗尽 30 分钟预算。原 FIFO 周期 `vc15de870r2` 已按 inconclusive 结案并释放 Desktop。[第 2 轮验收记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/10#issuecomment-7888303884)

按[首次真实会话记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/10#issuecomment-7881541126)和同次工具结果核对四个 ID。以下证据来自深圳云端接口，查询时间为 2026-12-20 UTC。

| 对象 | 结果 | 查询与回读 |
| --- | --- | --- |
| 快照 `69ce9557-b93a-4ed7-ae00-cf58656d628a` | deleted | 源沙箱与名称 `issue10-c15de870-live` 联合查询命中唯一匹配 ID。按 ID 删除返回 HTTP 204。按名称、名称加源沙箱分别回读均为 HTTP 200 空列表。 |
| 源沙箱 `sbx-c6b2546c-fdf2-489c-90a0-4e1fe768c8af` | not found | 精确 GET 两次均为 HTTP 404 |
| 副本 A `sbx-e4248be3-1d80-4e55-85dc-1e445c654960` | not found | 精确 GET 两次均为 HTTP 404 |
| 副本 B `sbx-a69b1687-130a-4fec-acf7-259d9a63d9b4` | not found | 精确 GET 两次均为 HTTP 404 |

目标 3 有一处待核实的接口差异。删除前，深圳端点用 `name=<快照 ID>` 查询返回 HTTP 200 空列表，同一对象按名称可查。`src/runtime.ts` 的删除前置检查使用前一种过滤方式，可能将存在的快照判为缺失。此次直接调用云端接口清理，插件删除流程仍待实测。

## 2026-12-22 删除修复计划

原分支 ea2be89 的 Runtime 删除前检查把快照 ID 传给 name 过滤器。深圳现场同一对象按 ID 过滤为空，按任务名称及源沙箱可见。[清理回执](https://github.com/admintertar/dsh-e2b-sandbox/issues/10#issuecomment-7889836018)

删除改为读取当前源沙箱的完整分页列表，在本地匹配精确 snapshotId，再核对用户确认的名称。这样保留 ID 一致性，也覆盖无别名、同名不同 ID、分页和过期对象。任一分页请求失败会终止预检，取消不会发起删除，删除后按现有结果回传。

UI 草图

    更多 → 快照与副本 · 源 sbx-a8f32b               [刷新]
    [project/ready:default]    [创建两个副本]    [删除快照]
    确认删除 project/ready:default · snap-7ca1
                                          [取消] [确认删除]
    删除中… → 已删除 / 已过期或不存在 / 结果待核实 [刷新]

本轮增加最小回归测试，证明删除前使用源列表而不是 ID 名称过滤。相关轻量测试 42/42 和 typecheck 通过。Box main2/apple 从 GitHub checkout 最终 SHA 47ad227，专项 42/42、完整 npm test 175/175、build（含 typecheck）通过，dist 无漂移。Desktop 补验仍只覆盖原目标 1 和 3。

## 交接结论

- 本机轻量检查  专项 2/2；Runtime/面板回归 51/51；typecheck 与 diff check 通过
- Box 最终代码复验 SHA  `47ad22798fb8cf306c99245c8fa0f76a18f8d316`（快照专项 6 文件/42 测试，完整 21 文件/175 测试，build/typecheck 通过，dist 无漂移）
- Box 最终产物 SHA-256  `index.js fdfb99831c6975fd9d9f88d09bdb0b52ad1835c7ca4ddbb51f841ccb17c772f6`；`index.d.ts e54d39be712a99de07210372e1e07232a1dfdf5b98d9b6bed68eba70d20325b2`；`client.js 9ecc86a914294cb5c6db1c464abb0e776d339b069b61b1c8b4dfb5537e06abc6`；`client.d.ts 472216a69c0c866fe972640ad013572bbc48b951c032d0ac6b1094fc032dd503`
- 真实云端快照 smoke  `已实测保存、同名冲突、两个副本、文件/进程恢复和隔离；其余服务边界未验证`
- 远端分支  `codex/issue-10-c15de870`
- Draft PR  待真实验收通过后创建
- 测试和构建结果  `main2 已 release 且 #15 回读空闲；Box 专项 42/42、完整 175/175、typecheck/build 通过，dist 无漂移`
- 需求矩阵结论  `1 未验证；2 通过；3 未验证`
- 目标 1 待补真实过期、服务忙及 300 秒超时后的列表核实。目标 2 沿用首次真实 DSH Agent 证据。目标 3 待核对删除确认中的名称与 ID、先取消再确认的结果和真实断流后的重连或重开提示。等待本机解锁及调度安排新 FIFO 周期。
