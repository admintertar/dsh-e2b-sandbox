# 开发与合并流程

1. 每项独立改动都必须从最新的 `origin/main` 创建专属分支和 Git worktree，例如 `git fetch origin main && git worktree add -b codex/<任务名> ../e2b-<任务名> origin/main`。每个任务只在自己的 worktree 内开发和提交，保留其他任务的改动。
2. 开发前对照 Issue 验收条件检查当前源码、测试与 `dist/`，列出已实现、部分实现、缺失和未验证项。完成后在本机只运行改动相关的快速测试和静态检查。
3. 将专属分支推送远端并回读确认提交 SHA。需要全量测试、构建、类型检查或其它重型验证时，调度会话先检查并分配 Box。Box 从 GitHub fetch 分支并 checkout 指定 SHA，执行 `npm ci`、`npm test` 和 `npm run build`（含类型检查）。Box 生成更新的 `dist/` 入口和声明后，将其取回任务 worktree，与源码及测试一同提交并推送，再由 Box 对最终提交 SHA 重跑测试、构建并核对产物。
4. 任务分支完成 Box 自测后创建面向 `main` 的 draft PR，按交接顺序等待串行集成。前一项完成本机验收并释放 Desktop 后，下一项由原执行会话重新 fetch `origin/main`，在自己的 PR worktree 纳入最新主线、处理冲突、提交推送，并申请 Box 对最终 SHA 重跑专项、完整测试和构建。调度合并前核对 PR 包含最新主线，远端 PR head 与 Box 通过的 SHA 一致。主线或 PR head 有变化时，原执行会话重新同步和验证。
5. 代码审查、PR 检查和 Box 验证通过后，由调度逐项合入 `main`。每次合并记录准确 SHA，并分配 Box 对该 SHA 运行完整 `npm test` 和 `npm run build`，核对生成的 `dist/` 与工作树。主线验证通过后，由唯一的本机 DSH Desktop 验收会话实际发送 Agent 消息并检查功能和 UI。该项验收期间保留集成名额，结束并释放 Desktop 后再推进下一项的同步、复验与合并。若任一阶段失败，原执行会话在隔离 worktree 修复并重复流程。调度最多同时运行三个执行会话，其他任务可并行编码、自测和准备 draft PR。

## 新版本发布验证

仅发布插件新版本时，按 [release-update-market](.agents/skills/release-update-market/SKILL.md) 在 `main` 上手动触发 `install-and-release.yml`，设置 `publish=true`。GitHub Actions 必须在 Windows 和 macOS 上分别验证 Git、源码目录和安装包三种方式均可安装并启动。日常开发、文档或技能修改、本地打包和补更已发布版本的市场条目均无需完整发布验证。
