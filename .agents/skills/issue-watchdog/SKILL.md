---
name: issue-watchdog
description: 仅供 E2B 调度会话使用。设置和恢复唯一的 30 分钟心跳，只读核对调度看板 #15、dispatch 台账与真实执行会话状态，确认冲突后通知协调。
---

# 调度看板巡查

由 [issue-orchestrator](../issue-orchestrator/SKILL.md) 的当前调度会话调用。调度负责派单、依赖与并发协调、资源分配、异常转交和状态台账巡查。执行会话维护开发文档、分支、Issue 评论和 #15 进度，并由执行会话本人完成预合并本机验收。合并会话负责 PR 合并和 main 完整测试，主线复验与回填按交接安排处理。

## 启用与恢复已有心跳

1. 在本机仓库读取 `python3 "$dispatch" status`。`$dispatch` 指向 [dispatch.py](../issue-orchestrator/scripts/dispatch.py)，`$watch` 指向 [watchdog.py](scripts/watchdog.py)。两者共用 Git common-dir 中的调度记录和写锁。`$owner` 取当前调度会话的 `CODEX_THREAD_ID`，缺失时先从 Codex 核实当前线程。核对已有 watchdog 的 owner、automation、issues 和 active，确认归属。
2. 启动或继续调度时，先按已有 automation ID 用 Codex `automation_update` 的 `view` 查询。缺 ID 或创建响应丢失时，从本机 Codex automations 目录按名称、heartbeat 类型和目标线程核对，确认没有匹配项后才创建。已有匹配项按完整字段更新，保留用户配置。用户主动暂停的心跳等待明确恢复指令。
3. 用 `automation_update` 创建或恢复当前调度会话的唯一 heartbeat，目标为当前调度线程，名称用“E2B 调度看板 · #15”，默认每 30 分钟，用户指定间隔优先。提示词使用下方只读巡查范围，并填入真实仓库和本批 Issue。通过 view 确认状态、间隔和归属，再用返回的真实 automation ID 绑定本地记录。恢复和补位均复用原绑定。若创建失败，报告具体缺口，避免重复创建。

> 每 30 分钟只读核对本批 Issue 的 #15 调度看板、dispatch.py 状态与真实执行会话状态。按任务码、执行会话名称、线程、分支和 worktree 找到对应会话。只读取身份与运行状态。确认看板运行状态与实际已终止会话冲突、漏记实际运行任务、归属不一致、重复占用或台账损坏后才通知。正常且一致时保持安静。巡查内容限于看板与会话状态对应关系。

```sh
python3 "$watch" bind --owner "$owner" --automation "$automation" --issues "$issue_a" "$issue_b"
```

配置和绑定属于启用或恢复事件中的管理操作。周期心跳只执行下方只读核对。

## 每 30 分钟核对

1. 读取仓库 `dispatch.py status` 和 GitHub Issue #15 中的执行任务表，核对本地心跳绑定仍属于当前调度会话和本批范围。过期或已暂停的触发直接结束。
2. 对照每个运行中任务的 Issue、任务码、执行会话名称、线程 ID、分支和 worktree。使用 Codex `list_threads` 找到对应线程，再用 `read_thread` 的元数据核对身份和运行状态。需要确认终止原因时，只补读与状态判定相关的末次交接或错误信息。
3. 看板标记运行中，但对应执行会话已明确结束、停止或被取消，且已排除正常交接、等待输入和在途操作时，记为状态冲突。看板缺少实际处于运行状态的执行任务、任务码与会话或分支不匹配、出现重复占用或看板无法解析时，也记为异常。
4. `idle`、`notLoaded`、读取失败或线程状态不明时保留看板现场，复核后再判定。单次等待超时、旧时间戳和无新评论只作为状态线索。
5. 确认异常后通知当前调度会话，列出 Issue、任务码、看板状态、实际线程状态和具体冲突。正常且一致时保持安静。心跳操作限于只读核对与异常报告。

## 事件交接

执行会话在开发文档完成、申请 Box、测试失败、draft PR 就绪或遇到阻塞时主动通知调度。调度根据请求协调依赖、资源、顺序或异常转交。确认意外中断后的恢复沿用原会话、任务码、分支、工作树和资源归属，并按本轮已有授权单独处理。

普通开发、Issue 评论内容、PR 细节、Box 操作、主线复验、本机验收和 Gmail 由对应会话按事件处理，其中本机预合并验收由执行会话本人完成，周期巡查只核对看板与会话运行状态。

## 暂停与继续

用户明确暂停或取消本轮巡查时，先核实同一 owner 与 automation，运行下方命令使迟到触发失效，再用 `automation_update` 暂停绑定的同一心跳，保留配置并通过 view 回读。正常批次结束时，依据对应会话的完成与资源释放回执处理暂停。脚本要求的既有安全前提或错误回执交调度协调。

```sh
python3 "$watch" pause --owner "$owner" --automation "$automation" --explicit
```

`--explicit` 仅用于用户明确暂停本轮的指令。恢复时核对原范围与归属，复用同一 automation 和绑定。

Heartbeat 触发的会话消息只传递看板冲突和状态证据，调用跨会话消息工具时省略 `thinking` 和 `model`，不得改变调度会话或执行会话已有的思考强度。
