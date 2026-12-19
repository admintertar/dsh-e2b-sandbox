---
name: issue-watchdog
description: 仅供 Issue 调度会话使用。为当前调度会话设置和停用定时心跳，巡查已派执行会话，恢复确认的意外中断，限制重试并汇总异常通知。适用于启动或恢复调度、定时巡查和排查失联。
---

# 调度会话巡查

由 [issue-orchestrator](../issue-orchestrator/SKILL.md) 的当前调度会话调用。执行会话维护自己的进度和沙箱，独立验收会话持有唯一的本机 Desktop 验收名额。只查状态、设计技能或没有已启动的调度批次时，仅查记录。心跳沿用本轮用户授权，限定于本批 Issue，发消息给其他线程需要用户明确授权。

## 启用与恢复

1. 在本机仓库运行 `python3 "$dispatch" status`。`$dispatch` 指向 [dispatch.py](../issue-orchestrator/scripts/dispatch.py)，`$watch` 指向 [watchdog.py](scripts/watchdog.py)，`$decision_email` 指向 [issue-decision-email/scripts/decision.py](../issue-decision-email/scripts/decision.py)。`dispatch.py` 与 `watchdog.py` 共用 Git common-dir 中的调度记录和写锁。`decision.py` 在同一目录使用独立的 `issue-decisions.json` 台账和 `issue-decisions.lock` 写锁。`$owner` 取当前调度会话的 `CODEX_THREAD_ID`，若缺失先从 Codex 核实当前线程。核对已有 `watchdog` 的 owner、automation、issues、active，避免接管其他调度会话。
2. 首次派单先保留任务码，创建执行会话前就接好心跳。启动、续做时先按已有 automation ID 用 Codex `automation_update` 的 `view` 查询。缺 ID 或创建响应丢失时，从本机 Codex automations 目录按名称、类型和目标线程核对。仅在确认没有匹配项时创建。已有匹配项按完整字段更新，保留用户配置。用户主动暂停的心跳等明确恢复指令。
3. 用 `automation_update` 创建或恢复当前调度会话的唯一 `heartbeat`，目标为 `destination=thread`，名称用“E2B 调度巡查 · 总览 #15”，默认每 15 分钟，用户指定间隔优先。提示词将下方“本批编号”替换为真实范围。通过 `view` 确认生效、间隔和归属，再用返回的真实 ID 作为 `$automation` 绑定。每次恢复和补位都复用该绑定。若创建失败，前台继续巡查，在当前会话告知用户心跳缺口。桌面应用、主机或网络恢复后尽快补查一次。

> 使用 $issue-watchdog 巡查本批编号的任务。先核对本批授权、调度记录与心跳归属。检查原执行会话、需求进度、#15、Box 占用和在途操作，仅在确认意外中断且具备授权时恢复原会话。运行 verification.py status 核对本机 DSH Desktop 唯一 active 占用及 queued、repair_required、blocked 验收项，继续巡查这些未完成项。inconclusive 为已结束并释放 Desktop 的历史结果，由调度审查证据缺口，不自动派代码返修或复验。按 issue-orchestrator 继续已授权的交接、集成与补位。运行 decision.py list --active 检查待决邮件清单，并只读取这些记录绑定的 Gmail 线程，核对新回复并更新台账。处理需决定的阻塞或重试耗尽时汇总通知。存在未完成 Desktop 验收项或 awaiting、reply_received、needs_clarification 邮件决策时保持心跳，直到事项处理完或用户明确暂停、取消。确认本批没有未完成事项后，若整批交付或仅余已通知的人工决定，暂停本心跳。

```sh
# 按本轮实际批次替换 Issue 编号
python3 "$watch" bind --owner "$owner" --automation "$automation" --issues "$issue_a" "$issue_b"
```

## 每次巡查

- 前台用 `wait_threads` 等待任一执行会话的结果，每次最多 60 秒，保留返回游标。即使持续收到其他线程的事件，每个巡查周期仍检查全批。心跳唤醒、中断恢复或等待返回异常时立即复查。先核对本地绑定为活动状态、当前线程和本批范围匹配。过期触发或暂停后到达的消息直接结束。
- 每次有效心跳及中断恢复都运行 `python3 "$decision_email" list --active`，按登记线程查询新回复并写回本地台账。收件核验依赖调度会话的心跳和 Gmail 工具，不是独立后台监听器。若主机、桌面或网络曾休眠，恢复后立即补查。
- 同时运行 `verification.py status`，核对本机 Desktop 的唯一 active 项、真实验收线程、逐项目标及结果、测试 main SHA、#15 独立验收队列表和新增验收评论。检查 `active.timed_out` 和预计到期时间，true 时通知验收会话停止新增操作、按现有证据结论、清理进程并释放 Desktop；null 或 `needs_reconciliation` 时先核实开始时间、线程和实际现场，不能当作已超时。不得仅因超时自动清除占用。若线程不可达，核实实际进程和 Desktop 状态后再由调度接管。queued 项只等唯一名额，active 或保留占用的 blocked 项即使 idle、网络断开、无新评论也不自动释放。验收等待期间继续派无依赖及实现冲突的开发任务。只有存在目标失败的 fail 才交原执行会话返工，修复合并并主线复验后由调度批准新一轮，仍由原验收线程串行复验。纯未验证以 inconclusive 结束本轮并释放名额，由调度核实最小后续条件。
- 当前验收项结束并释放 Desktop 后，继续下一项串行集成。由下一项原执行会话重新 fetch、纳入最新 origin/main、处理冲突、推送，并申请 Box 对最终 SHA 重跑专项、全量测试和 build/typecheck、更新 PR。合并前核对分支包含最新 origin/main、远端 PR head 与 Box 通过的 SHA 一致。变动时退回原执行会话重新同步和复验。调度合并、完成精确合并 SHA 的主线检查后，再登记并启动本机验收。dispatch.py 在 queued/active/blocked 未收尾时阻止后续合并；verification.py 在入队、启动、加载与通过时检查最新主线。
- 本机验收线程意外中断时也用下方 observe 和 resolve 流程，必须提供验收台账中本轮公开验证码 `--code`。验证码用于隔离复验轮次，resolve 即使在验收已释放 Desktop 后也据此结算原轮次。正常排队、交接、等待外部条件和用户暂停保持 waiting。确认原验收线程恢复且真实出现新证据后标 advanced。缺验收记录时先恢复现有线程登记，不能创建第二个同 Issue 验收会话。
- 逐项核对 `dispatch.py status` 最新任务、`read_thread` 最新轮次、#15 的负责人和沙箱占用、需求评论与标签。执行进度按任务码追加评论，巡查读取最新一条并对照历史时间线，核实 #15 链接已指向最新评论。必要时查工作树、提交或已有进程输出。`reserved` 缺真实线程 ID 时按任务码和 clientThreadId 找回原会话。`ready/merging/verifying` 转回调度流程，先核实合并或验证是否已生效。没有活动执行会话时也核对待补位、待回填和未完成集成。
- 仅对已核实真实线程的未结束任务运行下方命令。`$run` 与 `$thread` 取自同一条派单。巡查记录独立于开发进度时间。不可用巡查时间代替实际工作时间。

```sh
python3 "$watch" observe --owner "$owner" --automation "$automation" --run "$run" --thread "$thread" --state "$state"
python3 "$watch" observe --owner "$owner" --automation "$automation" --kind validation --run "$run" --code "$code" --thread "$validator" --state "$state"
```

| state | 判定与处理 |
| --- | --- |
| active | 正在运行或有在途命令。长构建继续等待。 |
| waiting | 用户暂停、等待沙箱或依赖、正常交接。按原工作流协调。 |
| unknown | 查询失败、线程未加载或状态不明。先重查，连续 15 分钟无法确认时通知。 |
| attention | 归属冲突、需人工输入、权限不足或发送结果持续不明。保留现场，通知用户。 |
| interrupted | 确有断线、异常退出等证据，工作未交接，已排除在途操作、主动停止和等待输入，且用户已授权恢复。执行任务须处于 running，Desktop 验收须持有本机唯一 active/blocked 占用。 |
| advanced | 确认实际推进，例如出现新的测试结果、提交或完成交接。重置本次故障预算。收到消息或线程变为 active 仍需等待实际进展。 |

单次等待超时、旧时间戳、idle 或 notLoaded 只触发核查。巡查保留原任务码、分支、工作树及沙箱占用。机器操作仍由原执行会话按 #15 核验。禁止为失联任务重复派单。

## 处理脚本返回的 action

- `hold` 等待，`recheck` 重试读取。`notify` 在当前调度会话合并报告本轮异常，列出 Issue 链接、执行会话、沙箱、最后证据、已尝试次数、需要的决定。每个任务的同类异常在恢复前只提示一次。`recovered` 简要说明已通知的问题如何恢复。由原执行会话维护需求评论、状态标签和 #15。
- `send` 已在锁内登记唯一 token。发送前重读绑定、最新任务与原线程，执行任务核对仍为 running，验收任务核对仍持有本机唯一占用，且 token 未改变、无用户暂停或新进展。只向原线程用 `send_message_to_thread` 发送一次，带上“恢复编号〔token〕”、对应验收验证码、Issue、最后已确认步骤和续做位置，要求先检查在途操作、复用现有成果和回写进度。每次唤醒后回读原线程确认。
- `reconcile` 表示已有待确认发送。按 token 回读原线程及发送结果，确认已送达用 `accepted`，明确未发送或失败用 `failed`。结果未知时保留 token，下轮复核，持续一个巡查周期仍不明时记 `attention`。禁止盲目重发。确认结果后用以下命令结算对应 token。

```sh
python3 "$watch" resolve --owner "$owner" --automation "$automation" --run "$run" --thread "$thread" --token "$token" --outcome "$outcome"
python3 "$watch" resolve --owner "$owner" --automation "$automation" --kind validation --run "$run" --code "$code" --thread "$validator" --token "$token" --outcome "$outcome"
```

同一次故障最多发起 3 次自动恢复。首次确认中断可立即尝试，之后分别至少等 15、30 分钟再核验。第三次后观察 60 分钟，仍确认中断则通知并停止自动重试。正常活动、读失败和等待均不自动重发。等待人工决定时由用户明确恢复后按调度流程处理。

## 停止

先运行 `python3 "$decision_email" list --active` 核对待决邮件。查询失败或台账损坏时保留心跳，报告问题并在后续巡查重试。存在 `awaiting`、`reply_received` 或 `needs_clarification` 决策时继续心跳巡查，直到决策处理完毕或用户明确暂停、取消。确认没有这些待决项后，若整批交付或只剩已通知且必须人工决定的阻塞，可以停用心跳。用户明确暂停或取消整批调度时，按其指令停用。

停用前还要查询 verification.py status。queued、active、blocked、repair_required 均属于未完成验收，普通 pause 继续拒绝停用心跳。inconclusive 已结束该轮并释放 Desktop，调度查看逐项目标缺口后按本批交付条件判断后续，不把该历史状态当作仍持有名额。台账读取失败时普通 pause 保留心跳。用户明确暂停整批时，先核实同一 owner 与 automation，再执行普通 pause 加 --explicit 标志，随后暂停同一 automation 并回读确认。不能把等待原执行会话修复、验收排队、测试尚未跑完或 credential store 尚未加载误判为整批完成。若发现 automation 被意外暂停且本批仍有可推进工作，核实用户未主动暂停后恢复原绑定、补查全批，不新建重复 automation。

停用时先执行下方命令使迟到的心跳失效。随后用 `automation_update` 暂停绑定的同一心跳，保留配置并 `view` 确认。暂停失败时报告真实状态并重试核实。单项暂停或临时断网期间继续巡查其他任务。恢复时按原范围重新核实并绑定。

```sh
python3 "$watch" pause --owner "$owner" --automation "$automation" --explicit
```
