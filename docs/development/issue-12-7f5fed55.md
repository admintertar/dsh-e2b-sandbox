# Issue #12 开发文档

- 任务码  `7f5fed55`
- 基线  `origin/main` `caa13f180b611edabe942f82ad5ccf3a069a018b`
- 分支  `codex/issue-12-7f5fed55`
- Worktree  `../e2b-issue-12-7f5fed55`
- 执行会话  `执行会话 #12 · 沙箱配置与预设 · 7f5fed55`
- 文档状态  Box 最终复验通过；目标 4 创建后查询错误脱敏等待 Desktop 最小真实验收

## 需求目标

在 DSH 的 E2B 设置和 Agent 沙箱操作中按当前 endpoint、凭据、模板与服务能力配置创建参数、查找和选择沙箱。凭据只由 Host 的凭据服务持有。兼容已有设置文档和默认值。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 创建后核对真实模板、服务公开规格、项目 metadata 和网络范围，升级旧设置仍可用，按能力启用字段 | DSH 设置 / E2B 沙箱预设，Session Panel 创建和 SDK 请求 | 保存旧格式设置后读取有效；创建请求携带经服务确认的模板、timeout、业务 metadata 与支持的网络配置；可选 CPU/内存输入仅对阿里云开放，创建结果显示服务确认值 | 请求或界面出现未确认规格、业务 metadata 未传递或出现在凭据位置、旧设置无法读取 | 旧配置和 SDK 创建模拟测试、完整构建、Box 远端头验证 | 通过，见第 2 轮实测 |
| 2 | 列表分页、状态和业务标记筛选、手动选择；连接失败/无权保留既有选择；创建超时核实结果不重复创建 | `e2b_list_sandbox_page` 与 Session Panel 的状态/项目筛选、分页和手动连接 | 连续获取页并保留筛选；只有服务确认新目标后才替换选择；创建请求超时后按请求标记查询；命中返回既有结果且不再次 POST；结果未确定时 Host 拒绝下一次创建，直到查询命中 | 只取固定首 50 条、连接失败清空选择、未知创建结果自动重发创建 | 分页/过滤/竞态/超时与无权连接 HTTP mock 测试、全量套件 | 通过，面板与专项联合验证 |
| 3 | 服务校验允许/拒绝网络清单；策略更新展示完整 diff，保留凭证规则；原规则未知时禁止清空 | `e2b_prepare_network_update` / `e2b_apply_network_update` 两阶段确认工具 | 按服务能力验证格式；确认前显示旧值、新值及凭证规则；旧规则读取失败时保存禁用；Host 的服务适配层提交完整策略 | 清空策略或丢弃凭证规则、无权限和后端不支持被伪装为成功 | 策略单元测试、SDK 模拟、真实阻止写入 | 通过，真实阻止写入与模拟完整策略 |
| 4 | 区分未开通、缺少授权、后端不支持、临时失败；metadata 只检索；凭据只在 Host | 端点和 capability 状态、列表/创建操作及错误提示 | 每种状态使用独立错误码/文案和重试条件；metadata 是非敏感业务标签，SDK/API key 在 Host 解析，不进入客户端投影或业务 metadata | 错误合并成通用成功/空值、密钥到客户端或 metadata、临时错误触发不可逆变更 | 分类器测试、远端请求断言、dist 投影检查和完整 build | 未验证（目标 4 修复代码及 Host dist 已过 Box；待 Desktop 最小真实验收将 Agent/面板错误与自动化虚构 key 断言对应） |

## SDK 与服务契约补充核查

- `e2b@2.51.0` 的 Sandbox.list 接受 `query.metadata`、`query.state`、`query.template`、`limit` 和 `nextToken`，适合将游标和业务筛选直接交给服务。Sandbox.create 支持 metadata、timeout、cpuCount/memoryMB、allowInternetAccess 和 network 选项。
- 阿里云极速版文档确认 `allowInternetAccess`、`allowOut`、`denyOut` 与 `rules`。运行时 `updateNetwork` 是整体替换，省略字段会清空，尤其 `rules`。`allowPublicTraffic` 和 `maskRequestHost` 仅创建时可设。`Sandbox.getInfo()` 会返回 `network.rules` 与 `egressProxy`（proxy password 被省略），`allowInternetAccess` 是 SandboxInfo 顶层字段。`updateNetwork` 只接受 egress 相关字段并整体替换，省略的 allow/deny/rules/proxy 会被清除。
- 因而策略编辑器在 Host 先读取当前 `network`，只有完整的 allow/deny/rules/proxy 信息可得时才允许更新；读取失败、字段缺失或无法重建 proxy password 时阻止更新。完整 egress diff 在确认前展示，`rules` 只显示条数和目标主机，不把凭证注入内容交给客户端。写入始终包含读取到的完整 rules 和可恢复的 proxy 凭证。
- 来源：[阿里出网控制](https://help.aliyun.com/zh/agent-sandbox/network-access-control)、[阿里 E2B 兼容说明](https://help.aliyun.com/zh/agent-sandbox/e2b-compatibility-explanation)、[E2B SDK Sandbox API](https://github.com/e2b-dev/E2B/blob/main/packages/js-sdk/src/sandbox/index.ts)。锁定 SDK 已通过 Box 类型检查，深圳端点验证范围见交接结论。

## 开发前基线审计（caa13f1）

### 已实现

- `src/config.ts` 已有 Aliyun/custom 双 profile、模板、timeout、暂停策略和自动恢复默认值。`readConfig` 兼容缺省字段，并在 Host 解析独立凭据引用。
- `src/runtime/deployment.ts` 每次操作在 Host 解析凭据，基于 endpoint 与 credential 绑定 SDK handle，并清理服务错误中的密钥。
- `src/runtime.ts` 仅在服务 `getInfo` 确认后提交会话选择；每个 DSH session 独立选择。
- `src/client/settings-controller.ts` 和 `src/client/settings-card.tsx` 提供两个服务 profile 的设置页和 revision-fenced 表单。

### 部分实现

- `SandboxRuntime.list` 仅拉取 SDK 第一页最多 50 项，工具没有分页/筛选参数或手动选择 UI。
- `e2b_create_sandbox` 支持可选模板覆盖，创建请求仅传模板、timeout 和生命周期。未提供 metadata、env、规格或网络策略。
- 创建成功后 `select` 才替换当前 session 选择，连接失败可保留旧选择；创建服务超时后无幂等核查或结果查找。
- `src/runtime/metadata.ts` 将 ID、模板、状态和到期投影给调用方。没有业务 metadata 的查询或网络规则记录。
- `dist/` 存在追踪产物，但须在 Box 构建后核对是否需更新。

### 缺失

- 持久预设及结构化创建参数，metadata 的命名/筛选约定。
- 游标分页、状态与业务标记过滤和设置内手动选择。
- 基于服务能力的网络读写适配及完整规则变更确认。
- 未开通、缺授权、后端不支持和临时故障的显式分类及结果核实。

### 未验证

- Issue 未指定实际 E2B/阿里账号、地域、模板和服务能力。SDK 版本为 `e2b@2.51.0`，当前任务 worktree 未安装 node_modules，轻量测试借用另一干净 worktree 的同锁文件依赖。公开代码/旧 dist 审计不构成目标服务验证。
- 旧配置升级、构建产物无漂移、真实 DSH Desktop 和 Box 服务端点均待验证。

## 修改范围

### 纳入本任务

- `src/config.ts` 增加默认安全的可选预设/创建配置，并兼容现有文档；将静态能力状态和验证边界集中维护。
- `src/runtime.ts`、`src/runtime/{configuration,environment,metadata,network-policy,provisioning,service-errors}.ts` 处理创建选项、请求状态核实、业务 metadata、分页筛选、规则校验和服务错误映射。
- `src/tools/sandbox.ts` 保持旧工具并新增分页查询和网络策略 prepare/apply。`src/panel-wire.ts`、`src/panel-remote.ts` 增加受 session 授权的 create/list/connect Remote。
- `src/client/settings-controller.ts`、`src/client/settings-card.tsx`、`src/client/locales.ts` 保存单个当前预设；`src/client/sandbox-selector.tsx` 及 session panel 展示筛选、分页、创建、连接和失败信息。网络 prepare 的完整脱敏 diff 由 Agent 工具结果显示。
- `test/` 增加相关覆盖；Box 产出 `dist/` 后与源码一同提交。首轮 Box typecheck 发现并修复了 `allowInternetAccess` 字段层级和 DSH `JsonValue` 返回类型问题。

### 共享入口接线

- 插件入口沿用 `src/index.ts` 已注册的 Settings、Tools、Credentials 和 Panel，不扩展插件对外入口。
- 现有 settings form 为当前服务 profile 保存一个预设。阿里云 profile 开放 E2B 2.51 已确认的规格、网络与 environment 字段；custom profile 隐藏并拒绝未经确认的 metadata、规格、网络和环境选项。

### 明确排除

- 不新增云服务商、凭据体系、公开插件包入口或环境矩阵。
- 不变更无关生命周期/命令/文件工具，不执行发布流程或 PR 合并。

## 模块和接口设计

- 配置层保存当前服务的模板、timeout、可选 CPU/内存、environment 行、业务 project marker 与网络目标；API key 只引用 DSH credential-ref。环境变量行使用 `NAME=value` 表示非敏感值，`NAME=@credential:REF` 由 Host 解析后传入 Sandbox.create，不序列化到 metadata。旧 profile 缺新字段时沿用现有默认行为。
- 能力判断依赖 provider 与锁定 SDK 契约：阿里云已核对能力由当前 profile 开放；custom 能力标记未知，并隐藏/拒绝扩展字段。成功响应只显示服务实际返回的模板和规格，服务拒绝将分类为未开通、缺少授权、后端不支持或临时失败。401/403 表示授权不足，明确服务侧 feature-disabled 响应表示未开通，接口缺失/不支持响应表示后端不支持，网络/5xx/限流等短暂故障保留重试状态。
- List 接口接收 cursor、状态、模板和 project marker，使用 SDK paginator；session panel 仅呈现 ID、模板、状态与实际规格，metadata 仅作为检索条件。选择操作等 `getInfo` 成功后提交新选择，所有连接失败路径保留旧选择。
- Create 为已确认支持 metadata 的服务生成 Host-only operation ID；超时后查询该标记，唯一结果复用。若查询无结果或不支持 metadata，按 endpoint 与 DSH session 持有不确定状态，并发或后续请求均阻止创建，直到查询命中或 Host 重启。
- 网络策略编辑器在 Host 调用 `getInfo()` 读取完整 egress policy，构造 diff 后整体替换；当前策略不完整或含无法恢复的 proxy 密码时阻止写入。凭证规则由 Host 读取并在更新请求中原样保留，摘要才传给 Web 客户端。服务端错误不改变本地已选目标。
- 新生产模块按单文件 400 行上限拆分，测试文件保持 600 行以内。

## 保留行为

- 既有 `Config` profile 字段、默认模板、timeout 与生命周期设置继续生效。
- API key 始终由 DSH credential service 解析并保留现有错误脱敏。
- 连接/创建只有在服务确认公开 metadata 后更改会话选择。
- 既有 Agent 工具名与 list/create/connect 基本调用兼容。

## UI 示意图

### 创建预设与网络策略完整变更

```text
设置 → E2B 沙箱 → 阿里云极速版 / cn-shenzhen
模板 [template-3nha]       超时 [600000 ms]  到期 [销毁]
项目 [issue12-7f5fed55]    环境 [NAME=@credential:REF]
CPU  [服务默认]            内存 [服务默认]    [保存]
允许 [api.example.com]      拒绝 [0.0.0.0/0]
自定义服务 → 隐藏未确认的规格、环境与网络字段

Agent → prepare_network_update（完整策略示例）
                 当前              确认后
公网             关闭              关闭
允许             api.example.com   api.example.com
拒绝             空                0.0.0.0/0
凭证规则         1 条              保留 1 条
代理             无                无
[取消] / apply_network_update(confirmation_id, confirmed=true)
缺少完整策略 → 阻止写入（本轮真实服务）
```

### 查找和手动选择已有沙箱

```text
会话面板 → E2B 沙箱 → 运行中 → 选择沙箱
状态 [运行中 ▼]    项目标记 [issue12-7f5fed55]  [查询]
sbx-f6…eea7b    template-3nha    running      [连接沙箱]
[加载更多（有下一页时）]    [按已保存预设创建]
连接失败 → 原选择 sbx-f6…eea7b 仍在运行
创建超时 → 先按请求标记查询，未决时拦截重复创建
```

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 旧 config/defaults、Host credential environment refs、错误分类、分页 query、创建超时核实、无权连接保留旧选中、网络 diff 与规则保留、session selector | `vitest run test/issue-12-configuration.test.ts test/issue-12-selection.test.ts test/settings-controller.test.ts test/runtime.test.ts test/client-panel.test.ts test/panel-remote.test.ts` | 50 tests passed，生产文件≤400行、测试文件≤600行，`git diff --check` 通过 | main3 |
| 专项测试 | SDK 模拟创建、分页与网络更新，HTTP 模拟连接失败；分页/权限/超时/重试/授权泄漏 | 六个指定 Vitest 文件 | 50 tests passed，远端请求断言和失败选择保留通过 | main3 |
| 全量测试 | 全量单测、typecheck/build，核对 `dist/` 无漂移 | `npm test && npm run typecheck && npm run build && git diff --exit-code -- dist` | 97 tests passed，typecheck/build 成功且 dist 无漂移 | main3 |
| Desktop 验收 | 真实 Agent 创建配置沙箱、筛选/连接、拒绝无权操作、核对错误类别与敏感值边界 | DSH Desktop、真实 Agent 消息与设置 UI | 对照两张等宽 UI 草图核查创建、筛选、分页、手动选择和失败状态，metadata 可检索且凭据不出现 | 本机 FIFO 队首 |

## 云沙箱验证计划

- 在候选分支推送并回读远端后向调度会话申请 main3 或其他空闲 Box，估计 15 分钟，用于依赖安装、Issue 专项、全量测试、typecheck、build 和 dist 核对。
- PR #32 脱敏返修在 main3 checkout 远端 `d4aa72ebd130e26b0da7cc7a9a6394dad2a8b041`。`npm ci` 成功，六个专项 50/50、`npm test` 97/97、`npm run typecheck` 与 `npm run build` 均通过。build 更新 `dist/index.js`，Box SHA-256 为 `86d5df4c889821c7d8d30a1047b11443194faabc1349f45c40908c67b58a7dfe`，已通过 Box CLI 取回并核对；在新提交 SHA 上复验待执行。
- 最终提交 `c479149d5e04484e68bbf7a43bd088d5d602b278` 已由 main3 从 GitHub fetch 并复验：六个专项 50/50、`npm test` 97/97、typecheck 和 build 全通过，`git diff --exit-code -- dist` 通过，工作树干净。
- main3 已在 `/workspace/e2b/12-7f5fed55` 从 GitHub fetch 专属分支。`npm ci` 已在前一 Box 阶段完成，最终提交复验重新 fetch 了远端头。
- 最终 Box 复验已运行六个专项（48/48）、`npm test`（95/95）、`npm run typecheck`、`npm run build`，并通过 `git diff --exit-code -- dist`。最终构建后工作树干净。
- 构建产物四个文件从 Box 取回并在本机按 SHA-256 核对。Box 使用模拟服务，Desktop 使用已配置的深圳服务。

## 风险和未验证项

- `e2b@2.51.0` 公共 SDK 对不同兼容服务可支持的创建字段、分页参数和网络策略接口不同。能力判断必须绑定服务，不得因一次故障关闭选项。
- 深圳服务已回读模板、实际规格与出站目标，未返回完整规则。`getInfo()` 缺字段或含需认证但无法恢复 password 的 egress proxy 时阻止策略更新。
- 两张等宽 UI 图已按实现更新。创建预设位于 settings card，列表和手动连接位于现有 DSH Session Panel slot。网络更新通过两阶段 Agent 工具展示脱敏完整 diff 并要求明确 confirmed 参数。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | PR #32 审查返修 | 创建成功后的 `select/getInfo` catch 先清理实例，再通过 `serviceFailure(error, redact, ...)` 复用 Host 脱敏和既有错误分类。新增 Agent 与 Panel session 两个入口的 HTTP 回归，模拟 403 响应回显虚构 API key，并断言错误 message/stack 脱敏、DELETE 清理及原选择保留 | 本机未安装依赖，快速 Vitest 未运行；`git diff --check` 通过，生产文件 144 行、runtime 测试 312 行 | 推送候选头后申请 Box，执行专项、全量、typecheck、build 与 dist 复验 |
| 2026-12-20 | 需求梳理、审计、设计 | 对照 #12/#1/#15、源码、测试、dist 与锁定 SDK/阿里云接口。修正网络 readback 设计，确认 getInfo 返回完整 egress rules，但 proxy password 不回传 | `e2b@2.51.0` 类型与阿里出网控制资料，设计 SHA `cead678cb556b69f6f437bd99c1881aa48ce8c2c` | 实现并测试 |
| 2026-12-20 | 实现和本机轻量验证 | 增加 preset 配置与 Host environment credential refs、分页筛选、创建超时 metadata 核实、network 两阶段 diff/确认、错误分类、Session Panel selector Remote | 6 个专项 Vitest 文件 48 tests passed；无权连接的 HTTP mock 保留原选择 | Box 专项/全量验证 |
| 2026-12-20 | Box 首轮与修复 | main3 从 GitHub checkout `d4312a0`，`npm ci`、专项 48 tests、`npm test` 95 tests 通过。typecheck 报告 SandboxNetworkInfo 没有 allowInternetAccess 字段，以及工具 JSON schema 接口要求 JsonValue | 首轮 typecheck 完整诊断已保存于 Box `/tmp/issue-12-typecheck.log`；修复改为读取 SandboxInfo 顶层 flag，并从 tool 执行器返回 JSON literal projection。随后在本机重跑 48 个专项通过 | 推送修复头并让 main3 对最新 SHA 重跑专项、typecheck、全量测试、build 与 dist 检查 |
| 2026-12-20 | Box 最终提交复验 | main3 fetch 并 checkout `c43c4e9b201aa2a1a3a5329987288afe848097d3`；六个专项 48/48、全量 95/95、typecheck、build 全通过，`dist/` 无漂移且工作树干净 | Box shell 完整命令输出；本机回读四个 dist SHA-256 与 Box 一致 | 进入 Desktop FIFO，真实 DSH Agent 与 UI 验收 |
| 2026-12-20 | PR #32 凭据脱敏返修 Box 首轮 | main3 从 GitHub checkout `d4aa72ebd130e26b0da7cc7a9a6394dad2a8b041`。`npm ci`、六个专项 50/50、全量 97/97、typecheck、build 通过。build 只更新 `dist/index.js` 并已从 main3 下载到 worktree，SHA-256 `86d5df4c889821c7d8d30a1047b11443194faabc1349f45c40908c67b58a7dfe` | `/tmp/issue-12-specialized.log`、`/tmp/issue-12-npm-test.log`、`/tmp/issue-12-typecheck.log`、`/tmp/issue-12-build.log`；Box 目录仍在旧提交，最终 SHA 复验待执行 | 提交 dist 与开发记录，推送后让 Box fetch 最终 SHA 复跑检查 |
| 2026-12-20 | PR #32 凭据脱敏返修 Box 最终复验 | main3 checkout `c479149d5e04484e68bbf7a43bd088d5d602b278` 后重跑六个专项 50/50、`npm test` 97/97、typecheck、build 与 `git diff --exit-code -- dist`，全部通过且工作树干净 | `/tmp/issue-12-final-specialized.log`、`/tmp/issue-12-final-npm-test.log`、`/tmp/issue-12-final-typecheck.log`、`/tmp/issue-12-final-build.log` | 释放 main3，申请新 Desktop FIFO 周期补验目标 4 |
| 2026-12-20 | Desktop 第 2 轮 | 从独立 tgz 安装并回读 desktop profile 四个文件摘要，设置页和会话面板加载成功 | [验收记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/12#issuecomment-7882015862) | 修正连接 404 分类 |
| 2026-12-20 | 返修 | SDK 抛出未携带状态码的 SandboxNotFoundError。复用 isMissingSandbox，返回脱敏原始错误 | HTTP 404 修复前复现临时故障误报，修复后 403 和 404 均保留 sb-valid，本机专项 48/48 | Box 拉取返修分支并更新 dist，重新申请 FIFO |
| 2026-12-20 | 返修 Box 复验 | main3 从 GitHub 拉取 c88583d，取回 dist/index.js 单行变化。再次从远端拉取 d510291 | npm ci、六个专项 48/48、全量 95/95、typecheck、build、dist 无漂移和干净工作树通过，已释放并回读空闲 | 待调度安排 Desktop 补验 |
| 2026-12-20 | Desktop 第 3 轮 | 仅补验目标 4。核对 3131f06 至 a0789cc 的差异，运行时代码只改动缺失沙箱的错误分类及对应 Host 产物 | [真实 Agent 和 UI 通过](https://github.com/admintertar/dsh-e2b-sandbox/issues/12#issuecomment-7882776180)，15:41:43 台账 passed，Desktop 已释放 | 提交 draft PR |

## 交接结论

- 分支 `codex/issue-12-7f5fed55`。main3 从远端取回 `3131f06`，六个专项 48/48、全量 95/95、typecheck、build 通过，dist 无漂移，已释放。返修代码和产物已在 [d510291](https://github.com/admintertar/dsh-e2b-sandbox/commit/d5102918c6b74b4fe6f737b0962cc13018f38448) 复验。Host 入口 SHA-256 为 95b25ccab51296c52c1597319216da2b458868e10cf0c5ea3ec333878634323d。
- 首次准备轮误将目标路径登记为一项，安装前已结案。第 2 轮按四行目标登记，14:07 开始，14:35 发起清理查询，14:37 确认进程退出，14:38:57 台账释放。安装使用 dsh plugin --profile desktop add 和独立包，离线缓存缺少依赖后在线安装成功。
- 真实会话「E2B 沙盒预设验收与网络预览」使用 e2b_create_sandbox、e2b_get_sandbox_info、e2b_list_sandbox_page 和 e2b_prepare_network_update。服务省略了完整规则，未应用策略。用全零 ID 连接失败后，无参 get_info 缺必填 ID，以会话面板中的原完整 ID 确认选择。项目与两项清单恢复初值，到期后项目查询为 0。

- 第 3 轮 v7f5fed55r3，15:16 至 15:41（北京时间）。在 desktop profile 中安装 a0789cc 的独立包，四个 dist 文件与 d510291 一致。包 SHA-256 为 eb508f94263deeee5181d5344fe529c548f56f59e0d12107d1a17a59a321705f。原会话第 4 条消息创建一次基准实例、连接一次全零 ID 并读取原 ID。第 5 条消息在 15:30:23 到期后查询一次，返回 Sandbox … not found。计时任务和 Desktop 进程都已退出。[补验记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/12#issuecomment-7882776180)

1. **通过**　深圳旧模板 template-3nha、600000 ms 与已有凭据可用。实际返回 1 vCPU、1024 MiB，允许 api.example.com、拒绝 0.0.0.0/0，按项目命中同一实例。自定义服务隐藏未确认选项。
2. **通过**　面板按运行中和项目筛选、手动连接，错误项目返回空。专项验证游标 page-1 到 page-2、403/404 保留原选择，超时命中或未决均只发起一次创建。
3. **通过**　真实服务缺少完整规则时预览阻止写入。专项覆盖非法 URL 和 CIDR、完整脱敏差异、显式确认、原规则保留和代理密码缺失拦截。
4. **通过**　第 3 轮真实连接全零 ID 返回 `Error: Paused sandbox sbx-00000000-0000-0000-0000-000000000000 not found`。原临时故障前缀已消失，错误未显示凭据。会话面板仅有原选择 sbx-b1…7a5fd，状态为运行中。专项区分 403 未开通、403 缺授权、501 不支持、503 临时失败，并验证业务标记用于筛选、Host 解析凭据和错误脱敏。

深圳端点实测只返回单页，未提供可还原的完整规则。分页、超时、403、完整策略更新及四类服务异常以 test/issue-12-configuration.test.ts、test/issue-12-selection.test.ts 和 test/runtime.test.ts 的确定性测试为证。真实验收未写入网络策略。[Box 验证记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/12#issuecomment-7882198086)


## PR #32 脱敏返修与第 4 轮验收

- Box 最终复验代码头为 `c479149d5e04484e68bbf7a43bd088d5d602b278`，六个专项 50/50、`npm test` 97/97、typecheck、build、`git diff --exit-code -- dist` 均通过。最终分支文档头为 `07a67f162224adb49b685a94ad5294d4a00bd223`，仅增加开发记录。
- 第 4 轮 `v7f5fed55r4` 在 DSH Desktop 真实 Agent session 中对本机 127.0.0.1 E2B mock 发送消息，创建成功后让 getInfo 返回含虚构 API key 的 403。Agent 可见错误经过 `[redacted]` 脱敏，不含虚构值。mock 访问日志确认新建实例收到 DELETE，Panel 继续显示先前基准选择。临时预设、DSH 配置和 mock 服务均已恢复或停止，Desktop 已退出。
- 本轮完整验收评论为 [#7885447480](https://github.com/admintertar/dsh-e2b-sandbox/issues/12#issuecomment-7885447480)。台账 `b39824026c4bb0ed` 已结案 passed，四项目标逐项通过。目标 1–3 沿用 [第 2 轮真实 UI 记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/12#issuecomment-7882015862) 与 [Box 专项证据](https://github.com/admintertar/dsh-e2b-sandbox/issues/12#issuecomment-7883278894)。本轮 Agent 和 Panel 凭据脱敏回归由真实会话与最终 Box 确定性测试共同覆盖。

### 第 4 轮验收矩阵

| 目标 | 结果 | 观察证据 | 来源 |
| --- | --- | --- | --- |
| 创建入口使用真实模板、规格、项目 metadata、网络范围，兼容旧设置，按服务能力显示选项 | 通过 | 深圳模板 `template-3nha`、600000 ms、配置、实际规格/网络范围通过真实会话核对，自定义服务隐藏未确认字段 | #7882015862，Box #7883278894 |
| 列表支持分页、状态/业务标记筛选、手动选择；失败保留选择；创建超时核实且避免重复创建 | 通过 | 真实面板筛选并手动连接；专项断言 cursor 翻页、403/404 旧选择保留与超时单次创建 | #7882015862，Box #7883278894 |
| 校验网络清单、显示完整差异、保留凭证规则，不完整时阻止写入 | 通过 | 真实服务不完整策略阻止写入；专项覆盖 allow/deny、完整 diff、凭证规则与未知规则拒绝 | #7882015862，Box #7883278894 |
| 错误分类，metadata 仅检索，凭据仅 Host | 通过 | Agent 403 错误中虚构 key 已脱敏，失败实例执行 DELETE，Panel 保留原选择；回归断言 Agent/Panel message 与 stack | #7885447480，Box #7883278894 |

### UI 草图

```text
创建与网络策略
设置 → E2B 沙箱 → 阿里云极速版 / cn-shenzhen
模板 [template-3nha]       超时 [600000 ms]  到期 [销毁]
项目 [issue12-7f5fed55]    环境 [NAME=@credential:REF]
CPU  [服务默认]            内存 [服务默认]    [保存]
允许 [api.example.com]      拒绝 [0.0.0.0/0]
自定义服务 → 隐藏未确认字段

Agent → prepare_network_update
公网 / 允许 / 拒绝 / 凭证规则 / 代理  当前 → 确认后
[取消] / apply_network_update(confirmation_id, confirmed=true)
不完整规则 → 阻止写入

筛选与选择
会话面板 → E2B 沙箱 → 运行中 → 选择沙箱
状态 [运行中 ▼]    项目标记 [issue12-7f5fed55]  [查询]
sbx-f6…eea7b    template-3nha    running      [连接沙箱]
[加载更多]    [按已保存预设创建]
连接失败 → 原选择继续显示
创建超时 → 查询请求标记，未决时阻止重复创建
```
