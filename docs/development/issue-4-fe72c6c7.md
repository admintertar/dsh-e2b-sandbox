# Issue #4 开发文档

- 任务码  `fe72c6c7`
- 初始审计基线  `origin/main` `de2420c10a4af428c26e3912d75345841a59ca27`
- 实现基线  已同步 `origin/main` `81b4d5662a254758494ddf4658f8e91de4ebccd5`，合并提交 `8f80738cd7d8e5dcdb4d19ddde1c8ad253515747`
- 分支  `codex/issue-4-fe72c6c7`
- Worktree  `/Volumes/DATA/work-space2/com.waitylyou/e2b-issue-4-fe72c6c7`
- 执行会话  `执行会话 #4 · 续期与恢复 · fe72c6c7`
- 文档状态  发现跨资源 connect 请求开始顺序边界并已修复，待 Box 复验后再安排新的独立 Desktop 验收

## 需求目标

在不改变既有默认销毁策略的前提下，让用户从 Agent 工具和沙箱面板为当前实例续期、缩短前确认、查看服务端确认的到期时间，并在面板暂停后恢复同一实例。创建新实例时可选择到期销毁或暂停，以及在服务端支持的前提下按请求自动唤醒。生命周期写操作应在当前 Host 中按 endpoint 与沙箱 ID 共用互斥，权限撤销、网络不确定、目标变化和迟到结果均不得误改其他选择。

入口包括 Agent 生命周期工具、面板沙箱详情操作和 E2B 设置中的创建默认策略。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 手动续期并明确显示从现在起的目标时长与预计到期 | 面板续期对话框、Agent 续期工具 | 面板展示目标和预计期限；Agent 工具把明确传入的毫秒值视为从现在起的总时长；成功后以服务端 `endAt` 更新共享选择与到期计时器 | 无法更新、期限无效、服务端拒绝或断网时不伪报成功，保留最近确认时间或转为 `unknown` | Box runtime、工具和面板专项通过 | 通过 |
| 2 | 所选目标时长短于当前剩余时间时要求确认缩短 | 面板续期对话框；Agent 工具参数说明当前剩余时长可能缩短 | 面板预计期限早于当前期限时显示当前剩余和预计剩余，必须显式确认后才写入；Agent 调用方会看到 `timeout_ms` 是总期限且可能缩短当前期限 | 面板无二次确认而缩短；或取消后触发写入 | 面板测试覆盖短于、取消和确认；工具描述说明缩短影响 | 通过 |
| 3 | 暂停实例可从面板恢复，恢复刷新共享凭据/SDK handle | 面板详情恢复按钮、现有 Agent 恢复工具 | 调用连接恢复并复查元数据；同 endpoint/ID 的有效共享选择都切换到新 handle 和新状态 | 旧 handle 写入、切换目标/撤权后的迟到响应覆盖新状态 | Box wire/UI/runtime、双会话共享和迟到响应测试通过 | 通过 |
| 4 | 创建时可设置到期暂停/销毁与自动恢复 | 两个服务配置 profile、设置面板、创建工具/runtime | 默认保持现有超时销毁和不自动恢复；配置按 profile 校验，暂停可配 `autoResume`，create 请求准确透传 SDK 选项 | 创建选项与设置不一致、kill 策略非法启用 autoResume、未支持情况静默成功 | Box controller/runtime 请求体与服务端错误分类测试通过。真实账号支持资格未验证 | 通过。真实账号资格未验证 |
| 5 | Agent 与面板所有生命周期写操作共享互斥 | Agent pause/resume/destroy/renew 和 panel manage | 同一 connection+沙箱在任一生命周期写进行中时，后续写不得并发抵达服务端；锁释放后可重试 | 并发写交错或失败/取消后锁泄漏 | Box 并发双会话、Agent 与面板混合调用及异常释放测试通过 | 通过 |
| 6 | 保留撤权、目标选择与迟到响应保护 | runtime、selection-store、panel wire/remote | 服务端写前重新验证活动凭据、选择身份、permission fence 和信号；目标切换时结果只刷新原资源，旧结果不得清除新定时器或状态。Agent 同一 session 并发 connect 时，仅最新有效请求能提交选择；同资源锁争用失败的请求不得使已持锁请求失效；较晚开始且有效的请求优先于较早但延迟 deployment 的请求 | 撤权后写入、旧结果覆盖新选择、已开始的请求无视调用方取消；已被较新选择接管的 create 资源被旧请求清理删除；同资源 connect 的后发锁冲突请求错误地 supersede 先发请求；较早 delayed deployment 覆盖较晚有效 connect | Box 权限撤销、选择切换、续期到期检查、恢复/暂停竞态、connect(B/C) 迟到响应、同资源 connect 锁争用、延迟 initial deployment 的 B/C 请求 ticket、create(A) 遇到 in-flight connect(A)、create(A) 经 connect(A) 后切至 B、未接管 create 失败清理及 session dispose 错误语义测试 | 新请求 ticket 回归已在本机通过，待 Box 复验；Desktop 待验收 |
| 7 | 默认、限制、网络错误和失败状态可解释 | 设置提示、面板控件反馈、工具错误 | 默认值保持兼容；设置说明服务端资格/暂停存储费用；未开通、期限限制、断网和失败可读且不泄露密钥 | 错误含凭据、失败后丢失最近确认期限或显示虚假期限 | Box 4xx、断网、取消、权限、限制响应和组件失败保留测试通过。真实服务商限制未验证 | 通过。真实服务商限制未验证 |
| 8 | 既有到期复查 unknown、退避和计时器迟到保护保持有效 | selection-store expiry timer | 续期后旧 timer 不清除新状态；到期仍按服务端复查；请求失败仍显示 unknown 并退避，404/410/expired 仍清理 | 续期后旧 deadline 删除有效选择，或失败时错误地标记过期 | Box 到期复查、unknown/退避和续期竞态测试通过 | 通过 |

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

### 本轮实现

- `src/runtime/lifecycle.ts` 统一 Agent 和面板的 pause、resume、destroy、renew、connect 锁，续期后使用服务端 `getInfo` 校正期限，并将断网、权限和策略拒绝映射为面板结果。生命周期锁暂停对应资源到期 timer，更新选择 identity，使已经在途的过期复查失效。
- `src/runtime/selection-store.ts` 对同 connection 和 sandbox ID 的未变化共享选择同步恢复后的 SDK handle 和元数据，继续用选择 identity 阻止迟到响应。暂停实例的 Agent 命令完成后按请求复查状态以反馈自动唤醒。
- `src/tools/sandbox.ts` 增加 `e2b_renew_sandbox`，`src/panel-wire.ts`/`src/panel-remote.ts` 增加 resume/renew、timeout 校验和旧 pause/destroy payload 兼容。续期分钟数由插件作安全整数校验，服务端额度限制显示为策略拒绝。
- `src/client/panel-details.tsx` 支持运行态与暂停态续期、缩短二次确认、暂停恢复、失败保留输入、未知状态禁用写操作和分类反馈。暂停详情说明费用与服务支持条件，确认恢复后显示服务端状态。
- `src/config.ts`、设置 controller/card 和 locales 为两个 profile 增加到期动作及自动恢复开关，旧配置缺字段时回落到 kill/false。两个 profile 任一保存前都须通过生命周期策略校验。

### 未验证

- 实际 E2B/阿里续期、到期暂停、autoResume 唤醒和服务端配额限制。
- 新设置经 DSH Host 配置、UI 到 SDK create 的真实完整透传。
- 实际面板组件交互、网络错误和本机 DSH Desktop 验收。

## 修改范围

### 纳入本任务

- `src/runtime.ts` 和新增 `src/runtime/lifecycle.ts`：生命周期 acquire/try/finally、renew、恢复 handle 更新及失败状态处理。
- `src/runtime/selection-store.ts`：在同一资源和旧选择 identity 未变化时同步新 handle 与元数据；保留 timer 的 stale response 检查。
- `src/config.ts`、`src/client/settings-controller.ts`、`src/client/settings-card.tsx`、`src/client/locales.ts`：分别配置超时 action 和 autoResume 默认值及表单交互。
- `src/tools/sandbox.ts`：创建工具沿用 profile 的到期策略；增加 Agent 手动续期入口并受共用生命周期锁保护，说明时长是从现在起的总期限且可能缩短剩余时间。
- `src/tools/files.ts`、`src/tools/workspace-upload/upload.ts`：暂停选择收到会唤醒沙箱的文件请求后复查权威状态，保留文件操作结果或错误。
- `src/panel-wire.ts`、`src/panel-remote.ts`、`src/client/panel-details.tsx`、`src/client/panel-projection.ts`：增加恢复/续期 action 与输入校验、续期确认交互和结果反馈。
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
- 不重构命令/文件传输逻辑，只为暂停请求添加共享状态复查入口；不更改现有到期默认销毁语义。

## 模块和接口设计

- **生命周期锁**按经验证的 connection 与 sandbox ID 形成 key，并以单一 acquire/try/finally API 包住 pause、resume、destroy、renew。Agent 调用在竞争时返回清楚的可重试错误，面板映射到 `busy`。每把锁只覆盖一个远端生命周期写和紧随其后的服务端信息复查。
- **到期读写协调**在生命周期写开始时使先前元数据读取的 identity 失效，写期间暂停该资源的到期计时器，结束后按最近确认状态恢复计时与退避。旧的 404、410 和 expired 响应不能清理新期限。
- **续期**以“从现在起保留毫秒数”为输入，校验 SDK 可接受范围。运行时先复核当前选择及凭据，记录旧 `selectionId`/期限，持锁调用 SDK `setTimeout`，再 `getInfo`。只有原资源和选择版本仍匹配才刷新全部共享面板投影及 timer。复查失败按 lifecycle failure 规则保留旧期限或转 `unknown`，绝不按目标期限乐观发布。
- **面板操作协议**扩充为 `pause`、`resume`、`renew`、`destroy`。renew 携带受限的毫秒值。旧 pause/destroy payload 缺少 `timeoutMs` 时解码为零。Host 重新校验 session、ID、selection、权限和时长。结果增加 `denied`、`rejected`、`offline`，分别展示权限/开通、策略/期限限制和网络不确定反馈。销毁保留现有二次确认。
- **恢复**先获取新 SDK handle 和权威 metadata，在锁内完成。更新同 connection 和 sandbox ID 的共享 handle/metadata 时只应用到捕获的选择对象仍有效的会话；当前 session 已切换目标、权限被撤销或更晚生命周期写已提交时，迟到结果不得覆盖更新状态。
- **session 选择提交 fence**在 Agent `create`/`connect` 调用开始时发放单调 request ticket。`create` 立即激活 ticket，`connect` 只有成功取得目标资源生命周期锁后才激活 ticket。metadata 复查及同步写入共享选择前核对当前最高有效 ticket。较晚开始且有效的请求即使先完成也会淘汰较早延迟请求；deployment 失败或锁冲突而未激活的 ticket 不会使持锁请求失效，失败的新请求不会清除它开始前已确认的选择。
- **创建失败清理**在提交失败后等待该 connection 与 sandbox ID 的生命周期锁，再检查当前共享选择与本次创建期间是否曾有有效选择接管相同资源。即使随后切换到其他沙箱，已接管的资源仍保留；未被接管的创建失败仍调用 SDK `kill`，网络清理失败继续记录现有告警。
- **创建策略**放在 profile 设置中，默认兼容当前 kill。暂停策略附带 `autoResume` 开关。SDK 不支持或服务端未开通时将错误保留给工具/面板反馈，不隐式回退到另一策略。
- **请求唤醒反馈**在暂停实例的命令、文件读写或工作区上传请求完成后复查服务端状态，刷新共享选择并保留原操作结果或错误。无法复查时显示最近确认期限和 `unknown`，目标切换和凭据变更仍按选择 identity 过滤。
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
当前到期        2026-12-19 14:36:32
从现在起保留    ( ) 10 分钟  (●) 30 分钟  ( ) 1 小时
                ( ) 自定义 [45] 分钟
预计到期        2026-12-19 15:02:00
[取消] [确认续期]
提交中… → 已续期，剩余 30 分钟
失败时保留最近确认的到期时间并提示重试
权限或未开通 → 检查账号权限及暂停恢复开通状态
策略或时长限制 → 检查允许时长、策略与配额
连接中断 → 显示最近确认期限，自动复查状态

当前剩余 45 分钟，所选时长将调整为从现在起 30 分钟
[保留当前时长] [确认缩短]

已暂停 · sbx-a8f32c
暂停期间按服务商规则计收存储费用。
[恢复沙箱] [续期] [更多 ···]
恢复中… → 运行中 / 恢复失败 [重试]
启用自动恢复后，收到请求会唤醒沙箱；确认运行后显示恢复反馈。
启用自动恢复后，收到请求会唤醒沙箱
服务端复查为运行中 → 沙箱已恢复运行

设置 · 新建沙箱到期策略
超时处理   (●) 销毁  ( ) 暂停
收到请求时自动恢复  [ ]
未开通或服务商拒绝时展示明确错误
```

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 差异格式、文件行数和 locale 键完整性；依赖现成时运行相关单测 | `git diff --check`、改动源码/测试行数及 locale 引用检查；本机 `npm ci` 与 build 用于复现并核对 Box 产物 SHA，Vitest 在 main2 执行 | 轻量静态检查无错误 | 本机与 Box |
| 专项测试 | renew HTTP payload 与权威 `endAt`、缩短确认、失败保留、到期复查 404 与续期竞态、命令/文件/上传 autoResume 后服务端状态、shared lock 跨 Agent/面板、恢复共享 handle、撤权/目标切换、同一 Agent 并发 `connect(B)`/`connect(C)`、同资源 connect 锁争用、延迟 initial deployment 的 B/C 请求 ticket、`create(A)` 遇到 in-flight connect(A)、`create(A)` 经 connect(A) 后切至 B、未接管失败清理与 session dispose 错误语义 | `test/runtime.test.ts`、`test/panel-lifecycle.test.ts`、`test/settings-controller.test.ts`、`test/client-panel.test.ts`、`test/panel-remote.test.ts`、`test/tools.upload.test.ts` | 写请求串行；C 先提交后迟到 B 被拒绝；最新 B 失败后旧 C 被拒绝且保留 A；同资源后发 connect 因锁冲突失败时先发 connect 仍可提交；较晚有效 C 先提交后较早 delayed B 被拒绝；旧 create 不删除已接管的 A，也不与同资源连接 DELETE 竞态；未接管且 metadata 失败的 create 仍删除资源 | 既有 Box `69f3aad7e05e6538413620bed25777d1dffbabb8` 上 80/80，6 个文件；本机新 ticket 回归待复验 |
| 全量测试 | 套件回归，包含新增 connect generation fence、create cleanup 与 session dispose 用例 | `npm test` | 全量通过 | main2 最终 SHA `465f80d64799a2da854ec296ff885632a10d316e` 上 86/86，8 个文件 |
| 类型/构建 | 声明及 bundle/dist 产物核对 | `npm run build`（含 typecheck） | 成功，dist 与最终 SHA 源码对应、重跑无漂移 | main2 最终 SHA 上 `tsc --noEmit`/tsdown 通过，`git diff --exit-code -- dist` 无差异，工作树干净 |
| 云端能力 | 账号支持的续期、暂停、恢复、autoResume | 仅在已授权测试沙箱和可用凭据时运行对应 E2B/阿里 smoke | 记录服务端真实结果与未支持条件，不创建额外资源 | Box/服务端凭据 |
| Desktop 验收 | 实际 Agent 消息与面板 UI | 独立本机验收会话 | 按 Issue 入口检查操作和状态 | 本轮不启动 |

## 云沙箱验证计划

- main2 从 GitHub 精确 checkout 最终 SHA `69f3aad7e05e6538413620bed25777d1dffbabb8`，完成 `npm ci`、六文件专项、`npm test`、`npm run build` 和 `dist/` 无漂移检查。
- 初次最终候选 `0396fb1a1344c7f0affa8d7d2868bb8bf9c4f5b5` 构建改变 `dist/index.d.ts` 与 `dist/index.js`。main2 生成 SHA-256 分别为 `80ab1990d695c34b0df9c7800b2e120f6b2a61cb5edaa64fb89922d720ea7010` 和 `20bf8940e9ef7e8c7158fad1c2330a9700878f24672e0c5dd74cccfedd08b70c`。Box CLI 只枚举 main3，无法复制 main2 文件；原 worktree 用同一 lockfile 重建得到完全相同摘要，提交产物后由 main2 在最终 SHA 上重跑全套检查。
- main2 最终产物摘要与重建无差异，`dist/client.d.ts` 为 `4c6081e051b04813b04720564da9f5f9639e7c9b34b315673caee9b31291ee7a`，`dist/client.js` 为 `a55386ac821d58490fb5262509bf706ba1449ca3e98cf7581ee9ba72bf0ff6a2`，`dist/index.d.ts` 与 `dist/index.js` 摘要见上。验证完成后 main2 已释放并在 #15 回读为空闲。

- 上一候选 `69f3aad7e05e6538413620bed25777d1dffbabb8` 在 main2 上完成过 `npm ci`、六文件专项 80/80、全量 `npm test` 86/86、`npm run build`（含 typecheck）和 `dist/` 无漂移。随后发现跨资源 delayed deployment 顺序竞态，当前 Box 证据只适用于 `69f3aad…`，不能覆盖本轮新 ticket 修复。

## 风险和未验证项

- 账户、地域、模板及服务商决定 `setTimeout`、pause 与 autoResume 是否实际可用；仅依赖 SDK 暴露能力不能代表后端开通。
- 服务商可能限制续期时长；客户端不猜测最大值，安全整数和正期限交 SDK/服务端校验，错误按期限/策略拒绝反馈。
- 到期暂停后的恢复可能颁发新的 sandbox host token。共享选择的 SDK handle 必须一并替换，原来的暂停前连接不应再用于执行。
- 共享生命周期锁只在本插件 Host 进程内有效。它不协调其他机器或独立凭据主体。
- 本地 DSH Desktop 实际消息、服务端开通条件及真实网络错误的 UI 行为将留给后续验收/具备凭据的 Box 证据。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理与现状审计 | 核对 Issue #4、总览 #1、#15、基线源码/测试/dist；建立需求矩阵与模块设计，未改生产源码和测试 | Issue #4 验收清单；`de2420c10a4af428c26e3912d75345841a59ca27`；审计见本文件 | 提交并推送本开发文档，在 Issue 发布完整 SHA blob 链接 |
| 2026-12-20 | 主线同步 | 按调度要求 fetch 并将 `origin/main@81b4d5662a254758494ddf4658f8e91de4ebccd5` 合入本分支；无冲突，合并提交已推送回读确认 | merge `8f80738cd7d8e5dcdb4d19ddde1c8ad253515747`；远端分支 head 一致；旧文档不可变链接已在 Issue 评论留存 | 更新本文并发布新版不可变链接后开始源码实现 |
| 2026-12-20 | 最新主线同步 | 修复专项失败后重新 fetch 并将 `origin/main@433404a6598f001a9bae8897c3b2961530e6bf53` 合入任务分支；该主线提交只更新 Issue 协作流程文档，合并无冲突 | merge `9e431e312f8b32bba472905c8e04cd9b426a11b3`；主线已成为任务分支祖先 | 提交本轮开发记录并推送新候选 SHA，按 #15 更新 Box 输入后复验 |
| 2026-12-20 | 调度技能同步 | 再次 fetch 并合入 `origin/main@2e30be67740d33f797bcce035196c69ed88f82e5`；仅新增跨会话消息保留 reasoning 的流程说明，无冲突 | merge `8e85aa13e5836bd9dae53df6361028038687d1d4`；`origin/main` 为任务分支祖先 | 提交 `dist/` 与开发记录，按新最终 SHA 更新 #15 后从 GitHub 重检 |
| 2026-12-20 | 实现 | 完成续期服务端请求与权威期限复查、暂停/恢复面板入口、创建到期策略、共享 lifecycle lock、恢复后共享 handle 更新及相关面板/运行时测试增量 | `src/runtime.ts`、`src/runtime/selection-store.ts`、`src/tools/sandbox.ts`、`src/panel-wire.ts`、`src/client/panel-details.tsx`；`git diff --check` 通过；尚未安装依赖 | 推送候选提交并申请 Box 运行专项、全量测试、typecheck 和 build |
| 2026-12-20 | 最终静态复核 | 修正 Agent 生命周期选择 identity、远端旧 wire 参数兼容、续期期间 timer/旧响应 fence、服务端错误类别、paused autoResume 状态复查、双 profile 策略校验与界面失败保留；移除无依据的续期 24 小时客户端上限 | `git diff --check`；locale 中英文均 101 项键对齐；最大源码 286 行、最大测试 354 行；本机无 `node_modules`，未运行 Vitest/TypeScript | 固定候选 SHA 并申请 Box 执行专项、全量测试和 build |
| 2026-12-20 | Box 首轮候选验证 | main2 检出 `57d16fca581ee024e7525e42c18ca81b4b5e69d3` 的 HEAD/tree 与申请一致；`npm ci` 通过。专项测试 52 项通过、9 项失败，暴露锁内续期复查参数未透传、旧 wire 可选字段的 gateway 声明、两个界面测试未手动刷新 hook，以及 SDK 将 pause 409 当作幂等成功的测试预期差异 | main2 `/tmp/issue-4-fe72c6c7-specialized.log`、`/tmp/issue-4-fe72c6c7-npm-ci.log`；完整结果见本轮验证记录 | 修正后推送新 SHA，由 main2 从 GitHub 精确检出并重跑专项、全量套件、typecheck 和 build |
| 2026-12-20 | Box 第二轮失败分析 | `c5fb042` 专项测试 57 项通过、3 项失败。两个测试的文本/异步断言读取早于期望状态更新；旧 wire 缺省 timeout 在 Host 转发时未归一到零。复核发现文件读写与 workspace upload 也需要与命令一致地刷新自动唤醒状态 | main2 精确检出 SHA 与 tree；`/tmp/issue-4-fe72c6c7-specialized.log`；独立只读审查与运行时作者分析 | 调整断言和旧 payload 缺省值；将状态复查扩展到文件请求，补充回归后推送新 SHA 再复验 |
| 2026-12-20 | Box 候选验证与产物取回 | main2 精确检出 `198945dc91f622000440694145f7f666f8a8d63f`，tree `37eb27653375f17bd1df12287ad14e6032b6bf4d`；`npm ci` 成功；专项 75/75、6 个文件通过；`npm test` 81/81、8 个文件通过；`npm run build` 含 `tsc --noEmit -p tsconfig.json` 与 tsdown 成功。构建更新 `dist/client.d.ts`、`dist/client.js`、`dist/index.d.ts`、`dist/index.js` | main2 `/tmp/issue-4-fe72c6c7-specialized-final.log`、`/tmp/issue-4-fe72c6c7-npm-test.log`、`/tmp/issue-4-fe72c6c7-build.log`；生成补丁 SHA-256 `8b508c7ea8d914a5f90af1fa34796f9710c205831f70f3cf9808ed3434fd142a` 已取回并通过 `git apply --check` | 提交生成产物和本记录，推送最终 SHA，再由 main2 重跑专项、全量测试、typecheck/build 并确认 `dist/` 无漂移 |
| 2026-12-20 | Box 含产物提交复验 | main2 精确检出 `76c612afdf40bdf9e0edd25bb4b7fefac308f1b6`，tree `3d7b67d505739ce96c435419db95aec7be4fa9bf`；`npm ci` 成功；专项 75/75、6 个文件通过；`npm test` 81/81、8 个文件通过；`npm run build` 内含 typecheck 成功，构建后 `git diff --exit-code -- dist` 无差异 | main2 `/tmp/issue-4-fe72c6c7-final-specialized.log`、`/tmp/issue-4-fe72c6c7-final-npm-test.log`、`/tmp/issue-4-fe72c6c7-final-build.log`；初始 checkout 工作树干净 | 发布本开发文档的新不可变版本 |
| 2026-12-20 | 文档结论提交复验 | main2 精确检出 `97379a54c78f8c8892eb0b0d021db5254bcc6961`，tree `ffc8085b9cec9b6c6d999b8273299e11d5fb338e`；`npm ci` 成功；专项 75/75、6 个文件通过；`npm test` 81/81、8 个文件通过；`npm run build` 内含 typecheck 成功，`dist/` 无差异且工作树干净 | main2 `/tmp/issue-4-fe72c6c7-handoff-specialized.log`、`/tmp/issue-4-fe72c6c7-handoff-npm-test.log`、`/tmp/issue-4-fe72c6c7-handoff-build.log` | 本次文档只更新验收记录，最终分支 SHA 与最终 SHA 的 Box 证据链接在 Issue #4 交接评论中 |
| 2026-12-22 | 并发选择及创建清理修复 | 为 Agent `create`/`connect` 增加 session generation fence，并补充五项回归。C 先成功后旧 B 被拒绝；最新 B 失败时旧 C 被拒绝且保留 A；旧 create 等待 in-flight connect(A) 后保留其选择；create(A) 经 connect(A) 接管后再切至 B 仍不发送 DELETE；未接管的 metadata 失败 create 仍清理资源。创建清理使用生命周期锁，并记录创建期间的资源接管以覆盖后续切换 | 第一轮已推送 `7c80d81ad0c4d5aa136667ef814537f923bf521d`；本轮补充了 create 资源接管记录与 cleanup lock 等待，并恢复 session disposed 的错误语义。测试尚未运行 | 完成本轮静态检查与提交推送，再申请 main2 运行专项、全量测试、build/typecheck 与 dist 漂移检查 |
| 2026-12-22 | Box 分配映射受阻 | 暂停 Box 操作，等待调度核实 main2 映射或明确替代机器 | 调度只读核对显示 #15 登记 main2 空闲；Box by Simular 的实时 `box_list` 只显示 main3，main2 的 `box_status` 返回 `no box`。未改写分配，也未启动任何 Box | 映射确认前不调用 Box 工具；本地无 `node_modules`，本轮自动化测试待有归属的 Box 运行 |
| 2026-12-22 | Box 分配重新核实 | 按调度更新恢复 main2 验证计划 | 调度回读 #15 确认 main2 已明确分配给 #4；名称 main2、apple connector 与 box_id 一致。状态 hibernated，image `sbxdesk:v45`，未升级镜像 | 按 sandbox.py start/check 后，以 apple link_id 和 main2 box_id 执行验证 |
| 2026-12-22 | Box 最终 SHA 验证与释放 | main2 精确检出 `465f80d64799a2da854ec296ff885632a10d316e`，tree `a0d34760d4416f9414251d53c0521516878703ef`。`npm ci` 成功；专项 80/80、6 个文件通过；`npm test` 86/86、8 个文件通过；`npm run build` 含 `tsc --noEmit`/tsdown 通过；`git diff --exit-code -- dist` 无差异且工作树干净 | main2 `/tmp/issue-4-fe72c6c7-465f80d-npm-ci.log`、`/tmp/issue-4-fe72c6c7-465f80d-specialized.log`、`/tmp/issue-4-fe72c6c7-465f80d-npm-test.log`、`/tmp/issue-4-fe72c6c7-465f80d-build.log`。四个 dist 产物 SHA-256 与最终提交一致 | Box 已 release，#15 三台均回读空闲；等待调度安排后续 Desktop 验收，本轮未启动 Desktop |
| 2026-12-22 | 同资源 connect 锁争用审查与最小修复 | 只读审查发现 `connect` 在尝试生命周期锁前递增 generation。后发同资源请求因锁冲突失败，却使先发请求在 metadata 返回时错误地变为 superseded。将 connect generation 递增移到成功取得目标锁之后，保留不同目标 B/C 的迟到响应 fence，并新增同资源回归 | `src/runtime.ts`、`test/runtime.test.ts`；本机 `test/runtime.test.ts` 7/7、`test/panel-lifecycle.test.ts` 31/31、`npm run typecheck` 通过，`git diff --check` 通过 | 提交并推送候选，申请 main2 对受影响专项、全量、typecheck/build 和 dist 漂移复验；Desktop 保持未启动 |
| 2026-12-22 | 跨资源 delayed deployment 顺序审查与 request ticket 修复 | 只读复核发现较早 B 的 initial deployment 延迟时，较晚 C 可先提交 generation，B 后取得不同资源锁又获得更大 generation 并覆盖 C。为同 session 发放单调 request ticket，connect 仅在成功取得资源锁后激活 ticket，比较最高有效 ticket；锁冲突或 deployment 失败的 ticket 不淘汰持锁请求。新增确定性 B/C 延迟 deployment 回归并保留同资源 busy、取消和 dispose 断言 | `src/runtime.ts`、`test/runtime.test.ts`；本机 `test/runtime.test.ts` 8/8、`test/panel-lifecycle.test.ts` 31/31、`npm run typecheck` 和 `git diff --check` 通过 | 推送新候选，申请 main2 从 GitHub 精确检出并复验六文件专项、全量、typecheck/build 与 dist；Desktop 保持未启动 |
| 2026-12-22 | Box 最终候选复验与产物回取 | main2 从 GitHub 精确检出 `69f3aad7e05e6538413620bed25777d1dffbabb8`；六文件专项 80/80、全量 86/86、`npm run build`（含 typecheck）通过，`git diff --exit-code -- dist` 无差异且工作树 clean。Box 生成的 `dist/index.js` 先回取并提交后，再对最终 SHA 重跑全套检查 | `/tmp/issue-4-fe72c6c7-c927350-final-specialized.log`、`/tmp/issue-4-fe72c6c7-c927350-final-npm-test.log`、`/tmp/issue-4-fe72c6c7-c927350-final-build.log`；`dist/index.js` SHA-256 `59d753388269ff42a436c5181f8784b5cbd4c1496f1fa358388173230ebf498f`；main2 已 release，#15 三台空闲 | 等待调度登记新的 r3 Desktop 周期，本轮不启动 Desktop |

## 交接结论

- 最终提交 SHA  `本轮 request ticket 修复待提交并由 Box 复验后更新`
- 远端分支  `codex/issue-4-fe72c6c7`
- 后续 Draft PR  `PR #24 已合并。Box 与后续 Desktop 验收完成后，按调度要求从原分支创建并关联 #24/#4`
- Box 机器和验证 SHA  `上一候选 69f3aad… 曾在 main2 通过 80/80、86/86、typecheck/build 和 dist 无漂移并已释放；本轮 request ticket 修复待新的 Box 复验`
- 测试和构建结果  `本机 runtime 8/8、panel-lifecycle 31/31、typecheck 通过；本轮 Box 证据待更新`
- 需求矩阵结论  `需求 1–5、7–8 沿用既有证据；需求 6 新增跨资源 request ticket 修复待 Box 复验；需求 4、7 的真实服务账号资格/限制未验证`
- 未验证项和下一步  `本轮未启动 Desktop。先完成新候选 Box 复验并释放 main2，再由调度刷新 r3 周期并安排 Desktop`
