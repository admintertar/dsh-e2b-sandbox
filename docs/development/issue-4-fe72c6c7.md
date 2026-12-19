# Issue #4 开发文档

- 任务码  `fe72c6c7`
- 初始审计基线  `origin/main` `de2420c10a4af428c26e3912d75345841a59ca27`
- 实现基线  已同步 `origin/main` `81b4d5662a254758494ddf4658f8e91de4ebccd5`，合并提交 `8f80738cd7d8e5dcdb4d19ddde1c8ad253515747`
- 分支  `codex/issue-4-fe72c6c7`
- Worktree  `/Volumes/DATA/work-space2/com.waitylyou/e2b-issue-4-fe72c6c7`
- 执行会话  `执行会话 #4 · 续期与恢复 · fe72c6c7`
- 文档状态  实现中

## 需求目标

在不改变既有默认销毁策略的前提下，让用户从 Agent 工具和沙箱面板为当前实例续期、缩短前确认、查看服务端确认的到期时间，并在面板暂停后恢复同一实例。创建新实例时可选择到期销毁或暂停，以及在服务端支持的前提下按请求自动唤醒。生命周期写操作应在当前 Host 中按 endpoint 与沙箱 ID 共用互斥，权限撤销、网络不确定、目标变化和迟到结果均不得误改其他选择。

入口包括 Agent 生命周期工具、面板沙箱详情操作和 E2B 设置中的创建默认策略。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 手动续期并明确显示从现在起的目标时长与预计到期 | 面板续期对话框、Agent 续期工具 | 合法时长调用服务端更新接口，显示预计时间，成功后以服务端 `endAt` 更新共享选择与到期计时器 | 无法更新、期限无效、服务端拒绝或断网时不伪报成功，保留最近确认时间或转为 `unknown` | 新增运行时与工具测试、面板状态/交互投影测试、远端 API 请求体和复查结果 | 缺失 |
| 2 | 所选目标时长短于当前剩余时间时要求确认缩短 | 面板续期对话框 | 预计期限早于当前期限时显示当前剩余和预计剩余，必须显式确认后才写入 | 无二次确认而缩短；或取消后触发写入 | 组件测试覆盖短于、等于/长于、取消和确认 | 缺失 |
| 3 | 暂停实例可从面板恢复，恢复刷新共享凭据/SDK handle | 面板详情恢复按钮、现有 Agent 恢复工具 | 调用连接恢复并复查元数据；同 endpoint/ID 的有效共享选择都切换到新 handle 和新状态 | 旧 handle 写入、切换目标/撤权后的迟到响应覆盖新状态 | wire/UI/runtime 测试，双会话共享暂停实例和迟到响应测试 | 部分实现 |
| 4 | 创建时可设置到期暂停/销毁与自动恢复 | 两个服务配置 profile、设置面板、创建工具/runtime | 默认保持现有超时销毁和不自动恢复；配置按 profile 校验，暂停可配 `autoResume`，create 请求准确透传 SDK 选项 | 创建选项与设置不一致、kill 策略非法启用 autoResume、未支持情况静默成功 | 配置/controller/runtime 请求体测试；服务端 4xx 的可读反馈 | 缺失 |
| 5 | Agent 与面板所有生命周期写操作共享互斥 | Agent pause/resume/destroy/renew 和 panel manage | 同一 connection+沙箱在任一生命周期写进行中时，后续写不得并发抵达服务端；锁释放后可重试 | 并发写交错或失败/取消后锁泄漏 | 并发双会话、Agent 与面板混合调用、异常释放测试 | 缺失 |
| 6 | 保留撤权、目标选择与迟到响应保护 | runtime、panel wire/remote | 服务端写前重新验证活动凭据、选择身份、permission fence 和信号；目标切换时结果只刷新原资源，旧结果不得清除新定时器或状态 | 撤权后写入、旧结果覆盖新选择、已开始的请求无视调用方取消 | 权限撤销、选择切换、续期对到期检查和恢复/暂停的竞态测试 | 部分实现 |
| 7 | 默认、限制、网络错误和失败状态可解释 | 设置提示、面板控件反馈、工具错误 | 默认值保持兼容；设置说明服务端资格/暂停存储费用；未开通、期限限制、断网和失败可读且不泄露密钥 | 错误含凭据、失败后丢失最近确认期限或显示虚假期限 | 4xx、断网、取消、权限、限制响应测试；组件反馈检查 | 未验证 |
| 8 | 既有到期复查 unknown、退避和计时器迟到保护保持有效 | selection-store expiry timer | 续期后旧 timer 不清除新状态；到期仍按服务端复查；请求失败仍显示 unknown 并退避，404/410/expired 仍清理 | 续期后旧 deadline 删除有效选择，或失败时错误地标记过期 | 既有 panel-lifecycle expiry 测试及续期竞态增量测试 | 部分实现 |

## 当前实现审计

### 已实现

- `src/runtime/selection-store.ts` 将选择投影和到期 timer 身份关联，支持 `unknown`/`lastState`、过期复查、指数退避（500ms 起、封顶 30s），并防止旧 timer 响应覆盖新选择。
- `src/runtime.ts` 提供 Agent 暂停、恢复和销毁。恢复使用 `Sandbox.connect` 生成新 handle 并调用 `getInfo` 复查；面板生命周期操作校验 `selectionId`、权限、连接和目标。
- `src/panel-wire.ts`、`src/panel-remote.ts` 和 `src/client/panel-details.tsx` 构成已有的面板操作 wire 与 pause/destroy 控件。
- `test/panel-lifecycle.test.ts` 覆盖 429/断网、期限变化、过期结果、重试退避、过期期限节流、共享暂停/恢复状态、权限撤销、目标切换和迟到暂停/恢复响应。`test/runtime.test.ts` 覆盖 SDK 生命周期、配置连接和凭据变更。
- `dist/index.js`、`dist/client.js`、声明文件已追踪。当前 bundle 的锁定 SDK `e2b@2.51.0` 含 `SandboxApi.setTimeout` 和创建时 `lifecycle.onTimeout`/`autoResume` 序列化能力。插件尚未接入这些能力。

### 部分实现

- `src/runtime.ts` 的恢复只在发起会话仍指向原 handle/信息对象时替换该会话 handle。相同资源的其他会话得到共享元数据刷新，却可能继续持有暂停前 handle。
- 面板操作有 `management` 集合，但 Agent pause/resume/destroy 直接写服务端，未与面板锁或其他 Agent 调用互斥。`src/tools/locks.ts` 的锁只供文件上传使用。
- expiry tests 通过改变 fixture 的服务端 `endAt` 验证已有 refresh 行为，没有验证插件主动调用续期端点。

### 缺失

- 手动续期 runtime、Agent 工具、面板 wire/UI、缩短确认和服务端期限复查。
- 暂停态面板恢复入口及所有共享选择的 SDK handle 刷新。
- 两个 profile 的到期策略/autoResume 设置、设置表单及 create 透传。
- Agent 和面板写操作共用的 connection+sandbox 粒度生命周期互斥。

### 未验证

- 实际 E2B/阿里续期、到期暂停、autoResume 唤醒和服务端配额限制。
- 新设置经 DSH Host 配置、UI 到 SDK create 的真实完整透传。
- 实际面板组件交互、网络错误和本机 DSH Desktop 验收。

## 修改范围

### 纳入本任务

- `src/runtime.ts` 和新增 `src/runtime/lifecycle-lock.ts`：生命周期 acquire/try/finally、renew、恢复 handle 更新及失败状态处理。
- `src/runtime/selection-store.ts`：在同一资源和旧选择 identity 未变化时同步新 handle 与元数据；保留 timer 的 stale response 检查。
- `src/config.ts`、`src/client/settings-controller.ts`、`src/client/settings-card.tsx`、`src/client/locales.ts`：分别配置超时 action 和 autoResume 默认值及表单交互。
- `src/tools/sandbox.ts`：创建策略可覆盖 profile 默认值；增加 Agent 手动续期入口并受共用生命周期锁保护。
- `src/panel-types.ts`、`src/panel-wire.ts`、`src/panel-remote.ts`、`src/client/panel-details.tsx`：增加恢复/续期 action 与输入校验、续期确认交互和结果反馈。
- 对应 `test/runtime.test.ts`、`test/panel-lifecycle.test.ts`、`test/settings-controller.test.ts`、`test/client-panel.test.ts` 或新增聚焦测试文件。
- 根据 Box 对最终 SHA 的构建结果更新受跟踪的 `dist/` 与声明文件。

### 共享入口接线

- `src/index.ts` 继续从 `readConfig` 提供当前 profile 的已验证设置，无需新增插件入口或服务。
- 所有 Agent 和面板 lifecycle write 路径统一先使用 runtime 同一把锁，锁 key 使用已验证的 connection 与 sandbox ID。争用由调用端按既有协议呈现忙碌/可重试结果；所有成功、失败、取消和异常路径均释放锁。
- 恢复后的 handle 更新按 connection、sandbox ID 和捕获的旧选择对象过滤共享会话，避免迟到结果改写已重连或改选的会话。
- 创建策略默认 `onTimeout: kill`、`autoResume: false`，自动恢复仅在 `onTimeout: pause` 时有效。具体字段命名按 SDK 2.51 类型确认。

### 明确排除

- 不实现云厂商原生资源授权、账号开通流程、超出 E2B SDK 公共能力的配置、跨进程分布式锁或多 Host 互斥。
- 不增加存储费用估算、暂停时长/自动深休眠承诺或新环境矩阵。
- 不重构命令/文件写路径，不更改现有到期默认销毁语义。

## 模块和接口设计

- **生命周期锁**按经验证的 connection 与 sandbox ID 形成 key，并以单一 acquire/try/finally API 包住 pause、resume、destroy、renew。Agent 调用在竞争时返回清楚的可重试错误，面板映射到 `busy`。每把锁只覆盖一个远端生命周期写和紧随其后的服务端信息复查。
- **续期**以“从现在起保留毫秒数”为输入，校验 SDK 可接受范围。运行时先复核当前选择及凭据，记录旧 `selectionId`/期限，持锁调用 SDK `setTimeout`，再 `getInfo`。只有原资源和选择版本仍匹配才刷新全部共享面板投影及 timer。复查失败按 lifecycle failure 规则保留旧期限或转 `unknown`，绝不按目标期限乐观发布。
- **面板操作协议**扩充为 `pause`、`resume`、`renew`、`destroy`。renew 携带受限的毫秒值。Host 不信任客户端传入的 session、ID、selection、权限或时长，均重新校验。销毁保留现有二次确认。
- **恢复**先获取新 SDK handle 和权威 metadata，在锁内完成。更新同 connection 和 sandbox ID 的共享 handle/metadata 时只应用到捕获的选择对象仍有效的会话；当前 session 已切换目标、权限被撤销或更晚生命周期写已提交时，迟到结果不得覆盖更新状态。
- **创建策略**放在 profile 设置中，默认兼容当前 kill。暂停策略附带 `autoResume` 开关。SDK 不支持或服务端未开通时将错误保留给工具/面板反馈，不隐式回退到另一策略。
- **UI**运行态显示续期与暂停，暂停态显示恢复；renew modal 显示当前剩余、从现在起目标时长、预计到期时间。预计期限更早时要求第二次确认。异步中显示 pending，失败保留原确认期限并提示重试。设置页说明超时暂停需要服务端能力且暂停可能仍产生存储费用。

## 保留行为

- 创建默认 timeout 维持当前 profile timeout 和服务端超时销毁行为。
- 继续通过服务端复查 `endAt`，保留 running 到期后的复查、404/410/expired 清理、未知状态、退避和 timer identity 防护。
- 保留 `selectionId`、endpoint/凭据指纹校验、权限撤销检查、session dispose 防护和秘密错误清理。
- 失败的生命周期请求不清除最近确认的沙箱选择。断线或响应不确定沿用 `unknown`，权限/配置明确撤销时清理对应授权选择。
- 保留暂停磁盘可能继续计费的提示和销毁二次确认。

## UI 示意图

```text
运行中 · sbx-a8f32c                         剩余 04:32
到期 2026-12-19 14:36:32
[续期] [暂停] [更多 ···]

续期 · sbx-a8f32c
当前剩余        04 分 32 秒
从现在起保留    ( ) 10 分钟  (●) 30 分钟  ( ) 1 小时
                ( ) 自定义 [45] 分钟
预计到期        2026-12-19 15:02:00
[取消] [确认续期]
提交中… → 已续期，剩余 30 分钟
失败时保留最近确认的到期时间并提示重试

当前剩余 45 分钟，所选时长将调整为从现在起 30 分钟
[保留当前时长] [确认缩短]

已暂停 · sbx-a8f32c
暂停期间按服务商规则计收存储费用。
[恢复沙箱] [更多 ···]
恢复中… → 运行中 / 恢复失败 [重试]

设置 · 新建沙箱到期策略
超时处理   (●) 销毁  ( ) 暂停
收到请求时自动恢复  [ ]
未开通或服务商拒绝时展示明确错误
```

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 格式/类型相关单文件与 lifecycle wire/controller 单测 | `npx vitest run test/runtime.test.ts test/panel-lifecycle.test.ts test/settings-controller.test.ts test/client-panel.test.ts`；`npx tsc --noEmit -p tsconfig.json` 仅在依赖现成时使用 | 涉及行为测试通过，轻量静态检查无错误 | 本机 |
| 专项测试 | renew HTTP payload 与权威 `endAt`、缩短确认、失败保留、过期复查竞态、shared lock 跨 Agent/面板、恢复共享 handle、撤权/目标切换 | 专项 Vitest 文件 | 写请求串行，旧响应不改新选择，失败和取消释放锁 | Box |
| 全量测试 | 套件回归 | `npm ci && npm test` | 全量通过 | 已分配 Box |
| 类型/构建 | 声明及 bundle/dist 产物核对 | `npm run build`（含 typecheck） | 成功，dist 与最终 SHA 源码对应、重跑无漂移 | 已分配 Box |
| 云端能力 | 账号支持的续期、暂停、恢复、autoResume | 仅在已授权测试沙箱和可用凭据时运行对应 E2B/阿里 smoke | 记录服务端真实结果与未支持条件，不创建额外资源 | Box/服务端凭据 |
| Desktop 验收 | 实际 Agent 消息与面板 UI | 独立本机验收会话 | 按 Issue 入口检查操作和状态 | 本轮不启动 |

## 云沙箱验证计划

- 预计申请用途为 `npm ci`、Issue #4 专项 lifecycle/settings/panel 测试、`npm test` 和 `npm run build`，约 10 分钟，等待调度会话按 #15 分配。
- 在申请前推送最终候选分支并固定完整 SHA。Box 从 GitHub fetch `codex/issue-4-fe72c6c7`，checkout 指定 SHA，按技能要求使用本任务独立目录。
- 如果 build 更新受跟踪 `dist/`，取回 Box 生成产物，与源码及测试一起提交推送；Box 再 fetch 最终 SHA 重跑对应检查并核对产物无漂移。
- 完成或失败后停止任务进程，取回日志/产物，按调度流程释放并回读 Box 空闲状态。

## 风险和未验证项

- 账户、地域、模板及服务商决定 `setTimeout`、pause 与 autoResume 是否实际可用；仅依赖 SDK 暴露能力不能代表后端开通。
- 续期目标时长应受 E2B/兼容服务单次最大时限约束。以锁定 SDK 校验和服务端响应为准，不额外假设阿里云服务的配额。
- 到期暂停后的恢复可能颁发新的 sandbox host token。共享选择的 SDK handle 必须一并替换，原来的暂停前连接不应再用于执行。
- 共享生命周期锁只在本插件 Host 进程内有效。它不协调其他机器或独立凭据主体。
- 本地 DSH Desktop 实际消息、服务端开通条件及真实网络错误的 UI 行为将留给后续验收/具备凭据的 Box 证据。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理与现状审计 | 核对 Issue #4、总览 #1、#15、基线源码/测试/dist；建立需求矩阵与模块设计，未改生产源码和测试 | Issue #4 验收清单；`de2420c10a4af428c26e3912d75345841a59ca27`；审计见本文件 | 提交并推送本开发文档，在 Issue 发布完整 SHA blob 链接 |
| 2026-12-20 | 主线同步 | 按调度要求 fetch 并将 `origin/main@81b4d5662a254758494ddf4658f8e91de4ebccd5` 合入本分支；无冲突，合并提交已推送回读确认 | merge `8f80738cd7d8e5dcdb4d19ddde1c8ad253515747`；远端分支 head 一致；旧文档不可变链接已在 Issue 评论留存 | 更新本文并发布新版不可变链接后开始源码实现 |

## 交接结论

- 最终提交 SHA  `待填写`
- 远端分支  `codex/issue-4-fe72c6c7`
- Draft PR  `待填写`
- Box 机器和验证 SHA  `待填写`
- 测试和构建结果  `待填写`
- 需求矩阵结论  `开发后逐项填写通过 / 未通过 / 未验证`
- 未验证项和下一步  `待填写`
