# Issue #11 开发文档

- 任务码  ea648be5
- 基线  origin/main @ 23dd80db918f9462ee0f16ebf4dc624b558d9f76
- 分支  codex/issue-11-ea648be5
- 执行会话  执行会话 #11 · 代码解释器 · ea648be5
- 文档状态  Box 验证通过，等待 FIFO 本机 DSH Desktop 预合并验收

## 需求目标

按 Issue #11 原三项验收条件，为当前会话选中沙箱接入 @e2b/code-interpreter@2.8.0。Agent 提供代码，用户通过工具执行结果卡和“更多 → 代码执行上下文”观察及管理。图表放入 /home/user/workspace，代码上下文 cwd 使用其下按会话隔离的隐藏子目录，预览和下载接入 #8。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | 创建、列出、重启、释放上下文 | Agent 工具与上下文管理 | 第二次读到变量，重启清空，仅影响选中上下文，错误保留上下文 | 变量串用、重启影响其他上下文、错误后丢上下文 | Box 专项覆盖明确上下文复用、重启清空、释放隔离；Desktop 真实 Python 待验证 | 实现和自动化通过，真实后端未验证 |
| R2 | 会话、沙箱、连接隔离 | 当前 DSH 会话选择 | 仅可使用当前会话、连接、沙箱所属上下文，旧 UI 请求失效 | 其他会话或沙箱 ID 可被传入执行 | Box 专项覆盖会话/沙箱，新增连接隔离与同版本选择切换/重连自动化；Desktop 待验证 | 自动化通过，真实消息未验证 |
| R3 | 流式日志、结果与错误 | 真实工具卡和管理面板 | 完成前看到日志，结构化数据与错误分别展示，保留代码/语言/上下文/时长 | 只展示最终文本、错误错归属 | Box 类型检查、全量测试与构建通过；真实工具卡交互待 Desktop | 实现，真实 UI 未验证 |
| R4 | Python 和 JS/TS、模板语言支持 | 创建语言选择与工具结果 | 验证 Python、JS、TS，显示当前模板的已验证/不可用/待检测能力 | 把 SDK 语言枚举当成模板支持承诺 | 自动化语言错误提示通过；Aliyun 目标模板三语言实测待 Desktop | 部分验证，真实语言能力未验证 |
| R5 | 阿里云图表文件 | 代码执行产物与 #8 文件入口 | 工作区保存图表，#8 预览下载可取回同一文件 | 只依赖 results.png/chart、产物不可定位 | Box 自动化验证 PNG 保存；#8 预览下载依赖 #9 → #8 且未接入 | 保存实现通过，预览下载未验证 |
| R6 | 环境/语言错误可操作、命令独立可用 | 工具错误和管理界面 | 提示选择兼容模板、其他语言或普通命令，shell 仍可执行 | 静默回退默认共享上下文、禁用普通命令 | 新错误包含操作提示，普通命令现有回归通过；Desktop shell 操作待验证 | 实现，真实 UI 未验证 |

## 当前实现审计

### 已实现

- src/runtime.ts 与 runtime/deployment.ts 通过 Host 凭据显式连接，按 DSH 会话维护当前沙箱，withSelected 保留暂停唤醒复查。
- src/tools/commands.ts 提供普通命令，保留 exitCode/stdout/stderr。
- panel-remote.ts / panel-wire.ts 已有 session 资源授权、取消和 selectionId 陈旧请求保护，客户端 panel-details.tsx 有沙箱详情和生命周期操作。
- tools/workspace-upload 工作区约定为 /home/user/workspace。

### 部分实现

- 工具活动计时可复用，尚无代码执行记录、分流日志和上下文状态。
- #8 分支已有文件模块，等待 #9 合并与主线验证。当前 main 不含这些模块。

### 缺失

- package.json/package-lock 无代码解释器 SDK，src、test、dist 声明均无 runCode 或上下文管理。
- 缺少独立上下文所属关系、SDK 适配器、代码工具、Remote、UI、专项测试。

### 未验证

- Box 全量测试、build/typecheck、dist 与真实 Desktop 均待验证。
- 2.8.0 SDK 已核对 createCodeContext/listCodeContexts/restartCodeContext/removeCodeContext 和 runCode 的公开签名，后端能力待验证。

## 修改范围

### 纳入本任务

- 新增 src/code-interpreter/，分别负责 SDK 连接/上下文、执行快照、错误和文件产物。
- 新增 src/tools/code-interpreter.ts，创建/列出/重启/释放/运行代码工具。
- 新增独立 wire/Remote 与 src/client/code-* 管理界面、执行卡展示及字典。
- 新增相关专项测试，生产源码每文件最多 400 行，测试最多 600 行。
- package.json/package-lock 锁定 SDK 2.8.0，构建配置将 SDK 打包，支持 DSH 本地文件夹安装。

### 共享入口接线

- runtime.ts 小范围暴露经授权的当前选中项和服务商 SDK 连接信息，由独立模块执行代码操作。
- tools.ts 与 index.ts 注册模块和生命周期清理。
- 客户端注册独立 Remote、工具 renderer 和详情“更多”入口。既有 panel wire 保留现有协议。
- decorators.ts 若新 Remote 文件需要转译，仅扩充指定文件名匹配。

### 依赖边界

- #8 合入并完成主线验证后复用其预览/下载入口，本轮先输出可读取的工作区绝对产物路径与 SDK 元数据。
- #9 → #8 → #11 图表 UI 为依赖顺序。本任务只在指定 worktree 修改和提交。

## 模块和接口设计

- 独立服务接收 sessionId、sandboxId、selectionId、signal 和访问检查，SDK 请求前重新验证当前选择与连接，完成后再次检查后才发布状态。
- Host 保存 SDK Context 原始 ID，创建时使用显式 context。SDK cwd 置于工作区下按 DSH sessionId 的 SHA-256 前缀隔离子目录，列表按该目录过滤，Host 重启后可仅重建当前会话的上下文视图。Agent 图表仍保存于 /home/user/workspace 根目录。
- 同上下文执行、重启和释放串行拒绝 busy，其他上下文各自管理。运行错误保留上下文和执行记录，失败释放保留可重试目标。
- SDK 使用 Host 凭据和现有端点，保持密钥脱敏。凭据、连接变化、会话销毁和插件卸载使旧请求失效，记录不进入普通 panel 活动元数据。
- 独立授权 Remote 支持查询/订阅和创建/重启/释放。Agent 工具负责代码输入。结果卡通过工具调用 ID 显示执行流和最终输出。
- 执行快照包含代码、语言、上下文、状态、起止时间、stdout/stderr、结构化文本/JSON/表格结果、执行错误和文件产物，限制保留体积和条数，超限明确标识。
- 语言按当前模板实际上下文创建结果记录为已验证、不可用或待验证，Python/JavaScript/TypeScript 为本任务验证目标。错误区分模板缺解释器、语言不可用、权限、网络、执行错误。
- cwd 固定工作区。Agent 在代码中显式保存图表到工作区并声明产物路径，Host 将 SDK 返回的 PNG 写入工作区并校验路径和普通文件元数据；Agent 可声明其他文件路径。保存失败提示附在执行结果并保留原执行结果。预览和下载 UI 复用 #8。

## 保留行为

- 普通命令及已有沙箱/上传工具契约、Host 凭据引用、生命周期与路径保护。
- 远端操作继续受 session 授权与 selectionId 校验，UI 切换时释放订阅。

## UI 示意图

### 当前沙箱入口

~~~text
┌ E2B 沙箱 · sbx-a8f32b ─────────────────────────┐
│ 模板 code-interpreter-v1                       │
│ [暂停] [续期] [销毁] [更多 ▾]                  │
│                       代码执行上下文           │
└───────────────────────────────────────────────┘
~~~

### 上下文管理、创建与确认

~~~text
┌ 代码执行上下文 · sbx-a8f32b ───────── [关闭] ──┐
│ 当前模板 code-interpreter-v1                   │
│ Python 已验证 · JavaScript 待验证              │
│ TypeScript 不可用 → 选择其他语言或兼容模板      │
│ 名称             语言          状态           │
│ (●) analysis-01  Python        可用           │
│ ( ) analysis-02  TypeScript    执行中 8秒      │
│ 名称 [analysis-03] 语言 [Python ▾] [创建]      │
│ [刷新] [重启选中] [释放选中]                   │
│ 重启 analysis-01？已定义变量将清空             │
│ [取消] [确认重启]                             │
│ 释放 analysis-01？此上下文将被删除             │
│ [取消] [确认释放]                             │
└───────────────────────────────────────────────┘
~~~

### 真实工具结果卡及失败

~~~text
┌ 代码执行 · sbx-a8f32b ────────────────────────┐
│ Python · analysis-01 · 执行中 1.2秒           │
│ 本次代码                                     │
│ print(total)                                 │
│ [日志] [结果] [产物]                         │
│ stdout  42                                   │
│ stderr  UserWarning ...                      │
│ 结果 {"total":42}                            │
│ 产物 /home/user/workspace/chart.png           │
│ [预览图表] [下载文件]  ← #8 合入后接线         │
│ [管理上下文]                                 │
├──────────────────────────────────────────────┤
│ 执行失败 NameError ...                       │
│ 上下文保留，可修正代码后重试                  │
│ 当前模板缺解释器 → 选择 code-interpreter-v1   │
│ 语言不可用 → 选择已验证语言或调整模板          │
│ [重试刷新] 普通命令仍可使用                   │
└──────────────────────────────────────────────┘
~~~

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 语法、行数、diff、相关单文件测试 | Node stripTypeScriptTypes、git diff --check、专项 Vitest | 无语法错误与越界文件，相关用例通过 | 本机 |
| 专项 | 生命周期/隔离/并发/错误、回调日志、图表与产物、Remote 授权、客户端状态 | npm test -- test/code-*.test.* | 每项验收有正反场景证据 | Box |
| 回归 | 既有运行时、命令、panel、上传入口 | npm test | 全量通过 | Box |
| 构建 | 类型与发布入口声明 | npm run build | dist 与精确最终 SHA 一致，再构建无漂移 | Box |
| Desktop | Python 两次变量/重启、JS/TS、切换会话/沙箱、错误保留、图表/文件、缺失提示与 shell | 真实 Agent 消息与 UI | 原三项目标逐项记录 | 本机 FIFO 独占，默认 30 分钟 |

## 云沙箱验证计划

- 分支推送并回读头后申请一台 Box，预计 10–15 分钟。
- 每次 Box 操作前 check 并告知机器名，休眠先唤醒。隔离目录 fetch 分支并 checkout 精确 SHA。
- 运行 npm ci、相关专项、npm test、npm run build（含 typecheck），核对 dist 入口和声明。
- 取回跟踪 dist 后本机提交推送，Box 取最终 SHA 再跑专项、全量、build 和 dist 差异检查。
- 取回证据、停止进程、release 并回读后申请 FIFO。待调度明确唤醒再用 Desktop，验收通过后创建 Refs #11 的 main draft PR。

## 风险和未验证项

- 阿里云实际模板的上下文 API 和各语言能力、流式回调、图表保存需要真实环境验证。
- #8 预览/下载 UI 待依赖。SDK npm 元数据已核对 2.8.0 依赖 e2b ^2.48.0，与仓库 2.51.0 兼容。
- 资料链接沿用 #11 正文的上下文、语言与图表官方文档。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理 | 已核对 #1/#11/#15、#8/#9 正文与评论、调度本地登记、源码/测试/dist 与 SDK 2.8.0 声明 | 无其他 #11 活动认领，分支与 origin/main 相同 | 推送文档并公开认领 |
| 2026-12-20 | 实现中 | 锁定 SDK，添加隔离上下文服务、执行/图表记录、Agent 工具、Host Remote、上下文面板和工具卡接线 | 本机相关 Vitest 5/5，通过 TS 语法和 git diff --check；实际类型检查、dist 和真实后端待 Box | 推送候选 SHA，申请 Box 做全量验证 |
| 2026-12-20 | Box 修复 | main2 首轮全量测试发现 client-panel 注入缺少新增 useCode 钩子，修复后全量测试 86/86 通过。随后 typecheck 揭示 keyedHooks 接线、Remote descriptor 模式及工具输出对象缺少 JsonValue 索引签名。修复后使用 JSON round-trip 产生纯 JsonValue，待复验 | main2 输入 SHA 01ec4e99702261f6dc8666ae6b0dcc6495ecd41d，专项 5/5 与全量 86/86 通过 | 推送 JSON 类型修复并在 main2 从新 SHA 重跑 |
| 2026-12-20 | Box 构建 | main2 对 10df9f8 的 npm ci、专项 5/5、全量 86/86、typecheck/build 通过。产物检查发现 SDK 动态导入生成未跟踪的分块，四入口直接交付会缺文件。Host 构建关闭 codeSplitting，维持既有 Git 安装入口完整性 | dist/index.js 静态依赖 dist-DxZ__R5k.js，动态依赖 dist-Do7DcUZT.js，二者被现有 .gitignore 排除 | 在 main2 从远端拉取修复，重建后取回四入口并复验最终 SHA |
| 2026-12-20 | 交接复核 | main2 对 edf40f5 执行 npm ci、代码解释器专项 10/10、全量 91/91、typecheck/build 和 Host 入口 import；最终四个产物哈希与本地回传逐项一致，无未跟踪 bundle chunk | dist/client.d.ts `5b18d74b2a296d47eca067d69788df5dfc5a3f01f5df1f1fe825c1ac31e352b8`；dist/client.js `cdb15dcfca4f426e5374c8a9e08ea0c181cd40b15e2574afe6138ae146a0e06c`；dist/index.d.ts `d2bea19120c34c84a561b79b260b706cc6bfff2c70c6beca651fa06e67107c64`；dist/index.js `c25ea224cee07a3c6a3d3884103da5e8a7435c1206519a8d3b323be9ec8b5ff9` | 提交 dist，Box 从最终远端 SHA 重新完整验证并确认无漂移 |
| 2026-12-20 | 最终 Box 复验 | main2 从 origin 拉取并 checkout 最终提交 5ddde71d6fa6334a9d5fc79acde8e9ac91a60240；npm ci、代码解释器专项 10/10、npm test 91/91、npm run build（含 typecheck）、Host 入口 import 和 dist 比对全部通过；dist 零漂移，无遗留构建进程，Box 已释放且 #15 回读空闲 | 四个入口 SHA 同上一行，Box 本地 git diff 对 dist 返回 0；验证日志保存在 Box `/workspace/e2b/11-ea648be5-evidence/` | 等调度明确唤醒，在本机独占 DSH Desktop 做真实 Agent 与 UI 验收 |
| 2026-12-20 | FIFO 周期 vea648be5 | 调度已在 #15 登记 Issue #11 的 Desktop FIFO 周期，状态同步 ready。当前队首之前依次还有 #2、#12、#5、#10、#6。收到调度明确唤醒且本项到队首前不启动 Desktop | 执行分支与已验证代码头不变，main2 已释放；图表预览/下载仍标记未验证并依赖 #8 接线，本轮不扩大范围 | 保持 Box 与分支现场，轮到本项并收到唤醒后逐项完成原三目标验收 |

## 交接结论

- 原目标一  自动化通过，代码解释器 SDK 2.8.0 接入、显式上下文生命周期、同上下文持久化/重启清空及会话/沙箱/连接隔离有专项证据。真实 DSH 与阿里云上下文 UI 待 Desktop。
- 原目标二  自动化和构建通过，工具输出包含流式 stdout/stderr、结构化结果与执行错误，上下文管理及结果卡已接线。Python/JavaScript/TypeScript 的真实模板能力、Agent 消息与可见 UI 待 Desktop。
- 原目标三  SDK PNG 保存至 `/home/user/workspace` 和可操作环境/语言错误提示有专项证据，普通命令回归通过。#8 预览/下载接线等待 #9 → #8，需主线依赖就绪再处理。
- Box  最终 SHA `5ddde71d6fa6334a9d5fc79acde8e9ac91a60240` 的专项 10/10、全量 91/91、typecheck/build、Host import 与 dist 零漂移通过。main2 已释放。
- Desktop 和 PR  等待调度 FIFO 明确唤醒及 #8 预览下载依赖。真实验收全部通过后再创建面向 main 的 draft PR（Refs #11）。
