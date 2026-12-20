# Issue #9 开发文档

- 任务码  `77798dbd`
- 基线  `origin/main` `81b4d5662a254758494ddf4658f8e91de4ebccd5`
- 最新主线同步审计  `origin/main` `e8778778026f90f10ec5cefbb2028f720ad9852a`，已包含 PR #32（#12）和 PR #33（#5）
- 分支  `codex/issue-9-77798dbd`
- Worktree  `/Volumes/DATA/work-space2/com.waitylyou/e2b-issue-9-77798dbd`
- 执行会话  `执行会话 #9 · 大文件上传 · 77798dbd`
- 文档状态  最新 origin/main e8778778026f90f10ec5cefbb2028f720ad9852a 已在原分支合入。panel-details.tsx 已保留上传摘要及 #12 selector/#5 TaskMenu，client dist 冲突暂用 #9 旧产物保留并等待 Box 生成。上传与面板专项 63 项、typecheck、diff check 本机通过，待推送候选并申请 Box。[首轮验收证据](https://github.com/admintertar/dsh-e2b-sandbox/issues/9#issuecomment-7879944589)

## 需求目标

为现有 `e2b_upload_workspace` 兼容阿里云极速版单次请求体上限。保持单文件 64 MiB、整个工作区 256 MiB 和 10,000 个文件限制。新文件与经过 Agent 明确确认的覆盖共用安全传输、暂存、组装、校验及替换流程。

Issue #9 的通过范围包括小文件、略低于 32 MiB、32 MiB、40 MiB、64 MiB 和超出插件单文件上限的输入；成功数据需逐字节一致。传输或校验中断时，原目标需保持不变，尽力清理临时对象，报告确认传输字节及已成功、失败或取消的文件。之后重试必须重新扫描并校验远端冲突。保留既有敏感路径过滤、目录/符号链接保护、指纹检查和覆盖确认。文档明确请求体限制和单文件上限是不同约束。

## 需求矩阵

| 编号 | 需求 | 实际入口 | 通过标准 | 失败标准 | 所需证据 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 支持不同文件大小并逐字节一致 | `e2b_upload_workspace` 新文件上传 | 小文件、32 MiB-1 byte、32 MiB、40 MiB、64 MiB 到目标文件的 bytes 完全相同，每次发送不超过 8 MiB | 内容不一致、越过任一限制或单块触发请求体上限 | 深圳实测 37 B、32 MiB 减 1 B、32、40、64 MiB 逐字节一致，专项核对块大小 | 通过 |
| 2 | 超出插件单文件限制时拒绝 | 工作区扫描入口 | 64 MiB + 1 byte 在任何远端文件写入前返回清晰错误 | 开始远端写入或替换目标 | 深圳实测扫描拒绝，专项验证零写入 | 通过 |
| 3 | 新增和确认覆盖共用传输策略 | 初次上传与 `overwrite_scan_id` 确认入口 | 两种路径均调用同一暂存、分块、组装、哈希校验和替换流程 | 覆盖路径直接整块写或绕过检查 | 深圳实测 40 MiB 新增和确认覆盖，专项核对共用分块路径 | 通过 |
| 4 | 中断、失败及取消不破坏原目标 | 每文件分块/组装/验证/替换生命周期 | 替换前失败保留原文件，临时对象清理，结果含确认字节和部分文件结果 | 临时文件残留未报告、原目标变更或已完成文件被误报 | 自动化覆盖块间 abort、第二块写失败、校验失败、清理及先完成文件；新增同一确认中先完成首文件、后续 verify 失败的回归。真实 DSH 受控用例待验 | 自动化通过，真实受控失败待验 |
| 5 | 重试重新校验冲突 | 新调用及覆盖确认入口 | 失败后旧确认不可重放；新扫描比较本地清单和远端目标指纹，目标变化时拒绝写入 | 使用旧确认覆盖变化的目标 | 深圳实测旧确认及重放被拒，重扫后仅替换指定文件 | 通过 |
| 6 | 保留工作区限制与安全保护 | `collectFiles` 和现有确认流程 | 总量 256 MiB、10,000 文件、敏感名称过滤、链接/越界防护和显式覆盖确认仍有效 | 任何限制或确认可绕过 | 深圳实测 256 MiB 加 1 B 被拒、敏感文件过滤及覆盖保护，10,000 文件上限沿用扫描检查，未直接测文件数边界 | 通过 |
| 7 | 说明双重容量限制 | 英文/中文 README 和需求文档 | 说明每次请求的安全分块大小与每文件 64 MiB、工作区 256 MiB 限制分别作用 | 把分块限制误表述为单文件上限，或遗漏既有上限 | 双语 README 和需求文档已核对 | 通过 |
| 8 | 运行中进度和失败展示 | 会话面板 → E2B 沙箱 → 当前操作 | 展示确认字节与阶段，或准确的失败终态和已完成项 | 只显示耗时或把部分失败显示为成功 | 客户端专项覆盖运行进度和失败终态；前轮 Desktop 未捕获字段。本轮在真实 DSH 失败调用期间展开详情并检查最终摘要 | 自动化通过，真实面板待验 |

## 基线实现审计

### 已实现

- `src/tools/workspace-upload.ts` 注册 `e2b_upload_workspace`，依赖 `src/tools/workspace-upload/upload.ts` 执行扫描、上传及确认覆盖。
- `file-scan.ts` 遍历当前 DSH 工作区，排除常见凭据和私钥文件、符号链接和越界路径，检查单文件、总字节和文件数限制，并为每个文件计算 SHA-256。限制常量在 `types.ts`，单文件为 64 MiB，工作区总量为 256 MiB，文件数为 10,000。
- `manifest.ts` 比较源清单。`remote-files.ts` 流式读取并计算远端文件指纹，检查目录组件并比较远端清单。
- 覆盖确认绑定会话、沙箱、工作区根、源指纹和目标远端指纹，十分钟过期且单次消费。确认只允许准确列出的重复路径。
- `src/tools/locks.ts` 提供按 sandbox 的写锁，并由 workspace upload 和 `e2b_write_file` 共用。
- `test/tools.upload.test.ts` 覆盖重复检测、确认、过期、并发消费、目录冲突和敏感路径筛除。

### 基线部分实现

- 当前新文件和确认覆盖均用一次 `sandbox.files.write` 写整个 Buffer。扫描也读取整文件并校验哈希，因此本地 64 MiB 限制不能保证阿里云单个 HTTP 请求满足 32 MiB 限制。
- 现有结果报告整文件完成数和路径，尚无已确认分块字节、单文件部分状态和失败后的清理结论。
- `dist/index.js` 是发布入口，当前打包上传实现仍为整块写入。构建是否更新产物需在 Box 检查。

### 基线缺失

- 低于请求体限制并留有封装余量的分块写入。
- 对远端临时数据的组装、长度和 SHA-256 校验，以及校验后替换目标。
- 失败/取消清理暂存对象并保留原正式目标的处理和结构化部分结果。
- 32 MiB 边界、40/64 MiB 内容一致、故障注入、取消和确认后冲突复核测试。

### 本轮实现与快速验证

- `transfer-file.ts` 以每请求最多 8 MiB 的数据写入唯一临时块，在同目录使用 `cat` 组装临时文件、流式读取校验长度及 SHA-256，再用 `mv -fT` 替换正式目标。重新核对目标指纹后再次检查 session workspace 和取消状态；`-T` 将目标按文件路径处理，避免并发目录创建把组装文件移入目录。新文件和确认覆盖都调用相同单文件传输器。
- 结果增加 `confirmed_bytes` 和 `failed_files`，逐文件记录状态、阶段、失败原因及临时清理失败路径。分块/组装/验证失败和取消保留已确认字节与此前成功文件。覆盖确认失败后已消费，需重扫并核对冲突。
- 本地专项 `./node_modules/.bin/vitest run test/tools.upload.test.ts` 通过 30 项，覆盖小文件、32 MiB-1 byte、32 MiB、40 MiB、64 MiB、64 MiB+1、逐字节一致、确认覆盖、分块/组装/校验/取消/清理故障、先前完成文件的部分结果、失败后重新扫描重试、最终指纹期间切换 workspace 及目标目录竞态。
- 本地静态检查 `./node_modules/.bin/tsc --noEmit -p tsconfig.json` 与 `git diff --check` 通过。为快速验证复用相邻主 worktree 现有依赖，没有在本任务安装依赖。
- 独立复核发现最终远端指纹读取期间可能切换 workspace，以及目标在最终检查后变为目录时 `mv` 可能误移文件。修补后本地上传专项通过 30 项，typecheck 与 `git diff --check` 通过。

### Box 首轮验证与产物

- main1 在 `/workspace/e2b/9-77798dbd` 从 GitHub fetch 分支并 detached checkout 候选 SHA `b57a345a99d1187edd446bb46187ef0075ac2f65`，tree 为 `d2d24b69836647193df88a5ac261714fecbfca33`。
- Box 环境为 Node `v24.21.0`、npm `11.19.0`。`npm ci` 成功，npm 报告 5 项已知审计发现，其中 2 项 moderate、3 项 high，本轮未自动修改依赖。
- `./node_modules/.bin/vitest run test/tools.upload.test.ts` 通过 28 项，`npm test` 通过 8 个测试文件和 66 项，`npm run build` 的 `tsc --noEmit -p tsconfig.json` 与 tsdown build 均通过。
- 构建更新仅涉及 `dist/index.js`。Box 文件大小为 1,147,676 字节，SHA-256 为 `305cb59e2e6b0a78218dd47e80faa57e509f0fac2e7d05a1ddc67ac0745a2b5a`。已从 Box 取回，压缩包和解压后文件均通过摘要核对。
- 本机 Box CLI 登录后只列出 main3，未用于访问此任务的机器。`dist/index.js` 通过分配 Primary 连接的 main1 shell API，以 gzip/base64 分块取回并校验压缩包及解压文件摘要。
- 首轮候选 `b57a345a99d1187edd446bb46187ef0075ac2f65` 之后的并发边界修订已经推送。

### Box 修订候选验证与产物

- main1 从远端 fetch 修订候选 `dc996a8b22a2c2610dd251f661a56fd4608111c3` 并 detached checkout，tree 为 `57ed9fbccb58045fbd7792bec4d954cee111c153`。#15 行输入 SHA 已同步。
- `npm ci` 成功。上传专项通过 30 项，`npm test` 通过 8 个测试文件和 68 项，`npm run build` 中的 typecheck 与 tsdown 均通过。
- build 更新仅涉及追踪文件 `dist/index.js`，大小 1,147,763 字节，SHA-256 为 `6a0429e0bc16b52ffacf0123ffa5caab5fba812b9f137d6f58d58ec4ca4d0302`。gzip 传回及解压后的文件摘要均与 Box 端一致。
- `dist/index.js` 已纳入本地 worktree。推送包含 dist 和验证记录的新最终 SHA 后，main1 仍需从 GitHub fetch 并重跑专项、全量测试和 build/typecheck，确认产物不漂移。

### 最新主线候选 Box 验证

- main1 在 `/workspace/e2b/9-77798dbd` 从 GitHub fetch 并 detached checkout `eeb02d5a5ff3f7ea9b76201cab1884a9f53a6213`，tree 为 `6edd5ebb8c7496cdce717267b9f08037c8083891`。Box 和本地 SHA/tree 一致，Box 工作树检出时干净。
- `npm ci` 在 Node `v24.21.0`、npm `11.19.0` 成功。npm 报告 5 项依赖审计发现，其中 2 项 moderate、3 项 high，本轮未改依赖。
- 上传专项通过 30 项，`npm test` 通过 8 个测试文件和 68 项，`npm run build` 中 typecheck 和 tsdown build 均通过。
- build 后 `dist/index.js` 为 1,147,763 字节，SHA-256 `6a0429e0bc16b52ffacf0123ffa5caab5fba812b9f137d6f58d58ec4ca4d0302`，与提交产物相同。Box 工作树保持干净，无构建漂移。
- 含本段验证记录的文档提交 SHA 仍须由 main1 fetch 并重复专项、全量测试、build/typecheck 与产物核对。该精确 SHA 结果将在最后的 Issue 进度评论记录，避免验证后继续修改分支提交。

### Issue #4 合入后的主线同步

- 最新 `origin/main` 为 #4 合并提交 `c2e1368c06c25423e7609db4082976692884d649`，其父提交包含先前同步的 `2e30be67740d33f797bcce035196c69ed88f82e5`。该主线更新包含 #4 的 lifecycle、runtime、panel、tool 和构建产物变更，并触及 `src/tools/workspace-upload/upload.ts` 与 `test/tools.upload.test.ts`。
- 在专属分支执行 `git merge --no-edit origin/main`，Git 自动合并 `dist/index.js`、`src/tools/workspace-upload/upload.ts` 和 `test/tools.upload.test.ts`，无冲突。合并提交为 `1c947f4300fed5f2b87f19a2361eb32c6a533759`。合并结果保留 #4 的 sandbox 选择包装、#9 的原子分块上传调用、上传测试 mock 和两个功能的构建包。
- 合并后本机上传专项 `30 passed`、`tsc --noEmit -p tsconfig.json` 和 `git diff --check` 通过。本机未运行完整测试或构建。
- 合并提交推送并登记新 SHA 后，由调度分配的 Box 对最新分支 SHA 运行 `npm ci`、上传专项、`npm test`、`npm run build`（含 typecheck）和 `dist/` 不漂移核对。

### Issue #4 同步后 Box 复验

- main2 在 `/workspace/e2b/9-77798dbd` 从 GitHub 克隆专属分支最新远端头 `e8c8db51c688e18ebecadc9bb5138b8081f016c0`，tree 为 `36f07257b0da30b9b12ee7cce79e442a8aa751da`。检出头与远端 branch tip 一致。
- `npm ci` 在 Node `v24.21.0`、npm `11.19.0` 成功。审计结果为 5 项，其中 2 项 moderate、3 项 high。
- `./node_modules/.bin/vitest run test/tools.upload.test.ts` 通过 30 项。`npm test` 通过 8 个测试文件、96 项。`npm run build` 内的 typecheck 和 tsdown build 均通过。
- build 前后 4 个已跟踪 dist 文件没有变化，`git diff --exit-code -- dist` 通过。`dist/index.js` 为 1,158,312 字节，SHA-256 `29a0463a1708b14cf4c9d38bca30f78a5fade3a45aa8a292e30dd12025123f2e`。
- tsdown 生成了 4 个被 `.gitignore` 忽略的 source map 文件。它们不是跟踪产物，Box 工作树的 `git status` 干净。当前记录作为纯文档提交追加到已验证分支头，按调度要求不另行重复 Box 测试。

### PR #29 验收流程同步

- 最新 `origin/main` 为 `874bc8582fbec69576fb9e2085245be76b86b455`。PR #29 只修改 `issue-development`、`issue-orchestrator` 和两个 `verification` 队列脚本，没有应用源码、测试、dist、锁文件或构建配置改动。
- 已将最新主线无冲突合入 Issue #9 分支，merge commit `00a123f0608fe4c865ba8284b1af8cfeeced36e9`。该同步提供当前执行会话在远端执行分支上登记并完成预合并 Desktop 验收所需的 `verification.py`。
- 该合并不改变 Box 已验证的 Issue #9 产品代码和四个 dist 文件。Desktop 验收会从推送后的专属分支构建并安装插件。

### 首轮预合并 Desktop 验收与返修审计

- 首轮分支头 273a762，安装包 SHA-256 为 eab66a5a8b5d3eb23e4805c7e7db317266e0a6170278c9a5c4e23d54477dd522。真实 DSH Agent 使用阿里云极速版 cn-shenzhen、code-interpreter-v1。五个合法文件共确认 176,160,804 B。三个测试沙箱已销毁，Desktop 已退出。[逐项记录](https://github.com/admintertar/dsh-e2b-sandbox/issues/9#issuecomment-7879944589)
- transfer-file.ts 在 SDK 写入返回后计数，upload.ts 汇总结果。源码和 dist 只在结束时返回字节。DSH 对已启动调用等待执行结束，取消时返回 ABORTED，Agent 可能收不到分块和清理结果。
- tracking.ts 收到 abort 就结束活动，partial 落入成功分支。面板终态保留四秒，详情只渲染运行中的活动。复用现有按会话授权的 watch 快照流，保留实际完成数和清理结果。

### 当前返修实现与局部检查

- PanelActivity 通过现有按会话授权的 watch 快照流携带阶段、当前文件和累计确认字节、完成/失败/取消数及清理失败数。活动由 session 与必需的 callId 定位。快照不包含文件路径、哈希、scan ID、内容或凭据。
- transfer-file.ts 在每次 SDK 分块写入应答成功后更新确认字节，并发送组装、校验、目标复核、替换和清理阶段。新文件和确认覆盖共用同一进度通道与结果汇总。tracking.ts 对上传取消先记停止请求，等待工具完成在途应答和临时清理后再生成终态。partial 现在映射为现有失败状态。
- 面板双语详情显示当前阶段、文件和累计确认字节、完成数，以及失败、取消和清理失败的终态计数。迟到的停止请求保留实际完成状态。失败和取消摘要保留 30 秒，selection generation 切换仍沿用面板删除旧活动的既有行为。
- 本地上传、PanelState、Panel Remote 和客户端面板专项共 4 个测试文件、60 项通过。tsc --noEmit -p tsconfig.json 与 git diff --check 通过。未运行全量测试或构建。
- 原候选在本地上传、PanelState、Panel Remote、客户端面板 4 个专项文件 60/60 通过，typecheck 和 diff check 通过。合入 origin/main 23dd80d 的 PR #31 仅改 3 个 issue-* skill 文件，没有触及应用代码、测试和 dist。
- 既有故障注入已能复现第二块写入失败、首块成功后的 AbortSignal、先完成文件再取消、verify 阶段 assembled hash 不匹配、清理失败及重新扫描后重试，位置见 test/tools.upload.test.ts 第 207–390 行。
- DSH 实机前轮三次点击 Stop 时工具仍完整返回成功，不能据此认定取消已送达。依赖锁中的 DSH tool dispatcher 在工具 Promise 完成后再检查 abort signal，进度 Remote 使用最新快照，短暂阶段可能被下一帧合并。

## 修改范围

### 纳入本任务

- 同步最新主线时保留 #12 的无沙箱选择器及 #5 的后台任务入口和 Remote 注入，不让上传详情合并覆盖这两项功能。

- 返修覆盖 src/tools/tracking.ts、src/panel.ts、src/panel-types.ts、src/client/ 中的面板投影、详情和中英文文案，以及上传与面板专项测试。沿用现有上传工具、DSH 停止入口和会话授权。

- `src/tools/workspace-upload/`：提取共享的单文件上传工作流和临时对象清理，沿用现有扫描、指纹及确认流程。
- `src/tools/workspace-upload/transfer-file.ts`：8 MiB 文件分块、唯一临时对象、组装、流式长度/hash 校验、同目录替换和清理。
- `src/tools/workspace-upload/upload.ts`：沿用锁/扫描/指纹/覆盖 token，集中处理新文件与确认覆盖，并在部分失败时回传字节和逐文件结果。
- `src/tools/workspace-upload.ts`：工具说明和 schema 增加请求块提示、确认字节与逐文件失败详情。
- `test/tools.upload.test.ts`，必要时新增专门测试文件，每个测试文件不超过 600 行。
- `README.md`、`README.zh.md`、`docs/requirements/e2b-sandbox-plugin-requirements.md`：记录请求分块和单文件/工作区限制的区别。
- Box 构建若修改受版本控制的 `dist/index.js` 或声明文件，取回对应构建产物并与源码和测试同提交。

### 共享入口接线

- 合并主线后人工解决 src/client/panel-details.tsx 冲突，保留上传运行/终态摘要、无沙箱选择器、TaskMenu 及其注入。dist/client.js 和 dist/client.d.ts 由 Box 构建生成，不人工拼接。

- 复用 `uploadWorkspace` 当前的 sandbox 写锁和 `collectFiles` 扫描清单。新增和确认覆盖的文件只传入同一单文件上传函数，避免两套分块与恢复策略。
- 每个文件写入随机、不可碰撞的远端暂存块。每次 SDK 写请求最多 8 MiB 文件数据，为 32 MiB 请求体封装留余量。沙箱内使用带安全引用的 `cat` 在目标目录生成同目录临时文件，Host 流式回读验证文件长度和 SHA-256，再用同目录 `mv -f` 原子替换正式路径。替换前重新检查源工作区状态和远端目标指纹。
- 对每文件记录临时空间、成功确认的分块字节、最终是否替换、错误阶段和清理结果。已替换文件保留为成功，失败文件与后续部分结果用现有工具结果结构返回；取消时先尝试不受已取消 signal 约束的短时清理，再返回已完成与部分字节状态。
- 避免在日志、工具输出和文件名之外暴露会话路径、凭据或临时 token。临时名使用随机标识，不从用户文件名拼接 shell 命令。

### 明确排除

- 不添加生产环境故障开关。真实 DSH 受控故障仅运行一次沙箱端 watcher，限定唯一目标目录的第一个 8 MiB 上传临时块，写完后改动首字节并退出，使既有完整性校验在 verify 阶段失败。watcher 有短超时、单次触发，标记位于工作区之外。

- 修改其他供应商策略、总量和文件数限制、凭据、全局文件工具权限或其他 Issue 的模块。
- 扩展到压力测试、额外操作系统/服务商矩阵或对 Aliyun API 之外的网络上传方案。

## 模块和接口设计

1. `upload.ts` 继续负责选择沙箱、工作区扫描、写锁、覆盖令牌消费以及源/目标清单复核。确认流程在每个文件上传开始前再次比较预期目标指纹。失败后确认令牌仍已消费，重试需重新扫描。
2. 单文件传输器接收已检查的本地文件、正式目标、预期旧目标指纹和 `AbortSignal`。它以固定大小切片发送至唯一 staging 路径，累计 SDK 明确成功的块字节。
3. staging 块和正式目标位于同一远端文件系统。沙箱内用 `cat` 组装到正式路径同目录的临时文件。对该文件重新读取，按 64 MiB 允许上限计算长度及 SHA-256，结果必须与本地扫描清单相同。
4. 组装与核验通过后，重新确认正式路径仍符合上传类型的期望状态。对新文件要求目标缺失。对覆盖要求目标仍为扫描确认的普通文件且长度与哈希不变。通过同目录 `mv -f` 替换，避免逐块写正式目标。
5. 任一步替换前失败时，正式路径尚未替换且保留原内容。`finally` 尝试清理本次生成的临时块和组装文件。报告结构含总确认字节、已替换路径、失败路径/阶段和临时清理状态。清理本身失败须明确呈报临时路径与失败状态，重试仍要求重新扫描冲突。
6. 请求分块值和单文件上限单独命名、单独校验。64 MiB 限制仍在扫描阶段拒绝超限文件，256 MiB 总量及 10,000 文件限制继续由 `collectFiles` 管理。
7. 两种上传路径共用进度汇总，按会话和调用 ID 更新本次活动。只统计实际传输候选，确认字节来自 SDK 成功应答，文件完成数来自最终替换结果。面板仅接收阶段、字节和计数。路径、错误明细保留在工具结果中。
8. 上传收到停止信号时先标记停止请求，等待在途应答及清理，按实际结果结束活动。已完成替换的文件计入成功。部分失败标为上传未完成，清理错误单列。失败及取消摘要最多显示 30 秒，沿用新活动、切换选择和清理会话时撤下旧结果的规则。

## 保留行为

- `e2b_upload_workspace` 的工作区入口、目标 `/home/user/workspace`、默认跳过重复路径及工具整体状态约定。
- 同沙箱写操作锁、工作区选择校验、沙箱选择稳定性、源 SHA-256、远端普通文件类型和父路径安全检查。
- 64 MiB 单文件、256 MiB 总量、10,000 文件、敏感文件筛除和符号链接/路径保护。
- 用户精确指定覆盖路径、确认令牌单次消费与过期、工作区或远端指纹变化时拒绝旧确认。
- 其他服务能力未知时保留已有 E2B SDK API，不将 32 MiB 行为推广为所有服务商都保证的限制。

## UI 示意图

Agent 工具返回逐文件明细。运行中的进度及停止后的结果摘要展示在现有 E2B 会话面板内。

```text
Agent 工具：e2b_upload_workspace
  扫描本地工作区 → 排除敏感项 → 检查文件/总量限制
       │
       ├─ 发现冲突 → 返回 scan_id 和精确路径 → Agent 确认覆盖
       │                                      │
       │                                      └─ 重验源和远端指纹
       │
       └─ 每个文件共用传输器
            [8 MiB 块] → [8 MiB 块] → [余块]
                  → 沙箱临时组装 → 长度/SHA-256 校验 → 原子替换
                                                   │
        成功结果 ← 文件数/确认字节/路径 ────────────┤
        失败结果 ← 已完成文件/部分字节/清理状态 ← 中断、失败或取消
```

~~~text
会话面板 → E2B 沙箱 → 当前操作
  上传工作区 · 分块传输                  [DSH 停止]
  文件 2 / 3    已确认 24 MiB / 40 MiB
  累计已确认 32 MiB · 已完成 1
       ├─ 组装 → 校验 → 复核目标 → 替换 → 清理 → 已完成
       ├─ 停止请求 → 等待清理 → 已取消
       │    累计已确认 32 MiB · 已完成 1 · 已取消 2
       └─ 上传未完成 · 分块传输
            已完成 1 · 失败 1 · 清理失败 1
            查看工具结果 → 重新扫描并确认冲突
~~~

## 测试计划

| 层级 | 场景 | 命令或入口 | 通过标准 | 环境 |
| --- | --- | --- | --- | --- |
| 快速检查 | 原上传扫描、路径保护、覆盖确认 | `npm test -- test/tools.upload.test.ts` | 既有用例通过 | 本机轻量测试 |
| 快速检查 | 小文件、32 MiB-1 byte、32 MiB、40 MiB、64 MiB 逐字节一致；检查每次写不高于块阈值 | 上传工具测试与分块 SDK mock | 各大小正确、块请求不超过 8 MiB | 本机轻量测试 |
| 快速检查 | 64 MiB+1、总量及敏感文件保护 | 上传工具测试 | 远端写入前拒绝超限，其他原限制保持 | 本机轻量测试 |
| 快速检查 | 新增与覆盖的同一传输器、目标原子替换 | 写入调用序列及内存文件系统 mock | 两入口共享流程且 workspace 切换或目标目录竞态时停止替换 | 本机轻量测试 |
| 快速检查 | 分块失败、组装/校验失败、取消、清理失败和部分结果 | SDK/命令 fault injection | 已提交目标可识别，未替换目标字节不变，临时清理状态与确认字节正确 | 本机轻量测试 |
| 快速检查 | 失败后远端冲突改变，再扫描重试 | 扫描确认集成测试 | 旧 token 不可重放，新调用发现目标变化并拒绝覆盖 | 本机轻量测试 |
| Box 专项 | 修订候选上上传流程相关检查 | `./node_modules/.bin/vitest run test/tools.upload.test.ts` | 30 项通过 | main1 上修订候选 `dc996a8b22a2c2610dd251f661a56fd4608111c3` 已通过 |
| Box 全量 | 锁文件依赖、完整测试、类型和构建 | `npm ci`、`npm test`、`npm run build` | 8 个文件 68 项通过，typecheck/build 通过 | main1 上 `eeb02d5a5ff3f7ea9b76201cab1884a9f53a6213` 已通过 |
| Box 产物 | build 更新的追踪文件与构建输入一致 | 比较 Box 产物 SHA 并取回 `dist/index.js` | 取回内容与 Box SHA 相同，大小 1,147,763 字节 | dist 已提交并在 `f40af799b48d96260f924f03c9ca2ac4b23d8e18` 复验通过 |
| Box 复验 | 包含 #4 合入主线后的专属分支头 | Box 从 GitHub 获取最新分支头，运行 `npm ci`、上传专项、全量测试和 build/typecheck，比较产物 | 上传专项 30 项、全量 96 项、typecheck/build 通过，跟踪产物不漂移 | main2 已在 `e8c8db51c688e18ebecadc9bb5138b8081f016c0` 通过；后续仅文档记录提交未重复验证 |
| 返修专项 | 新增及覆盖应答、停止、清理失败、部分成功及迟到的取消 | 上传工具、PanelState 和客户端面板专项 | 确认字节随应答增长，清理完再显示取消，部分失败有准确状态，旧快照隔离 | 本机 60/60 通过；main3 对候选 `457a4b56c2a49a46cd056d650736b1dc5126ae10` 的 Box 专项 60/60 通过 |
| 返修 Box | 最新专属分支 | npm ci、上传与面板专项、npm test、npm run build（含 typecheck）、dist 核对 | 取回并核对变更产物，推送后复验无漂移 | main3 最终 SHA `05844f11932dbb2ebe7c913bda71783a3d1aa29d` 的专项 60/60、全量 102/102、build/typecheck 通过；四个 dist 摘要与提交一致，工作树干净 |
| 快速检查 | 精确故障点映射到结果阶段 | 上传与面板专项 | 第二块 write 失败对应 chunks；块间 AbortSignal 对应 cancelled；assembled hash 不匹配对应 verify；清理故障单独报告 cleanup。一个确认请求中首文件完成、次文件 verify 失败并重扫成功 | 本机 4 个专项文件 63 项通过 |
| 真实 DSH 受控故障 | 两个已有冲突按指定顺序确认，小文件先完成，大文件首块一次性完整性失败 | 真实 Agent 扫描、确认、上传；沙箱 watcher 只操作唯一测试目录和临时首块，面板详情事先展开 | 返回 partial、已完成路径、失败阶段和确认字节；旧 sentinel 不变、无本次临时项；重扫生成新 scan_id 并重新发现冲突。记录为受控校验失败，不称为 Stop 取消 | Desktop 获 FIFO 后执行 |
| 真实面板 | 一次受控失败调用的进行中字段或终态摘要 | 会话面板 → E2B 沙箱 → 当前操作 | 确认字节/阶段可见，或终态准确显示失败阶段、已完成和失败计数；无需逐帧截图 | Desktop 获 FIFO 后随同一调用检查 |
| Desktop 复验 | 已验证安装包、真实 Agent、面板与受控传输故障 | 调度给新验证码入 FIFO，只有收到调度明确唤醒后执行。受控范围限定唯一临时沙箱与一个目标首块 | 目标一沿用首轮边界字节证据。目标二区分真实 Stop 取消和受控 verify 失败，并核对旧文件、已完成路径、清理和重扫。目标三检查确认字节与阶段或准确失败终态 | Box 通过并由调度入 FIFO 后 |

## 云沙箱验证计划

- 最新复验基线为 origin/main e8778778026f90f10ec5cefbb2028f720ad9852a，已含 PR #32/#12 与 PR #33/#5。PR #25 现需把该提交纳入专属分支。
- merge-tree 预演定位三个冲突：src/client/panel-details.tsx、dist/client.js、dist/client.d.ts。面板详情保留 #12 selector、#5 TaskMenu 和 #9 上传摘要。dist 客户端文件由 Box build 重生成。
- 纳入最新主线后，Box 从 GitHub fetch 专属分支最新头，在 /workspace/e2b/9-77798dbd 运行 npm ci、上传/PanelState/Panel Remote/客户端专项、npm test、npm run build（含 typecheck），核对 tracked dist。若取回产物并提交，再让 Box 对最终 SHA 重跑全部命令及 dist 核对。只有最终 SHA 通过后才通知调度安排新的 Desktop FIFO 项。

- 用途为依赖安装、专项及全量测试、类型检查、build 和追踪产物核对，目标约 10–20 分钟。最新返修轮由调度将 main3 分配到 #15，并通过 `sandbox.py start/check` 回读。
- 任务目录 `/workspace/e2b/9-77798dbd`。Box 从 GitHub fetch `codex/issue-9-77798dbd` 并先后 checkout 候选 `b57a345a99d1187edd446bb46187ef0075ac2f65` 和修订候选 `dc996a8b22a2c2610dd251f661a56fd4608111c3`。
- 候选 SHA `b57a345a99d1187edd446bb46187ef0075ac2f65` 上的 `npm ci`、28 项上传专项、`npm test` 的 66 项和 `npm run build` 均通过。build 更新了 `dist/index.js`，已核对摘要并取回。
- 新增 workspace 复核与目标目录竞态保护后，本地专项 30 项通过，typecheck 和 `git diff --check` 通过。修订候选的 30 项专项、68 项全量测试和 build/typecheck 均通过，更新的 `dist/index.js` 已取回。
- PR #29 流程变更合并提交 `00a123f0608fe4c865ba8284b1af8cfeeced36e9` 已同步到专属分支，只含验收流程文件，不改变应用源码、测试和 dist。Box main2 在 #4 合入后代码分支头 `e8c8db51c688e18ebecadc9bb5138b8081f016c0` 通过上传专项、全量测试、build/typecheck 和 dist 核对。现在使用同步后的 `verification.py` 登记本机分支验收。源码只从远端 Git 拉取，本地未上传源码归档。
- 返修分支 head `457a4b56c2a49a46cd056d650736b1dc5126ae10` 已由 main3 从 GitHub fetch 并精确 checkout，tree 为 `e87e61fcb3d20ef4e2ece6d60fc9aa93278d98e3`。上传和面板专项 60/60、全量测试 102/102、`npm run build`（含 typecheck）通过。第二次独立 build 也通过，生成的四个追踪产物已取回并逐个核对 SHA-256。`npm ci` 成功，npm audit 报告 2 moderate 和 3 high 项。
- main3 生成的 dist 摘要分别为 `dist/client.d.ts` `fb97404c0d3e8a84aa1cc0e16c21be48e336746a09f437ab7815ac5f2b8bde8b`、`dist/client.js` `0890063653018c1e4e94238661b6670f36fd17e1a7f9befb3eee2997a7f70032`、`dist/index.d.ts` `ee545846c0ded277243afb6e8f1f3abab80ee9cb1496823981b72d8bdeaa7496`、`dist/index.js` `ff67a3c18460639e1509e8a9db06c8b26648c02b765c8cba957e62f562e28c61`。构建前次运行留下的四项 dist 变化已核对并保留，构建再次运行后摘要一致。
- 最终 SHA `05844f11932dbb2ebe7c913bda71783a3d1aa29d` 在 main3 从 GitHub fetch 后精确 checkout，tree 为 `d7915afc3119d77a310d6224340f6af566b6cdbe`。`npm ci`、上传与面板专项 60/60、`npm test` 8 个文件 102/102、`npm run build`（含 typecheck）通过。build 后上述四个 dist SHA 与提交对象一致，`git status` 干净。npm audit 报告 2 moderate 和 3 high 项，依赖锁文件未修改。main3 已释放并回读空闲。
- 验证结束后停止进程、清理本轮临时传输文件、按 #15 release 并回读空闲。draft PR 前记录 Box 别名、最终验证 SHA、命令结果和产物核对结论。

## 风险和未验证项

- 更正前轮 Box 记录：代码通过 SHA 为 05844f11932dbb2ebe7c913bda71783a3d1aa29d；e71147d6ac62c2640da9b2ca4ae02c0d17ea6e69 是后续纯文档提交，没有源码、测试或 dist 变化。本轮主线合并会改变源码及客户端 dist，需要重新 Box 验证。
- FIFO 项 9fc465f6e959c204 / v77798dbdr2 已 inconclusive 释放。三次真实 64 MiB 覆盖成功，停止信号何时到达未知，不能判定为取消通过或失败。返修后需要新 cycle 和新验证码，执行会话等待调度唤醒。
- 受控 watcher 只证明真实上传过程中的暂存块校验失败、原子目标保护、部分结果、确认字节、临时清理和重扫。它不证明 DSH Stop AbortSignal 已到达。既有自动化精确覆盖 test/tools.upload.test.ts 中 afterWrite abort、第二块 write 失败、前一文件成功后下一文件取消、清理失败及 verify 失败。
- 本次三方预演只发现 src/client/panel-details.tsx、dist/client.js 和 dist/client.d.ts 三个冲突。客户端源文件须保留 #12/#5 新功能及 #9 上传进度/终态，两份 dist 等 Box 构建生成。

- main3 上返修最终 SHA `05844f11932dbb2ebe7c913bda71783a3d1aa29d` 的专项、全量测试、build/typecheck 和 dist 不漂移核对已通过。本轮 Desktop FIFO 项 `9fc465f6e959c204`（`v77798dbdr2`）在 30 分钟预算到达后以 inconclusive 结案。目标一沿用首轮边界字节证据并通过。目标二未验证真实取消、旧目标保留、临时清理和部分结果，本轮三次 64 MiB 覆盖调用均完整成功返回 `confirmed_bytes=67108864`、`failed_files=[]`，停止点击未命中请求窗口。冲突重扫每次产生新 `scan_id` 并再次发现冲突。目标三沿用首轮总量、敏感文件和双限制文档证据，但本轮 DSH 面板未捕获实时确认字节、组装或校验阶段反馈，故 UI 目标未验证。Agent 轮次已完成且输入区空闲。销毁调用返回 `no sandbox is selected`，随后同一沙箱查询返回 `not found`，当前无可见沙箱实例；本地验收目录及 tarball 已移除。
- sandbox selection generation 切换仍按现有 PanelState 规则删除旧沙箱活动。停止或进度更新后若同时切换选择，面板不保留旧沙箱摘要。该行为不纳入本轮返修。
- 阿里云限制描述为 HTTP 单请求请求体约 32 MiB。SDK `files.write` 还有 multipart 封装，因此每次 8 MiB 是为请求体余量选择的实现阈值，不等同于后端保证的最大单文件。深圳实测验证了支持范围内文件的分块上传。
- 沙箱内 `commands.run`、`cat`、`mv -fT` 的可用性及同目录替换语义经内存 mock 验证，深圳模板已实测通过。命令只接收由 Host 生成并 shell 引用的路径。
- 客户端在成功替换后、响应确认前断线会产生结果不确定性。恢复逻辑应重新读取正式目标指纹，区分已替换、原目标仍在及发生外部修改，并避免自动重放旧覆盖确认。
- 网关精确拒绝阈值与 10,000 文件直接边界未测。首轮真实停止未命中，Box mock 测试不能代替传输中真实取消和 DSH 面板呈现的 Desktop 证据。

## 开发记录

| 时间 | 阶段 | 变化 | 证据 | 下一步 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 需求梳理与审计 | 对照 Issue #9、总览 #1、#15、基线源码及 dist；确认现有上传共享扫描、哈希、冲突确认和 sandbox 写锁，缺少分块、暂存与分块故障测试 | `src/tools/workspace-upload/`、`test/tools.upload.test.ts`、`dist/index.js` 静态审计；基线 `81b4d5662a254758494ddf4658f8e91de4ebccd5` | 提交并推送本文档，以不可变 blob 评论后开始源码修改 |
| 2026-12-20 | 接口核查 | SDK `files.write` 支持单块请求，文件系统临时组装及同目录替换使用沙箱 shell 命令，块上限取 8 MiB | 锁定的 `e2b@2.51.0` 发布声明和现有 `commands.run` 接口静态核查 | 测试确认组装、验证和替换的生命周期 |
| 2026-12-20 | 实现与本地专项 | 新增共用暂存传输器及逐文件部分结果，更新双语上传说明；新增大小、逐字节、覆盖失败/取消/清理和重试测试 | 上传专项测试 `28 passed`；typecheck 和 `git diff --check` 通过 | Box 首轮验证与产物核对 |
| 2026-12-20 | Box 首轮验证 | main1 在候选 SHA `b57a345a99d1187edd446bb46187ef0075ac2f65` 执行依赖安装、专项、全量测试和 build/typecheck | `npm ci` 成功；上传专项 `28 passed`；`npm test` 为 `66 passed`；`npm run build` 通过。build 更新 `dist/index.js`，取回 SHA-256 `305cb59e2e6b0a78218dd47e80faa57e509f0fac2e7d05a1ddc67ac0745a2b5a` | 提交并推送 dist 和验证记录，Box 对最终 SHA 复验 |
| 2026-12-20 | 并发边界复核 | 增加替换前 workspace/取消复核、`mv -fT` 目标目录保护和两项回归测试 | 本地专项 `30 passed`；typecheck 和 `git diff --check` 通过 | 提交并推送修订源码、测试及记录，Box 对修订候选和最终 SHA 复验 |
| 2026-12-20 | Box 修订候选验证 | main1 在 `dc996a8b22a2c2610dd251f661a56fd4608111c3` 执行依赖安装、专项、全量测试和 build/typecheck | 上传专项 `30 passed`；`npm test` 为 `68 passed`；`npm run build` 通过。新 `dist/index.js` SHA-256 `6a0429e0bc16b52ffacf0123ffa5caab5fba812b9f137d6f58d58ec4ca4d0302` | 提交匹配 dist 和验证记录，Box 对最终 SHA 复验 |
| 2026-12-20 | 主线同步 | 将 `origin/main` `433404a6598f001a9bae8897c3b2961530e6bf53` 合入专属分支 | 合并提交 `1935abbaa350d4641e60bb5b10bc182098df4bda`；该步本机上传专项 `30 passed`、typecheck、`git diff --check` 与 dist SHA 复核通过 | 后续重新同步有更新的主线提交 |
| 2026-12-20 | 最新主线同步 | 将 `origin/main` `2e30be67740d33f797bcce035196c69ed88f82e5` 合入专属分支，新增提交只更新技能文档 | 合并提交 `593c6ccff1761712bdb5af55f82e7ae6d6aac6a7`；本地专项 `30 passed`、typecheck、`git diff --check` 通过，`dist/index.js` SHA-256 为 `6a0429e0bc16b52ffacf0123ffa5caab5fba812b9f137d6f58d58ec4ca4d0302` | 推送本记录并按 #15 登记 main1，对最终 SHA 重跑专项、全量测试和 build/typecheck |
| 2026-12-20 | 最新主线候选 Box 验证 | main1 精确 checkout `eeb02d5a5ff3f7ea9b76201cab1884a9f53a6213`，执行依赖安装、上传专项、全量测试和 build/typecheck | tree `6edd5ebb8c7496cdce717267b9f08037c8083891`；专项 `30 passed`、全量 `68 passed`、build/typecheck 通过；dist 未漂移 | 提交本验证记录，main1 对最终文档 SHA 精确复验 |
| 2026-12-20 | #4 合入后主线同步 | 在 PR worktree 将 `origin/main` `c2e1368c06c25423e7609db4082976692884d649` 合入 Issue #9 分支 | 合并提交 `1c947f4300fed5f2b87f19a2361eb32c6a533759` 无冲突；本机上传专项 `30 passed`、typecheck、`git diff --check` 通过 | 推送同步 SHA 并由调度分配 Box 对最新分支头复验 |
| 2026-12-20 | #4 合入后 Box 复验 | main2 从 GitHub 获取专属分支最新头 `e8c8db51c688e18ebecadc9bb5138b8081f016c0` 并运行依赖安装、上传专项、全量测试和 build/typecheck | tree `36f07257b0da30b9b12ee7cce79e442a8aa751da`；专项 `30 passed`、全量 `96 passed`、build/typecheck 通过，4 个已跟踪 dist 文件未漂移 | 发布开发文档纯文档验证记录，等待独立合并会话 |
| 2026-12-20 | PR #29 流程同步 | 将 `origin/main` `874bc8582fbec69576fb9e2085245be76b86b455` 合入 #9 分支并取用分支 Desktop 队列脚本 | merge commit `00a123f0608fe4c865ba8284b1af8cfeeced36e9` 无冲突；只同步流程文件，无应用代码变更 | 推送分支后在自己的执行会话中登记、加载和完成本机 DSH 验收 |
| 2026-12-20 | Desktop 首轮与返修审计 | 原分支同步 PR #30，范围限于上传停止和面板进度、失败反馈 | 首轮验收未通过，已释放 Desktop，#15 登记待修复 | 修订文档后实现并申请 Box |
| 2026-12-20 | 取消与面板返修候选 | 增加逐块确认字节、阶段和安全计数摘要，取消后等待临时清理再显示终态，partial 显示失败 | 上传、PanelState、Panel Remote、客户端专项 60/60；本地 tsc 和 git diff --check 通过。Box 和 Desktop 未运行，当时执行名额满员 | 推送候选后暂停，名额释放时申请 Box，再沿原 FIFO 复验 |
| 2026-12-20 | 受阻状态回填 | 核对 #9 dispatch blocked、Issue 标签受阻、#15 执行行受阻及 Desktop 待修复/已释放 | #2 验收以 inconclusive 结束，其 Box 和 Desktop 已释放；dispatch 与 #15 当前开发状态一致。按调度指示仅同步文档和 Issue，不启动 Box/Desktop | 等调度会话后续唤醒 |

| 2026-12-20 | 原分支恢复验证 | 按调度恢复 running；将 origin/main 23dd80db918f9462ee0f16ebf4dc624b558d9f76 合入原分支 | merge commit 78d11be841210c6592baa8ce32599ca10af423fa；PR #31 仅含 3 个流程 skill 文件，无应用源码、测试或 dist 变化 | 推送最新分支，#15 同步验证中，并向调度申请 Box |
| 2026-12-20 | main3 返修候选 Box 检查 | 从 GitHub fetch 并 checkout 分支头 `457a4b56c2a49a46cd056d650736b1dc5126ae10` | `npm ci`、上传与面板专项 60/60、全量 102/102、`npm run build`（含 typecheck）通过；单独重跑 build 成功。四个 dist 产物已取回，SHA-256 与 Box 构建一致 | 提交 dist 与本轮验证记录，然后在 main3 fetch 最新 SHA 重跑全部检查并核对 dist 不漂移 |
| 2026-12-20 | main3 最终 SHA 复验 | fetch 并精确 checkout `05844f11932dbb2ebe7c913bda71783a3d1aa29d`，tree `d7915afc3119d77a310d6224340f6af566b6cdbe` | `npm ci` 成功；上传与面板专项 60/60、`npm test` 8 个文件 102/102、`npm run build`（含 typecheck）通过；四个 dist SHA 与提交一致，工作树干净。main3 已 release 并回读空闲 | 同步 Issue 与 PR 进度，等待调度登记新的 Desktop FIFO 项 |
| 2026-12-20 | Desktop 返修复验 | 原执行会话在 FIFO 项 `9fc465f6e959c204` / 验证码 `v77798dbdr2` 上使用已验证分支包，30 分钟预算到达后停止新增操作 | 目标一通过，沿用首轮 37 B、32 MiB−1 B、32 MiB、40 MiB、64 MiB 逐字节证据及 64 MiB+1 B 拒绝证据。目标二未验证，冲突重扫生成新 `scan_id`，64 MiB 覆盖确认三次完整返回 67,108,864 B 且无失败，三次停止窗口均未产生取消/部分结果；目标三未验证，本轮面板未显示确认字节和组装/校验进度。Agent 已完成，沙箱查询 not found，本机测试目录及 tarball 不存在 | 发布验收评论，以 `inconclusive --desktop-released` 释放 FIFO 并同步 #15 / dispatch；PR 继续保持 draft |
| 2026-12-20 | 原分支恢复与上游审计 | dispatch 恢复 running；fetch 最新 main e8778778026f90f10ec5cefbb2028f720ad9852a，检查 Issue、#15、PR #25 和最新合入的 #32/#33 | 当前分支 6fd9fe968efe38e7c36d4452b81c20eacc35afe1，merge-base 23dd80db918f9462ee0f16ebf4dc624b558d9f76；PR #25 为 DIRTY。预演三个冲突为 panel-details.tsx 和两份 client dist。更正 Box 代码 SHA 05844f1，e71147d 是文档 | 已更新计划并在原分支合并 main |
| 2026-12-20 | 最新主线合入与局部检查 | 将 #12/#5 已合入主线提交 e8778778026f90f10ec5cefbb2028f720ad9852a 合入原分支 | merge commit 4a52c212b1d962c70810e289ebe3bf6237a05052；手工合并 panel-details.tsx，保留无选择沙箱、后台 TaskMenu 和上传运行/终态摘要。原始两份客户端 dist 保留为待 Box 重建基线。上传、PanelState、Panel Remote 和客户端面板 4 个专项 63 项通过，tsc --noEmit 与 git diff --check 通过。新上传专项验证先成功替换文件、后一文件 verify 失败、原目标不变、暂存清理、重扫后成功 | 推送主线同步候选并申请 Box 完整验证与产物重建 |
| 2026-12-20 | 可重复故障准备 | 将真实 DSH 受控完整性失败与 Stop 取消分开记录，复用自动化精确故障点 | watcher 单次改动唯一大文件首块，目标为 verify partial、旧 sentinel 保持、暂存清理、先前完成路径与新 scan ID。Desktop 等调度给新 FIFO 验证码和明确唤醒 | 申请 Box 对合并及测试候选运行全量验证 |
| 2026-12-20 | main1 合并候选 Box 验证 | 从 GitHub fetch 并精确 checkout `71ebc419cf46c525cbc1ad3d41b5ab13fca26e93`，tree 为 `01312e3529b77339070ae8cc0e478c6bf739fd52` | `npm ci` 成功，专项 4 文件 63/63、全量 18 文件 188/188、`npm run build` 中 typecheck 和构建通过。构建只更新 `dist/client.js` 与 `dist/client.d.ts`。四个产物 SHA-256 为 client.d.ts `1376ad3917f6dfc96b9016c2b8d4451404c0b827100c17b9d096f5308f7a27c0`、client.js `e4f8f82ade7d38f009bd33a3ecef8eb8e2aa256b56bb541a666708a6ebaee123`、index.d.ts `c96fc1d9335c8b505f6a1a465a7dd4a9503034e58de11e8d543e24a66be68b2d`、index.js `2db1d47c417d3252125439a38664cb997ad8f50fead4899bdf406af453ee728f`。`npm ci` 报告 2 moderate 与 3 high 项，未修改锁文件 | 将两份客户端产物取回提交并推送，由 main1 对最终 SHA 重跑命令及四项 dist 核对 |
| 2026-12-20 | main1 最终 SHA 复验 | 从 GitHub fetch 并精确 checkout `1ed23cbe8eef61c24f743bc08eb21ff2fda56352`，tree 为 `ad52d5d9c7dfa60a47d989121e1e3db162e8e01b` | `npm ci` 成功，上传与面板专项 4 文件 63/63、全量 18 文件 188/188、`npm run build` 中 typecheck 和构建通过。四个 tracked dist 与提交对象 SHA 一致，构建无漂移，工作树干净。main1 已 release 并回读空闲 | 等调度登记新的 Desktop FIFO 项并明确唤醒后，继续真实 DSH 复验 |

## 交接结论

- 远端分支 codex/issue-9-77798dbd，Draft PR [#25](https://github.com/admintertar/dsh-e2b-sandbox/pull/25) 保持 OPEN/DRAFT。
- 首轮 Box main2 上传专项 30/30、全量 96/96、build/typecheck 通过，四份追踪产物无漂移，已释放。
- 最终 SHA `05844f11932dbb2ebe7c913bda71783a3d1aa29d` 在 main3 通过上传与面板专项 60/60、全量 102/102、build/typecheck 和 dist 不漂移核对。main3 已释放。
- Desktop 返修复验 `v77798dbdr2` 已按时限结案为 inconclusive，目标一通过，目标二和三未验证。Desktop 测试进程已结束，沙箱查询不存在，本轮临时安装目录与 tarball 已移除。
- 最终代码 SHA `1ed23cbe8eef61c24f743bc08eb21ff2fda56352` 在 main1 通过 `npm ci`、上传与面板专项 63/63、全量测试 188/188、typecheck/build 和四个 tracked dist 无漂移核对。tree 为 `ad52d5d9c7dfa60a47d989121e1e3db162e8e01b`，工作树干净，main1 已释放。
- Issue #9 保持验证中，PR #25 保持 OPEN/DRAFT。Desktop 复验等待调度登记新的 FIFO 项并明确唤醒。
