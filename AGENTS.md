# 开发与交接流程

1. 每项独立改动从创建时最新的 `origin/main` 创建专属分支和 Git worktree，例如 `git worktree add -b codex/<任务名> ../e2b-<任务名> origin/main`。一个 Issue 由同一执行会话沿用原任务码、分支和 worktree 开发、测试、验收和返修，只在自己的 worktree 提交，保留其他任务的改动。调度会话协调依赖、资源和交接，同时最多安排三个活跃执行会话。
2. 开发前对照 Issue 验收条件检查源码、测试与 `dist/`，列出已实现、部分实现、缺失和未验证项。执行会话在自己的 worktree 运行相关快速测试和静态检查，推送专属分支并回读远端版本。仅修改流程脚本、技能或文档时，在该分支验证对应脚本、临时台账和说明的一致性。
3. 插件全量测试、构建、类型检查及其他重型验证由调度分配 Box。Box 从 GitHub fetch 执行分支，检出对应提交，运行 `npm ci`、专项测试、`npm test` 和 `npm run build`（含类型检查）。取回更新的 `dist/` 入口和声明，在原 worktree 提交推送后，由 Box 复验最终分支版本并核对产物。
4. 插件分支自测通过后，由原执行会话按 FIFO 独占本机 DSH Desktop，安装该分支已验证的产物，核对加载版本和包摘要，通过真实 Agent 消息逐项验收功能和 UI。结束时清理并释放 Desktop。未通过由原执行会话在原分支修复重测，未验证记录缺口并补验。
5. 所有适用检查通过后，执行会话才从该分支创建面向 `main` 的 draft PR，已有 PR 沿用原单。合并会话核对分支、验收证据、PR head、代码审查和 PR 检查。主线前进且可直接合并时，按已核对的 PR head 合并。仅在实际合并冲突时，由原执行会话在原 worktree 纳入最新主线、解决冲突并更新同一 PR。凡代码、测试、依赖、运行配置或产物发生变化，重新完成分支自测和受影响的本机验收。仅改开发记录且经 Git 核对的提交可沿用原证据。
6. 合并和主线复验共享唯一集成名额。已获授权的合并会话报告合并 SHA，插件改动在 Box 对该 SHA 运行完整 `npm test` 和 `npm run build`，核对 `dist/` 与工作树。主线复验通过后由原执行会话回填，按授权关闭 Issue。失败交回原执行会话在原分支修复并重走受影响阶段。

调度与执行共用调度指定的同一版本 [调度技能](.agents/skills/issue-orchestrator/SKILL.md)、[开发技能](.agents/skills/issue-development/SKILL.md)、[巡查技能](.agents/skills/issue-watchdog/SKILL.md) 和台账脚本。旧 worktree 从调度提供的路径读取这些规则和脚本，业务代码和测试取自各自执行分支。

## 新版本发布验证

仅发布插件新版本时，按 [release-update-market](.agents/skills/release-update-market/SKILL.md) 在 `main` 上手动触发 `install-and-release.yml`，设置 `publish=true`。GitHub Actions 必须在 Windows 和 macOS 上分别验证 Git、源码目录和安装包三种方式均可安装并启动。日常开发、文档或技能修改、本地打包和补更已发布版本的市场条目均无需完整发布验证。
