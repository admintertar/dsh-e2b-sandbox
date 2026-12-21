# 调度与执行技能保留核对

> 本文记录重构时的历史流程和测试结果。当前交付顺序以 [AGENTS.md](../../../../AGENTS.md) 和[调度技能](../SKILL.md) 为准。

## 文件来源

四个技能目录中的 15 个原受控文件按本地 `main@a96947a2f44de789cb034a1a01fe9286e7243069` 恢复到重构 worktree。原有脚本和 UI 元数据保留。保留 `e2b-issue-pr-workflow` 中的 `issue-development/SKILL.md`、`issue-development/scripts/progress.py` 与 `issue-orchestrator/SKILL.md` 最新流程更新。技能使用面向后续工作的通用阶段说明，不固定当前重构状态或已暂停的 Issue。

## 统一工作顺序

调度根据 Issue 依赖和当前并发安排执行会话。执行会话维护需求审计、开发文档和实现，推送专属分支后按需向调度申请 Box。Box 从远端 fetch 精确提交 SHA，执行依赖安装、专项及全量测试、类型检查和构建。dist 通过 Box 文件传输回专属 worktree，由执行会话提交并推送，再由 Box 对最终 SHA 复验。

Box 自测及 PR 检查通过后，执行会话创建面向 main 的 draft PR。PR 合并、主线复验和本机验收由已获授权的对应独立会话承接，可沿用同一独立会话顺序完成。主线复验在 Box 对精确合并 SHA 运行完整测试、类型检查和构建。本机验收使用对应 main 产物启动 dsh-desktop 与 E2B 插件，通过 DSH 真实会话消息触发目标功能并检查 UI。调度会话只协调资源、顺序和异常转交。

重型测试、依赖安装和构建不在本机执行。三个 Box 由调度按需分配，使用前核对 #15 的执行负责人和当前占用。各对应会话在关键节点新增 Issue 评论记录阶段结果，含界面的需求提供等宽字符示意图。调度会话负责资源、顺序和异常转交。

## 核对结果

- 四个技能的 `quick_validate.py` 均通过。
- `test_verification.py` 的验收台账回归测试通过 21 项，覆盖单一 Desktop 占用、FIFO 排序、主线前进后的过期队列拒绝、串行合并门禁、验收中主线前进和安全收尾。
- 四个技能目录全部 Python 脚本的语法解析及 `--help` 检查通过，技能相对链接均存在。
- `git diff --check` 通过。
- 本轮将验收台账校验拆出到 `scripts/verification_state.py`，由 `dispatch.py` 和 `verification.py` 共用，确保直接运行脚本和链接 worktree 都使用同一校验逻辑。

## 台账约束与串行边界

- `dispatch.py` 在共享写锁内读取验收台账。已有 queued、active 或 blocked 项时，拒绝后续任务进入 merging，以保持串行集成。
- `verification.py` 维护 Desktop 唯一占用和 FIFO。enqueue 只接受等于最新 `origin/main` 的完整 SHA，start/adopt、loaded/pass 按台账再次核对精确主线。实际验收由独立验收会话登记逐项目标、加载证据、结论和安全释放回执。
- 前一项验收释放 Desktop 后，下一项原执行会话同步最新主线、解决冲突、推送并在 Box 复验。对应独立会话按既有安排完成 PR 合并、主线复验和验收，调度依据回执协调顺序。
- 调度会话只维护派单归属、并发顺序、资源分配和异常转交。
