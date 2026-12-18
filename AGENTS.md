# 开发与合并流程

1. 每项独立改动都必须从最新的 `main` 创建专属分支和 Git worktree，例如 `git worktree add -b codex/<任务名> ../e2b-<任务名> main`。每个任务只在自己的 worktree 内开发、构建和提交，保留其他任务的改动。
2. 开发完成后，在该 worktree 内运行与改动相关的基本测试和 `npm run build`（含类型检查）。可用 `npm test -- <测试文件>` 运行针对性测试，或用 `npm test` 运行全部测试。将更新的 `dist/` 入口和类型声明与源码一同提交。
3. 基本测试和编译全部通过后，才可合并到 `main`。若合并前需要解决冲突，在任务 worktree 内处理并重新验证。
4. 每次合并后，在 `main` 上运行完整的 `npm test` 和 `npm run build`。若验证失败，在独立 worktree 中修复并重复上述流程，直到主分支验证通过。
