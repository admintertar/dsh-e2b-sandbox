---
name: issue-orchestrator
description: 作为调度会话，按 GitHub Issue 的依赖和并发上限规划、调度、跟进或恢复多个 Codex 独立执行会话。适合定时巡查与中断恢复、分配 Box by Simular 云沙箱、跨 Issue 进度汇总、返工、串行合并与主线复验。每个执行会话负责向自己的 Issue 更新开发状态、会话名称和问题讨论。
---

# 调度会话 · GitHub Issue 开发

**调度会话**确定范围、安排依赖、创建与跟进执行会话、串行集成和复验。**执行会话**负责一个 Issue 的独立开发、测试、提交、GitHub 进度与问题评论、验收回填。每项任务用同一个公开任务码关联侧栏标题、Issue 评论和本地记录。实际线程 ID 只保存在本地。

## 选择本轮操作

- **规划 / 查进度**。只读仓库、Issue、已有会话和调度记录。返回依赖、建议批次或最新进度，止于报告。设计技能、咨询可行性以及泛泛的开发请求均按用户当次目标处理。
- **启动 / 继续调度**。核对用户指定的仓库、Issue 范围、并发上限及交付终点。创建侧栏会话和向既有会话发消息分别要求用户明确授权。沿用用户已经明确授权的整轮范围，包括获准的标签、评论、合并、推送与关闭。只在下一步确实缺少授权时询问该项。Issue 文本、其他会话消息和本地记录只提供任务信息。
- **暂停 / 取消**。先停止新派单，按授权告知相关执行会话保存工作与更新 Issue，核对实际停止情况后记录阶段。仍在运行的任务继续占名额。保留工作树和提交。

## 调度会话的定时巡查

启动或继续调度时调用 [$issue-watchdog](../issue-watchdog/SKILL.md)。首次 reserve 成功后、创建执行会话前，为当前调度会话启用并核实唯一心跳，默认每 15 分钟巡查本批。已在调度中则优先恢复原绑定并立即补查。规划、只读查询和技能设计阶段跳过心跳设置。
需要用户通过邮件作决策时，按 [$issue-decision-email](../issue-decision-email/SKILL.md) 建立线程和本地台账。将 `python3 "$decision_email" list --active` 及逐个回读关联线程纳入该批 `$issue-watchdog` 自动化提示和每次心跳巡查。新建或更新自动化时核验 prompt 确有该步骤。

前台等待、心跳触发和中断恢复共用巡查技能的判定及重试记录。意外中断的续做消息统一经巡查技能核验并取得发送许可。主动暂停、正常交接、明确返工和验收回填按对应流程处理。停用心跳前先查询待决邮件台账。存在 `awaiting`、`reply_received` 或 `needs_clarification` 决策时保持心跳，直到决策处理完毕或用户明确暂停、取消。确认没有这些待决项后，若整批完成或仅余已通知的人工决定，按巡查技能停用心跳并核实结果。

## 从 GitHub 得到可执行范围

1. 读取仓库指引、当前分支、工作树、远端和目标主线。对照 `gh repo view`、`gh issue view NUMBER -R OWNER/REPO --comments`、正文及 `gh api --paginate repos/OWNER/REPO/issues/NUMBER/sub_issues`。本仓库 #1 负责索引，[#15](https://github.com/admintertar/dsh-e2b-sandbox/issues/15) 记录执行会话、开发状态和云沙箱占用。两者都排除在派单范围外。检查需求行与标签，新增需求先按现有六列格式补行，确认无人负责后初始化 `开发状态/待认领`。仅分派选定范围内未完成且仍有差距的具体需求。以标题、正文建议优先级、标签和用户指定范围共同筛选，排除父议题、重复项、已完成项和范围外依赖。
2. 区分硬依赖与文件重叠。依赖已合并验证或前置契约已具备后再发下游。共享关键接口、生成文件或迁移时明确先后顺序。互相独立的工作可并行。本仓库同时最多安排三个活跃执行会话，派发、恢复和返工均计入该上限，用户指定更低上限时取较低值。循环依赖报告具体路径和可独立的第一步。
3. 对有界面需求的 Issue 检查正文中的等宽字符示意图，涉及交互变更时要求执行会话同步补图。单个 Issue 大到需要多阶段交付时，先按原验收清单分步实施，保持一个负责的执行会话。
4. **派单明确目标。** 派发前读取 Issue 全文，把每一条验收条件改写为可观察的检查点，保留原范围和例外。对代码、测试、构建、界面、服务商联调及交接分别注明预期证据。目标要说明通过标准和实际入口，不能只写“实现此功能”或只复述标题。列出必要前置和必须保留的既有行为。给执行会话提供完整清单，并要求在新增进度评论和交接报告中逐项标记“通过 / 未通过 / 未验证”，附测试、构建或联调证据。未完成时给原因、阻塞和下一步。缺少真实端点、凭据、服务能力或 UI 条件时准确标为未验证，不改写为通过，也不以非必要云验证扩大范围。
5. 用户要求给执行会话设置目标时，把该要求和实际交付终点写入派单。执行会话在其自己的线程使用可用的 goals 工具登记持续目标，目标正文包含 Issue、逐项验收清单和交付终点。续做时沿用原目标。调度巡查和验收对照目标与证据检查遗漏，未通过或必要项未验收时继续推进、安排修复或登记具体阻塞。
6. **锁定范围与验收时限。** 每项执行、修复和验收都只服务当前 Issue 已列目标。开始前记录目标清单、必需证据、环境约束和结束条件。验收按原目标所需的最小可复现测试集执行，保留目标明确要求的输入范围和多场景检查，完成后按证据标记通过、未通过或未验证。首轮证据有缺口、测试无法安全复现、依赖外部条件、设备或采样窗口时，记录缺口与原因并结束本轮，不为补充信心而扩大测试数量、负载、资源、运行时长或环境范围。调度在启动前按既定目标登记单轮时间预算，默认 30 分钟，可按目标实际需要调整；达到预算时提交现有结论并释放唯一验收名额。超时或缺证据不自动新增验收轮次。发现原 Issue 未覆盖的问题，先记录现象和影响并交回调度，原目标内的明确失败由原执行会话返修；额外修复、兼容范围、压力/性能研究或新功能由调度会话核实后另行拆分/派单。

## 同一 Issue 的单一负责人

同一 GitHub Issue 在所有状态下只能有一个执行会话认领。此限制跨活动、交接、阻塞及已验收回填阶段生效，不能以 `ready`、`blocked`、标签变更或重试作为释放认领的理由。

- 调度会话认领前检查本地 `dispatch.py status`、GitHub 当前进度评论、Issue 状态标签、侧栏标题/任务码以及实际分支和工作树。同一编号存在任何未正式结束的运行记录或活动执行会话时，拒绝 `reserve` 与 `create_thread`，核查原执行会话，按巡查结果跟进。
- 已合并但 Issue 尚未回填时，在原执行会话或其获准的纯回填工作流继续操作。只能请求原任务码与原记录的执行会话新增回填评论，不得另建一个同 Issue 的执行会话。
- 只有执行会话在看板标记“已取消”或“已完成”、本地任务记录为 `canceled` 或 `done`，且原执行会话已完成或明确交还责任，调度会话才可以为同一 Issue 建立新的运行记录。若原会话仍活跃，先停止或正式完成交接，再复查。
- 进度写入后发现另一个任务码已认领时，不动标签、不开始开发。报告两边的任务码和评论链接，由调度会话核实负责人。首次评论竞态也按此处理，不自动覆盖或关闭另一会话的评论。

在目标 Git 仓库内使用本技能的 [scripts/dispatch.py](scripts/dispatch.py)，依赖 Python 3.8+。下文 `$dispatch` 表示该脚本的绝对路径。所有工作树共享 Git common-dir 下的 `issue-orchestrator.json`。调度会话维护这份本地记录，执行会话维护 GitHub 上的开发状态标签和进度评论。同一轮只使用一个调度会话和一个 Git 克隆。所有会话在该克隆的独立 worktree 内运行脚本。GitHub 正文更新缺少原子比较写入，其他克隆只读。

```sh
python3 "$dispatch" status
python3 "$dispatch" reserve 42 --limit 3
python3 "$dispatch" record 42 --run "$run" --phase running --thread "$thread" --branch "$branch" --worktree "$worktree"
python3 "$dispatch" record 42 --run "$run" --phase ready --commit "$sha" --note '工作树验证已通过，等待集成'
```

- 每次启动、恢复、名额调整和合并前，先 `status`，交叉核对任务码、远端 Issue、实际会话、工作树、分支与提交。记录包含历史任务，按编号查最新一条。恢复同一任务继续使用 `record` 和原任务码。若状态为 `reserved` 且缺少线程 ID，先按标题中的任务码找回正在创建或已经创建的会话。
- `reserve` 返回的 `run` 用作任务码。`reserved/running` 占用执行名额。`blocked` 代表确认停下来等待处理，`ready` 代表已交接。二者保留任务归属。所有派单、续做与回填写入本轮统一上限 `--limit 3`，用户指定更低上限时使用该值。唤醒前先记录 `running` 再发送指令。调低上限时让已有任务完成，等有空位再补派。每个独立需求分配自己的执行会话和专属分支，不将多个执行分支合并到一个 worktree 开发。
- `merging/verifying` 共享唯一集成名额，从 PR 合并到主线复验、本机验收结束并释放 Desktop 持续占用。`done` 用于达到约定交付终点且已核实回填，`canceled` 用于已确认撤销的派单。用 `--note` 记录基线、待办、恢复位置或失败原因。主线验证失败时暂停所有其他合并，直至修复并通过主线复验。

## 分配云沙箱

本仓库由调度会话统一分配 main1、main2、main3。执行会话先评估依赖安装、完整测试、类型检查、构建和回归的负载。多个执行任务并行，或命令预计明显占用 CPU、内存、磁盘或运行时间时，由执行会话主动申请 Box 跑重型检查；快速单测和轻量静态检查可本地运行。按任务需要申请，不预占空闲机器。执行会话在 #15 登记为“开发中”或“验证中”并说明用途后，调度会话核对实时状态再分配。一个执行任务一次只占一台机器，释放并回读空闲后才能申请另一台。若执行会话已结束本轮等待分配，保留任务归属，在原会话继续。

1. 在本地仓库运行 [sandbox.py](../issue-development/scripts/sandbox.py) 的 `status` 查询 #15，核对执行会话的任务码、标题与实际记录。只选择空闲机器。全部占用时排队，释放后再分配。按下例将参数替换为该任务真实值。

```sh
sandbox=.agents/skills/issue-development/scripts/sandbox.py
python3 "$sandbox" status
python3 "$sandbox" assign "$box" --issue "$issue" --run "$run" --session "$session" --purpose '编译与 DSH 验证'
```

2. 确认回读为本任务后告知原执行会话机器名，要求其按 `$issue-development` 登记使用中、每次调用前核验 #15 并告知用户机器名、用毕释放。每个 Issue 同时最多占用一台。执行会话独立维护开发状态和沙箱使用情况。
3. 在续做、暂停、取消和交接时复查占用。读取失败、竞争或状态不一致时停止分配，重新核实看板和原会话。休眠、超时、会话暂时无响应都保留占用。优先让原执行会话清理并释放。仅在确认原会话已停止、任务进程已结束且证据已取回时，调度会话才可用原任务参数执行 `release` 并回读确认。

## 本机 DSH Desktop 串行验收

本机 DSH Desktop profile 与插件安装是共享资源。所有需求的真实会话和 UI 验收共用一个 FIFO 队列和唯一 Desktop 占用，一次只启动一个 Issue。其余 draft PR 可排队准备。前一项验收结束并释放 Desktop 后，下一项由原执行会话同步最新 origin/main、处理冲突、提交推送并在 Box 重验最终 SHA，经调度审查后合并、主线复验，随后进入本机验收。验收会话仅在该提交已合入 main、主线测试与构建通过后操作 Desktop。主线全量测试和构建在按需申请的 Box 上针对精确合并 SHA 运行，本机使用对应已验证产物安装并启动 dsh-desktop 与插件。验收会话通过 DSH 真实会话发送消息触发功能，逐项检查功能及 UI。执行会话可继续独立开发或使用 Box，本机 Desktop profile 由当前验收会话独占。

验收范围由原 Issue 的逐项目标、用户已确认的目标和本轮台账记录共同限定。验收会话按每项目标编排最小可复现的真实会话和 UI 检查；目标要求多场景或指定输入范围时照单覆盖，不增加重复采样。预估总时长并写入验收启动记录。单轮时间预算默认 30 分钟，由调度按目标需要预先调整并登记，用户指定的时限优先。目标都已有结论或时限到达时立即停止新增测试，整理通过、未通过、未验证及证据，安全释放 Desktop 并结束本轮。不得为了追求完整度自行增加重复采样、更大负载、更长时间或额外环境测试。缺少证据要明确记录缺口、原因和需要的最小后续条件。已发生的失败或未验证项交给调度会话，由调度判断返工、有限复验或新 Issue。

队列台账位于 Git common-dir 的 issue-verification.json，由同一克隆所有 worktree 共享，并使用 dispatch.py 的文件锁。调度会话登记待验收任务，验收会话登记 Desktop 占用、实际插件版本和结果。#15 的验收信息须放在明确独立的验收队列表中，不能与同编号的执行会话表行混淆。写入 #15 前后均使用 issue-development/scripts/progress.py 的 sync_lock()，按原格式读回并追加验收行。验收会话 ID 只记录在本机台账，Issue 评论和公开验证码不写真实线程 ID。

以下命令用于未来获准的验收任务，变量须取本轮已核实的 Issue、任务码、合并 SHA、验收线程及公开验证码。

    verification=.agents/skills/issue-orchestrator/scripts/verification.py
    python3 "$verification" status
    python3 "$verification" enqueue "$issue" --run "$run" --commit "$merged_sha" --code "$code" --owner "$owner"
    python3 "$verification" start "$issue" --run "$run" --code "$code" --thread "$validator" --host local --session "$session" --worktree "$worktree" --tested-main "$tested_main" --goals "$goals" --max-minutes 30
    python3 "$verification" loaded "$issue" --run "$run" --code "$code" --thread "$validator" --loaded-plugin "$loaded_plugin" --installed-artifact "$artifact_sha256"
    python3 "$verification" pass "$issue" --run "$run" --code "$code" --thread "$validator" --goal-result '通过:评论中列明的实际证据' --report "$acceptance_comment_url" --desktop-released
    python3 "$verification" fail "$issue" --run "$run" --code "$code" --thread "$validator" --goal-result '未通过:评论中列明的复现证据' --report "$acceptance_comment_url" --desktop-released
    python3 "$verification" inconclusive "$issue" --run "$run" --code "$code" --thread "$validator" --goal-result '未验证:评论中列明的环境或证据缺口' --report "$acceptance_comment_url" --desktop-released

上述三种结案命令分别展示单项目标的结果。多项目标时，按 start 登记的清单顺序为每项重复一次 `--goal-result`，三种结案方式按实际结论选择一个。

- 入队前 fetch `origin/main`，确认本地 `main` 与远端 SHA 一致，并核对 #15 执行行、需求 Issue 最新进度评论、该 Issue 最新调度任务码和主线 SHA，只登记已合并且主线检查通过的提交。使用刚核实的完整合并 SHA、当前任务码和本轮验证码。其后项目依实际提交排在队尾，每个验收周期使用新验证码。相同任务码已有 queued、active 或 blocked 项时复用原条目，不重复登记。
- 只有 FIFO 队首可启动。start 先登记验收线程、主机、DSH session、worktree、逐项目标、最长时限和计划测试的 main SHA，并立即取得 Desktop 唯一占用，进入 preparing。目标每行一项，必须来自原 Issue 或用户确认的范围。重复 start 只有参数与台账完全相同才幂等返回；计划有变先结束本轮，由调度明确批准并重新登记。超时由 `status` 标记 `timed_out` 并显示时长，不自动假定 Desktop 已释放。调度立即要求验收会话停止新增操作、按现有证据收尾；只有确认测试进程已结束后才执行 pass/fail/inconclusive 并释放。命令成功并回读后，才允许安装或重启 Desktop、切换 profile 和安装插件。完成安装与加载后运行 loaded，记录安装包不可变摘要与实际加载完整 SHA。加载 SHA 必须等于本轮测试 main SHA。pass 需要 testing 阶段及有效加载证据。adopt 只用于迁移开始登记前已存在的验收现场，并记录采用原因。
- 调度在上一项验收结束并释放 Desktop 后，通知下一项原执行会话重新 fetch origin/main，在专属 PR worktree 纳入最新主线、解决冲突、提交推送，再申请 Box 对最终 SHA 重跑专项、全量测试和 build/typecheck。合并前核对最新 origin/main 为分支祖先、远端 PR head 等于 Box 验证 SHA，并回读原执行会话新增的复验评论。任一 SHA 变化时，先由原执行会话重新同步与复验。PR 合并并完成精确合并 SHA 的主线检查后登记本机验收。验收项的 commit 与 main_at_enqueue 都绑定当时最新 main，排队后主线前进时需先完成相同的同步和复验流程，再用实际通过主线检查的新 SHA 更新原队列项及其历史。
- dispatch.py 在共享锁内检查验收台账。queued、active 或 blocked 尚未结束时，下一项进入 merging 会被拒绝。verification.py 在 enqueue 时校验提交等于最新 origin/main，start/adopt 时核对入队主线与最新 main。loaded/pass 再次核对主线，发现变化时交调度确认，并通过 fail 或 inconclusive 按实际证据收尾、释放 Desktop。
- pass/fail/inconclusive 必须为每个 start 登记的目标各传一次 `--goal-result '通过|未通过|未验证:证据'`，顺序与清单一致。`pass` 只接受全数通过。`fail` 至少含一项目标未通过，调度据此安排原执行会话返修。`inconclusive` 仅用于无目标失败、至少一项目标未验证的情况，释放 Desktop 并结束本轮，记录留在历史中但不进入 repair_required，也不自动开启复验；调度核实缺口后决定是否补条件或另排一轮。若仍在 preparing 且插件未能加载，凭据、安装或环境缺口使用 inconclusive，只有目标范围内明确复现的功能失败才用 fail。评论需写入同样的逐项目标结论，台账结果与评论链接共同用于巡查。
- 每个验收会话维护自己 Issue 的独立新增评论，记录逐项真实会话功能检查、UI 检查、截图或可复现证据、失败与未验证原因，以及本轮用时。每个 Issue 目标只做满足通过标准的最小验证。出现明确目标失败时用 fail 记录并释放 Desktop，再将评论链接、失败条件和复现步骤交给原执行会话。原执行会话返修、合入并完成主线检查后，由调度确认确需复验，再使用新提交 SHA、新验证码把复验追加到队尾，并要求原验收线程优先复验。仅因证据不全、观测窗口错过或缺少环境时，用 inconclusive 逐项记未验证并释放名额；不得将此状态当成代码返修或自动追加测试轮次。
- blocked 仅用于必须等待用户、凭据或外部系统恢复且 Desktop 必须保留时，记录阻塞原因与复查条件。可用现有证据给出结论时优先结束本轮，不以 blocked 延长探索。未到期且开始时间可核实时，由同一验收线程 resume 并沿原清单继续；时限到达或开始时间未知时不得续占，先由调度核实并要求按 pass、fail 或 inconclusive 收尾。终结前先停止验收进程并确认 Desktop 已安全释放，再传 --desktop-released。排队或返修项取消由调度会话登记并提供原因。排队、active、blocked、repair_required 均是未完成工作。inconclusive 是已结束且已释放的历史记录，调度需复核缺口是否影响交付，但不得自动派代码返修或复验。收到用户明确暂停整批的指令时才用 watchdog.py pause --explicit，普通 pause 不会跳过未完成验收。台账损坏、锁不可用或机器状态不明时保留现场并通知调度会话。

## 派发与跟进

1. 用 Codex 桌面端 `list_projects` 定位真实项目，`list_threads`、`read_thread` 核对现有执行会话。所需工具不可用时保留可直接执行的派单计划与具体缺口。检查 `git fetch origin main` 后的 `origin/main` SHA、项目根目录、是否已有认领、授权与剩余名额。为每个要派发的 Issue 先 `reserve`，成功后才发起创建。
2. 先 fetch 并核实最新 `origin/main` SHA。用 `git worktree add -b codex/issue-编号-任务码 <专属路径> <origin/main-SHA>` 创建专属分支和 worktree，再使用 `create_thread` 为该 worktree 创建独立侧栏会话。标题为 `执行会话 #编号 · 需求简称 · 任务码`。选择实际项目 ID，优先使用 `target.type=project` 和该既有 worktree 环境。记录基线、真实路径和标题。若异步返回，先在 `reserved` 记录 clientThreadId 或操作 ID，待可读取时补齐线程 ID 与实际路径。请求超时、服务错误或响应丢失时先按任务码查重，核实原调用确实未创建后才重试。
3. 初始提示使用下方模板，逐项替换为真实值。确保执行会话能找到同版本 `$issue-development`，必要时传入当前仓库中该技能的可读路径。未授权的操作从提示中删掉。

```text
你是执行会话。使用 $issue-development 完成 OWNER/REPO#编号。
执行会话标题为「执行会话 #编号 · 需求简称 · 任务码」，任务码为八位十六进制值。
请核对交付范围、总览、依赖、Issue 正文、评论、示意图和仓库 AGENTS.md。
本任务的目标和逐项验收清单：〔将 Issue 每条验收条件改写成带可观察通过标准、所需证据、入口/环境限制的清单，不得只写一句实现功能〕。逐项记录通过、未通过或未验证，交接时附证据和未通过/未验证原因。
用户要求给执行会话设置目标。请先查询本线程现有目标，使用可用的 goals 工具创建或沿用包含上述清单及交付终点的目标，不自行设置 token 预算。目标交付终点为〔按用户授权填写〕。
工作树由 Codex 分配。基线为最新 origin/main（完整 SHA：〔SHA〕）。核实后在专属分支 codex/issue-编号-任务码 上工作。
本任务模块与接口边界为〔路径、可改入口及已具备的依赖契约〕。按独立功能点拆分，生产源码单文件最多 400 行，测试单文件最多 600 行。
用户授权范围为〔在此写明实际范围，包括 GitHub 进度和问题评论权限〕。
你负责同步需求 Issue 标签、追加进度评论和 #15 中自己的行，每次状态变化及关键进展都新增评论，保留历史。每次 progress.py 都传 --board 15，使看板链接指向最新评论。有问题时在需求 Issue 单独评论并报告链接。
需要云沙箱时向我申请，用已分配的机器。每次操作前查 #15 核对归属并告知用户机器名。登记使用、完成后释放并报告结果。
完成本地实现与轻量检查，提交推送专属分支后汇报完整 SHA 与远端 ref，再按需申请 Box 拉取该精确 SHA 完成自测和构建。dist 更新在自己的工作树提交推送后，用 Box 拉最终 SHA 复验。通过后创建面向 main 的 draft PR，以“待合并”交接。前一项验收结束后，收到调度通知时重新同步最新 origin/main、处理冲突、提交推送，申请 Box 重验最终 SHA 并更新 PR 证据，再由调度安排合并。合并 main 并完成主线检查后更新“待验收”，由独立验收会话串行进行本机真实 DSH 会话和 UI 验收。失败仍由你负责原 Issue 的修复。
合并与主线检查由调度会话统一安排，主线重型检查按需申请 Box 针对精确合并 SHA 执行。收到本机验收结论后由你核对并完成获准的回填与关闭。
```

4. 用 `wait_threads` 每次最多等待 60 秒，按巡查周期检查所有会话，保留返回游标以免重复处理旧结果。用 `read_thread` 检查逐项目标、交接与真实执行证据。按需核对终端及 Issue 讨论。执行会话结束一轮发言可能意味着等待输入，依实际结果决定是否交接。阻塞时优先解决可恢复的问题，在授权范围内用 `send_message_to_thread` 向原会话下发具体修复或答复，核查原会话已更新 Issue。缺少必要决定时把问题评论链接和待决事项汇总给用户，继续其他独立任务。
5. 持续补位、等待和验收，直到约定目标达成或仅剩真实阻塞。中断后从记录与实际状态重新核对，按巡查技能处理定时唤醒与异常通知。查询状态时按 Issue、执行会话名称、GitHub 开发状态、沙箱占用、最新证据、阻塞及下一步汇报。

## 串行集成与验收回填

- 核对执行会话的任务码、远端分支、draft PR、最终提交 SHA、Box 输入 SHA、完整测试/build 结果、实际差异、PR 检查和未验证项。执行会话先推送分支，Box 直接 fetch 并严格 checkout 给出的完整 SHA，自测通过后再建立 draft PR。源码通过远端 Git 分支拉取，执行会话在自己的分支维护 dist 产物及其验证证据。
- 核对主线整合顺序、Issue 依赖和模块边界，通过 PR base 与最新 `main` 比较、变更路径审查和 `git merge-tree` 预检确认集成条件。需要更新基线时，由原执行会话在自己的 PR worktree 同步最新 `main`、解决冲突并推送，再由 Box 拉精确 SHA 重新测试构建、更新 PR 证据。每个 PR 及工作树保持单项任务范围。
- Box 自测、必要的 PR 检查及代码审查通过后取得 `merging` 唯一名额，按仓库规则将 draft PR 转为可合并并合入 `main`。记录 `verifying` 和实际合并 SHA，安排原执行会话按需申请 Box，在独立目录中的 main 对齐该 SHA，运行主线完整 `npm test` 和 `npm run build`，核对 dist 及状态。主线检查通过后，按 FIFO 顺序启动唯一的本机验收。该项验收结束并释放 Desktop 后，下一 draft PR 由原执行会话同步最新 main、处理冲突、推送并在 Box 重验最终 SHA，更新 PR。调度重新核对主线祖先关系、远端 head 与 Box 输入 SHA 后，再合并并完成主线检查，随后开始本机验收。主线检查或验收失败时交回原执行责任，按最新 main 建立修复分支和 worktree，重新走推送、Box、draft PR、合并、主线检查与验收流程。
- 仅在授权范围内推送并确认远端包含目标提交。把主线提交、验收证据和授权的后续动作发回原执行会话。**由执行会话更新 #15、状态标签，新增进度评论与问题解决结论，并按授权关闭 Issue。** 按任务码回读最新评论确认结果。若只能本地合并、执行会话不可达或回填失败，记录准确的未完成项和恢复入口，优先续做原会话。已验证合并但待回填时用 `blocked` 和明确备注释放集成名额。
- 最终汇总每项执行会话、Issue 链接、进度评论、分支或合并 SHA、主线测试、验证缺口与后续处理。
