---
name: issue-decision-email
description: 供 GitHub Issue 调度会话向用户发送有限范围的决策邮件，记录决策编号和 Gmail 线程，并核对该线程中的有效回复。适用于用户已同意通过邮件沟通，且需要等待明确选择时。
---

# 邮件决策往返

仅供当前调度会话在用户明确同意邮件沟通时使用 Gmail 插件。与 issue-orchestrator 的 Issue、会话和沙箱状态跟踪配合使用。仅访问当前决策关联的 Gmail 线程。收件人从仓库本地 Git 配置 `issueDecision.recipient` 读取，不在仓库文件中记录邮箱。

## 创建并发送决策请求

1. 先读取相关 Issue、评论、调度与执行进度，确认确实需要用户选择。只列出属于用户现有授权范围的选项，并记录 Issue 编号、执行会话标题与任务码、受阻原因、已确认事实、等待的影响及可独立继续的工作。排除凭据、密钥、私人信息和过量日志。
2. 在目标仓库的本地 Git 配置中设置用户指定的收件人。每个问题使用唯一决策编号，格式为 `E2B-ISSUE-<Issue>-<UTC日期>-<序号>-<随机后缀>`。用脚本创建记录。映射文件 `issue-decisions.json` 和锁文件保存在 Git common-dir 下，不得提交。

   ```sh
   git config --local issueDecision.recipient '<用户指定的收件邮箱>'
   python3 "$skill/scripts/decision.py" create --issue "$issue" --run "$run" --recipient "$(git config --local issueDecision.recipient)" --option A --option B --recommended A
   python3 "$skill/scripts/decision.py" list --active
   python3 "$skill/scripts/decision.py" show "$decision_id"
   ```

3. 邮件主题标注 `[需要决定]` 和完整决策编号。正文说明背景、已确认事实、带字母的选项及影响、推荐项理由、等待期间可以继续与需要暂停的工作、答复期限和逾期处理。不得把沉默视为同意。
4. 请用户在回复正文首行写完整决策编号和唯一选项，例如 `E2B-ISSUE-… 选择 A`，后续补充说明另起一行。发送前确认唯一收件人且没有 CC/BCC。通过 Gmail 工具只发送一次。保存返回的 threadId 和初始 messageId，并立即记录发送结果。

   ```sh
   python3 "$skill/scripts/decision.py" sent "$decision_id" --thread "$thread_id" --message "$initial_message_id"
   ```

   如果发送超时或结果没有 ID，先用 Gmail 搜索精确核对收件人及完整决策编号，确认 SENT、主题和发件人。找到原邮件时登记原有 ID，不要重发。没有搜索到邮件且发送状态仍不明时，在当前会话说明并等待检查。

## 巡查并处理回复

1. 调度心跳需运行 `python3 "$skill/scripts/decision.py" list --active`，逐项检查 `awaiting`、`reply_received` 和 `needs_clarification` 决策。对每一项只用登记的 threadId 调用 Gmail `gmail_get_thread`，并核对初始 messageId、决策编号、关联 Issue/任务状态和已处理回复。查询失败时保留原阻塞状态、报告核验失败并在后续心跳重试。
2. 只接受发件人精确匹配登记收件人的新邮件。忽略初始消息、转发、自动回复、退信及仅含引用原文的消息。仅解析正文中第一个非空行中的完整决策编号与单一选项。剥除 `>` 引用行，以及 `On ... wrote:`、`From:`、`Original Message`、`在……写道`、中文发件人/转发标记等引用边界之后的内容。若首行已落在引用区或无法区分新写内容与引用，不要自动选择。
3. 回复编号缺失或不匹配、选项不清楚、只提出问题、答案在可选范围之外，或多封回复给出相反选项时，继续保持待决，记录冲突并在当前会话汇报。不能让后来的相反答复静默覆盖冲突。脚本的 `reply` 命令记录发件人、线程、消息 ID、决策编号和选项，并防止线程错配、发件人错误和消息 ID 重放。用户在当前会话明确解决冲突后，记录该结论再结案。

   ```sh
   python3 "$skill/scripts/decision.py" reply "$decision_id" --thread "$thread_id" --message "$reply_message_id" --sender "$sender" --decision "$decision_id" --option A
   python3 "$skill/scripts/decision.py" show "$decision_id"
   ```

4. 单一且明确的邮件选项若属于用户原先授权范围，调度会话可直接按该选项继续，无需再向用户确认。邮件回复不扩大授权，不授权新的 Issue 范围、改写文件、访问云资源、产生费用、发送其他邮件、合并、发布或关闭。需要额外权限的动作按现有调度规则处理。
5. 决策完成后用 `close --status applied` 结案。取消或被新决策替代时，分别使用 `cancelled` 或 `superseded`，保留历史映射。终结后收到迟到回复，只记录并告知用户，不自动改写结果。重新提出的问题使用新编号和新邮件线程。

   ```sh
   python3 "$skill/scripts/decision.py" close "$decision_id" --status applied
   ```

用户在当前会话解决邮件回复冲突时，先登记会话确认的选项，再以 `applied` 结案。

   ```sh
   python3 "$skill/scripts/decision.py" resolve "$decision_id" --option B
   python3 "$skill/scripts/decision.py" close "$decision_id" --status applied
   ```

## 发送能力验证

已用 Gmail 插件成功发送一封能力测试邮件，并通过发件箱搜索及关联线程回读确认发送成功、收件人匹配且线程可读。尚未收到用户的测试回复，因此真实回复解析仍需在后续决策线程验证。

邮件收件检查依赖调度会话可用的 `issue-watchdog` heartbeat 或前台巡查，平台没有独立 Gmail 收件器。每次心跳唤醒都需读取待决清单，桌面、主机或网络恢复后补查。
