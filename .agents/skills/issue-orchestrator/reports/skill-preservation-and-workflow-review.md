# 调度与执行技能保留核对

## 文件来源

四个技能目录中的 15 个原受控文件按本地 `main@a96947a2f44de789cb034a1a01fe9286e7243069` 恢复到重构 worktree。原有脚本和 UI 元数据保留。保留 `e2b-issue-pr-workflow` 中的 `issue-development/SKILL.md`、`issue-development/scripts/progress.py` 与 `issue-orchestrator/SKILL.md` 最新流程更新。技能使用面向后续工作的通用阶段说明，不固定当前重构状态或已暂停的 Issue。

## 统一工作顺序

调度先核对最新 `origin/main`、需求现有实现、依赖和模块边界。每个 Issue 使用独立执行会话、任务码、分支和 worktree，同时最多运行三个执行会话。执行会话本地完成编码和轻量检查，推送专属分支后按需向调度申请 Box。Box 从远端 fetch 并 checkout 完整提交 SHA，运行依赖安装、专项及全量测试、类型检查和构建。生成的 `dist/` 通过 Box 文件传输回本地专属 worktree，执行会话提交并推送，再由 Box 对最终 SHA 复验。

Box 自测及 PR 检查通过后创建面向 main 的 draft PR。调度审查依赖、文件范围、差异和验证证据，按仓库规则合并。主线完整测试、类型检查和构建在 Box 对精确合并 SHA 运行。通过后由调度登记唯一 FIFO Desktop 验收队列。独立验收会话使用对应 main 产物，在本机安装并启动 dsh-desktop 与 E2B 插件，通过 DSH 真实会话消息触发目标功能并检查 UI。验收失败交回原执行责任。修复经同一推送、Box、draft PR、合并、主线检查和串行验收流程闭环。

重型测试、依赖安装和构建不在本机执行。三个 Box 由调度按需分配，使用前核对 #15 的执行负责人和当前占用；每次关键进展及状态更新使用新的 Issue 评论，避免改写旧评论。含界面的 Issue 保留等宽字符示意图要求。

## 核对结果

- 四个技能的 `quick_validate.py` 均通过。
- `test_verification.py` 的验收台账回归测试通过 21 项，覆盖单一 Desktop 占用、FIFO 排序、主线前进后的过期队列拒绝、串行合并门禁、验收中主线前进和安全收尾。
- 四个技能目录全部 Python 脚本的语法解析及 `--help` 检查通过，技能相对链接均存在。
- `git diff --check` 通过。
- 本轮将验收台账校验拆出到 `scripts/verification_state.py`，由 `dispatch.py` 和 `verification.py` 共用，确保直接运行脚本和链接 worktree 都使用同一校验逻辑。

## 串行验收流程修正

- `dispatch.py` 在共享写锁内读取验收台账。已有排队、进行中或阻塞的 Desktop 验收时，下一项不能进入 `merging`。
- `verification.py enqueue` 只接受等于最新 `origin/main` 的完整 SHA，不能用旧提交刷新 `main_at_enqueue`。
- 验收开始、加载插件和登记通过时重新核对最新主线。主线在验收期间前进时保留现场，交调度按已有证据安全收尾。
- 下一项在前一项释放 Desktop 后由原执行会话同步最新主线、处理冲突、推送并在 Box 重验最终 SHA，再由调度合并和进入下一轮验收。
