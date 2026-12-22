# Issue #8 文件浏览与回传

执行会话 #8 · 文件浏览与回传 · d7d19d2b。原分支 `codex/issue-8-d7d19d2b`，创建基线 `c2e1368`，恢复点 `5b88754`。按调度指定的 `a842be8` 流程续做。

## 目标与需求矩阵

**沙箱选中产物 → 当前 DSH 授权工作区**。上传是用户单独选择一个本地工作区文件送到当前沙箱目录的操作。#9 负责上传分块，#8 现可独立实施。以 [Issue 正文及示意](https://github.com/admintertar/dsh-e2b-sandbox/issues/8) 和恢复派单为准，历史等待限制已解除。

| 项目 | 实际入口与通过标准 | 失败标准 | 证据 | 恢复时结论 |
| --- | --- | --- | --- | --- |
| R1 浏览与管理 | 沙箱详情 → 文件。层级、元数据和空目录，仅上传所选单文件，建目录、重命名、完整路径确认删除。watchDir 合并重复事件，离开释放 | 错报空、额外上传、误删、监听泄漏 | Box 最终 SHA 文件专项；Desktop 实机未验证 | 自动化通过，Desktop 未验证 |
| R2 预览与下载 | 文本和图片预览，二进制逐字节一致，目录归档保留相对路径和元数据。缺失目录、权限、暂停、过期、断线可恢复 | 预览执行代码、字节损坏、失败无重试 | Box 最终 SHA 文件专项；Desktop 样例未验证 | 自动化通过，Desktop 未验证 |
| R3 比较与确认 | 显示沙箱和工作区，逐项展示新增、相同、冲突、受阻。仅写确认选项，任一端变化需重新比较 | 未选项写入、确认挪用、过期内容落盘 | Box 最终 SHA 文件专项；实际确认界面未验证 | 自动化通过，Desktop 未验证 |
| R4 安全与恢复 | 工作区或沙箱变化、链接、越界均拦截，取消及失败列出完成、未完成与原因，可重比 | 静默半成品或错误成功 | Box 最终 SHA 文件专项；实际逐项回执未验证 | 自动化通过，Desktop 未验证 |
| R5 集成 | #11 复用预览与下载契约，保留工具和面板 API。生产 ≤400 行，测试 ≤600 行 | 破坏既有调用或产物漂移 | Box typecheck/build/dist 复验；源码契约和行数检查 | 自动化通过，#11 实际复用未验证 |

## 恢复审计与修改范围

- 已实现。`src/files/browse.ts`、`paths.ts` 和 `errors.ts` 检查路径与错误。`download.ts`、`archive.ts` 读取字节、保留目录 TAR、以 DSH FS 的 createIfAbsent 或 replaceIfVersion 发布。旧专项 7 文件 72/72 仅覆盖当时范围。
- 部分实现。`src/client/session-panel.ts` → `panel-details.tsx` → `files-panel.tsx` 和 `panel-remote.ts`、`panel-wire.ts` 已接入单项浏览与下载。单独的目标版本无法绑定整个源与工作区。受控 dist 仍含原工具，尚缺文件面板接线。
- 缺失。多选、目录管理、watchDir 生命周期、受限预览、清单与双端复核、逐项回执。E2B 2.51 提供 watchDir/stop、makeDir、rename、remove、read(stream) 和 write。
- 保留 `e2b_read_file`、`e2b_write_file`、`e2b_upload_workspace` 的参数和结果。仅在原 Host/Client 面板、词典与共享上传保护处接线。上传复用扫描排除规则、文件预算和写锁，传输函数留作 #9 接点。只读取指定单文件，远端重名拒绝覆盖。回传无本机删除动作。

## 模块与契约

1. `src/files/` 拆分路径、读取、预览、监听、管理、比较和提交。Host 在目录变化后合并通知，断线后客户端仍可刷新。操作复核会话、授权、选中沙箱与运行状态。
2. #11 通过 `e2bSandboxPanel` 调用 `previewFile(sessionId, sandboxId, selectionId, path, signal)`，结果为 text / image / error 和内容或错误。`downloadFile(sessionId, sandboxId, selectionId, path, destinationPath, overwriteVersion, signal)` 返回 downloaded / conflict / failed / stale / cancelled。由 Client RemoteResult 包装。路径相对 `/home/user/workspace`，#11 将产物保存在该目录并传相对路径。覆盖仅能复用同一项 conflict 返回的确认凭据。预览只显示限长纯文本与签名识别的位图。
3. 比较仅展开所选目录和文件。Host 保存短期一次性凭据，绑定会话、选中沙箱、工作区根、源摘要、目标身份和版本。确认只接受清单内唯一且可写的路径。写前重新读取并核对，检测变化停止并列出剩余项。DSH FS 逐文件原子发布。取消可停止后续写入。
4. `src/client/` 拆分导航列表、操作与预览、差异确认和结果。Remote 增加参数和返回校验。离开目录、卸载或切换选择时取消旧请求和监听。目录下载保留 gzip TAR、空目录、权限和 mtime。下载读取上限 256 MiB，工作区目录创建能力受 DSH FS 后端约束，无法写入时逐项显示受阻。

## UI 示意

```text
┌ 当前沙箱详情 / 文件 · sbx-123 ──────────────── [关闭] ┐
│ /home/user/workspace/ [上级] [刷新] [上传单文件] [新建目录] │
│ ▾ output/                   大小     修改时间             │
│   [✓] chart.png            148 KiB   14:31               │
│   [✓] report.bin             4 B     14:32               │
│   [ ] ▸ empty/                                           │
│ 详情 chart.png · rw-r----- · 图片预览 / 文本预览          │
│ [预览] [下载] [回传工作区] [重命名] [删除]                │
│ 删除 /home/user/workspace/output/chart.png [确认删除] [取消] │
│ 目录为空 / 读取失败 [重试] / 监听已断开 [刷新]             │
├ 回传到工作区 · sbx-123 → /my-project ───────────────────┤
│ [✓] output/chart.png    新增                             │
│ [ ] README.md           相同 · 跳过                      │
│ [ ] src/main.ts         冲突 [查看差异] [使用沙箱版本覆盖] │
│ [ ] data/link           受阻 · 符号链接                  │
│ [确认回传已选文件] [取消]     进度 1/2                    │
│ 完成 output/chart.png · 未完成 src/main.ts 源变化 [重新比较] │
└──────────────────────────────────────────────────────────┘
```

## 测试与交接

- 本机仅做相关 Vitest 专项、行数与差异检查。覆盖 R1–R5 的成功路径及拒绝场景，含 Remote 授权、监听释放、同长度变化、失效确认和中途取消。
- 推送回读后申请 Box，预计 20 分钟。登记核对归属，独立目录从 GitHub 拉取真实分支头，记录 SHA。执行 `npm ci`、文件与面板专项、`npm test`、`npm run typecheck`、`npm run build`。取回 dist 在原 worktree 提交推送。Box 检出最终 SHA 复验，核对受控产物、未跟踪文件和包摘要，释放回读。
- Box 检查通过后申请 FIFO，明确唤醒且队首登记成功后由原执行会话独占 Desktop。安装核对实测分支包，用真实 Agent 消息生成样例并逐项检查上述操作与界面，预算 30 分钟。记录通过、未通过、未验证和证据，清理释放。通过后执行 check-pr 再创建或沿用 draft PR。仅 PR 实际冲突才纳入 main。合并和关闭另行交接。
- 实际入口及 Desktop UI 验收仍未完成。Box 复验的最终 SHA、dist 摘要及结果见下节，接下来等待调度唤醒 FIFO。

## Box 验证结果

- 第一轮 Box 复验检出候选 SHA `4434500b84fb59faa67bab671f72d2c4ebb2f944`。`npm ci`、文件专项、完整测试、typecheck 和 build 均通过，build 产生 4 个受控 dist 文件变更。
- 取回 dist 并推送后，第二轮 Box 复验检出产物 SHA `5d55a86a303fc47abf66fba62ab552411178a5f9`。`npm ci`、文件专项 78/78、完整测试 162/162、typecheck、build 和 dist 无漂移均通过。Box 报告 5 项依赖审计告警（2 moderate、3 high）。
- 文件专项 7 个测试文件 78/78 通过；全量 `npm test` 15 个测试文件 162/162 通过；`npm run typecheck` 通过；`npm run build` 通过。
- 同一最终 SHA 上重新 build 后 `git diff --exit-code -- dist` 通过。受控 dist 文件 SHA-256 为 `client.d.ts=e7a7d7e02001b7c54093da741773ff8ac0c597e47b69f0cb1aa3cbd62d3b1346`、`client.js=595198ce2f470f3e0c8c1a8db6d97a3afa7b750407e1c003c5f6d7e1146192a6`、`index.d.ts=7b565bba9d5a4c9e84c1ffa122ce09a1c71551c8b519d6aaf3d0c4930e6fc1b5`、`index.js=5ffa4206bcb1f63b28c197e54a0a84c8117595c9a1fff3fa573a77b8cae25cb2`。
- Box build 产生的 4 个 dist 文件已取回、提交并推送。之后的远端头 `d8be9939e766cab55a436153fda6451084fcf9d3` 只增加本开发文档，四份 dist 与 `5d55a86` 完全相同。真实 DSH Desktop 入口和 UI 检查尚未进行。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理与审计 | 确认任务 worktree、基线、Issue #8、#15；检查源码、测试及 dist；发现 #9 PR #25 仍 Open，与派单描述不一致 | `HEAD=origin/main=c2e1368c06c25423e7609db4082976692884d649`；#8 验收正文；#15 行显示 #8 待认领、#9 待合并；PR #25 head `f55cd587c72c61d88818f665f2d62452ea2a6d53` | 先推送本文并更新 Issue 进度；请调度确认依赖顺序 |
| 2026-12-20 | 范围澄清 | 调度确认 #9 尚未合并；本阶段只实现浏览、下载、安全、错误/UI 和专项测试；回传待 #9 主线验证后接入 | 调度会话的范围确认 | 更新本文并发布新不可变链接，然后实现非依赖模块 |
| 2026-12-20 | 下载目标设计 | 核对 DSH FS 原子写 API 无目录创建能力；目录下载采用保留条目相对路径与元数据的 TAR 归档落入工作区根目录 | `@deepseek-ai/dsh-fs` 0.3.0-rc.4 与 `e2b` 2.51.0 已发布声明 | 推送更新文档与新 Issue 链接后开始源码修改 |
| 2026-12-20 | 浏览/下载实现 | 新增目录列表、错误态、相对路径防护、二进制单文件下载、版本覆盖确认和目录 TAR；面板入口可浏览目录和显示元数据 | 新增 4 个专项测试文件；归档 smoke、TypeScript 语法检查和 `git diff --check` 通过；worktree 无 `node_modules`，Vitest 未运行 | 推送本轮实现；等待 #9 合并后接回差异回传 |
| 2026-12-20 | 分支中心流程调整 | Box 后续 fetch 本任务远端分支最新头；#9 合入并主线验证后同步 main、接回差异回传 | 调度线程确认 | 当前仅推送浏览/下载模块，最终接入回传后申请 Box |
| 2026-12-20 | 独立模块复核 | 修复归档测试中的 5 个实际 NUL 字节及路径测试中的反斜杠转义，补充沙箱祖先链接检查、畸形目录项拒绝、工作区身份复核、取消/卸载处理与生命周期错误分类 | Node TS 语法检查、NUL 扫描、TAR 和错误分类 smoke、差异空白检查通过；7 个文件专项 72/72 通过 | 推送修正和文档，等待 #9 依赖回执 |
| 2026-12-20 | 依赖状态复核 | 回读最新 main、#9 PR、Issue #9 与 #15；确认 main 新增 PR #29 和 #30 仅修改流程文件，#9 仍未合并且位于 Desktop FIFO；后续观察到 #2 释放转待修复、#3 使用 Desktop、#9 继续排队 | `origin/main=caa13f180b611edabe942f82ad5ccf3a069a018b`；`git diff c2e1368..origin/main --name-only` 仅 6 个流程文件；PR #25 OPEN/DRAFT、无 mergeCommit；FIFO 回读为 #2 已释放/待修复、#3 使用中、#9 排队 | 等 #9 合并和主线验证后同步 main，接回差异回传 |
| 2026-12-22 | 恢复 | 纠正旧方向和排除项，解除 #9 等待，原执行会话负责分支验收 | Issue #8 正文、调度派单、原分支审计 | 推送本版矩阵和示意后实施 |
| 2026-12-22 | 文件模块实现 | 接入目录管理和监听、图片与文本预览、单文件上传、四态比较和逐项确认。沙箱目录回传展开至文件，空目录可通过 TAR 取回。每个可写路径仅消费一次，令牌 5 分钟有效 | 复用相同锁文件对应的已有依赖，10 个相关测试文件 118/118 通过，含 SandboxDetails 事件、Remote 授权、双端变化、部分失败与取消。临时依赖链接已移除 | Box 复验并回收 dist，随后申请 FIFO |
| 2026-12-22 | Box 验证与产物 | main1 从 GitHub 检出候选 `4434500b84fb59faa67bab671f72d2c4ebb2f944`，npm ci、专项 78/78、全量 162/162、typecheck 和 build 通过；受控 dist 已取回并提交，最终 SHA `5d55a86a303fc47abf66fba62ab552411178a5f9` 复验通过，dist 无漂移 | 最终 SHA 的专项 78/78、全量 162/162、`npm run typecheck`、`npm run build`、`git diff --exit-code -- dist`；4 个 dist SHA-256 见 Box 验证结果。CLI 仅映射 main3，未切换；用 main1 MCP 分段取回补丁 | 更新进度和 #15 后释放 main1，申请 Desktop FIFO |
| 2026-12-22 | Box 复验时序校正 | 第一轮验证 `4434500`，取回并提交 dist 后第二轮验证 `5d55a86`。远端 `d8be993` 只增加本开发文档，四份 dist 与 `5d55a86` 一致 | 两轮 Box 记录均为 npm ci、专项 78/78、全量 162/162、typecheck、build；第二轮另通过 dist 无漂移。`d8be993` 仅文档差异 | 同步 Issue/#15 为待验收，dispatch 回 ready，等待 Desktop 唤醒 |
