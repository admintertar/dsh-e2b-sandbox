---
name: release-update-market
description: 发布本项目 dsh-e2b-sandbox 新版本并同步 awesome-dsh-plugin 插件市场的 tarball。适用于“推送新版本”“打包发布”“更新市场收录 PR”，也可单独补更已发布版本的下载地址或检查版本差异。
---

# 发布 E2B Sandbox 并更新插件市场

完整发布包含 GitHub Release 和市场条目更新。用户只要求检查时只读比对，只要求本地打包时止于验包。补更市场或恢复中断的任务时，从已完成的阶段继续，按用户授权范围执行远端操作。

## 确定版本和进度

- 核对插件仓库 `admintertar/dsh-e2b-sandbox`、根目录 `AGENTS.md`、工作区状态、最新本地及远端 `main`、待发布提交和已有 tag、Release、运行中的发布任务。保留其他任务改动，确认推送范围。
- 下文 `V` 表示去掉前缀 `v` 的插件版本号。优先采用用户指定版本。发新版本时根据上次发布后的变更选择未占用的语义版本。仅同步市场且未指定版本时，以 GitHub 最新正式 Release 为准。
- 若目标版本已发布，直接验收对应附件并同步市场。若正在发布，跟踪原 run。遇到同名 tag 指向其他提交、附件冲突或查询失败，先查清原因，避免重复发布、移动 tag 或覆盖已有资产。

## 打包和发布新版本

1. 按 `AGENTS.md` 从最新 `main` 建独立分支和 worktree。执行 `npm ci`，用 `npm version "$V" --no-git-tag-version` 同步 `package.json` 和 `package-lock.json` 的根包版本。更新 `README.md`、`README.zh.md` 的当前版本和安装示例，保留历史版本说明。
2. 在任务 worktree 运行 `npm test`、`npm run build` 和 `npm pack`。按下节检查本地包。提交版本文件、双语说明和有变化的 `dist/{index,client}.{js,d.ts}`，排除 `.tgz`。合并前若有冲突，回任务 worktree 解决并重验。合并后在 `main` 重跑全量测试和构建，确认 `git diff --exit-code -- dist` 通过，失败按仓库流程修复。
3. 推送经验证的 `main`，核实远端 SHA 与发布提交一致。普通 push 只跑验证。确认本次发布尚未触发后，执行一次：

   ```sh
   gh workflow run install-and-release.yml -R admintertar/dsh-e2b-sandbox --ref main -f publish=true
   ```

4. 按工作流、`workflow_dispatch` 事件、`main` 和发布 SHA 锁定本次 run ID。跟踪到结束，检查 `package`、Windows 和 macOS 的 `activate` 以及 `release` 都成功。工作流验证 GitHub、目录和 tarball 三种安装方式，再上传同一份已测包。失败时查对应 job 日志，重试前核对 tag、Release 和附件状态。此项目使用 GitHub Releases，无需 `npm publish`。

## 验收发布包

执行 `gh release view "v$V" -R admintertar/dsh-e2b-sandbox --json tagName,isDraft,isPrerelease,url,assets`。确认目标正式版已公开，tag 解析到该版本的发布提交。从 `assets` 选取文件名精确为 `dsh-e2b-sandbox-$V.tgz` 的附件，使用其公开下载 URL，避开 GitHub 自动生成的源码压缩包和临时重定向地址。

匿名下载附件到临时目录。可用 `gh api "repos/admintertar/dsh-e2b-sandbox/releases/tags/v$V"` 获取附件的 `browser_download_url` 和 `digest`。若提供 SHA-256，核对下载文件的摘要。对本地包和下载包分别执行以下检查，远端附件通过后才能写入市场 URL。

- 令 `archive` 指向待验包，用 `tar -xOf "$archive" package/package.json` 核实包名 `dsh-e2b-sandbox` 和版本 `$V`。
- 用 `tar -tzf "$archive"` 核实 `package/` 下的 JS 和类型入口、`cordis.patch.yml` 及语言文件。

## 同步市场条目

- 上游为 `awesome-dsh-plugin/awesome-dsh-plugin`，fork 为 `admintertar/awesome-dsh-plugin`。条目路径为 `data/plugins/admintertar__dsh-e2b-sandbox.yml`。
- 先查[原收录 PR #24467](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24467) 的状态、head 仓库、分支、SHA 和文件列表。原分支为 `add-admintertar-dsh-e2b-sandbox`。PR 仍开放且匹配时，从该 fork 分支最新提交建独立 worktree，复用原 PR。
- 原 PR 已合并或关闭时，检查上游默认分支的条目和后续开放 PR。优先复用匹配的自有 PR。条目已收录且需要更新、没有可复用 PR 时，从上游最新默认分支新建更新分支，推送到 fork 并向上游提更新 PR。若收录被关闭且条目缺失，核对关闭原因并报告，避免重复提交收录申请。
- 核对条目 `name`、`url` 对应插件仓库。仅修改顶层 `tarball` 为已验证的附件 URL。相同则跳过写入，发现更新版本时避免意外回退。解析 YAML 验证值，检查 `git diff --check` 和实际 diff，保留分类、双语描述及其他字段。只提交该文件并正常推送到目标 fork 分支。遇到并发更新先重新读取并比对，禁止强推。
- 只读检查时及推送后，查询 PR 最新 head SHA，按该提交回读远端 YAML，核对 `tarball` 与附件 URL 完全一致。若已合并，回读上游默认分支。检查 PR 校验结果，区分“PR 已更新，等待合并”和“上游条目已更新”。

以下命令适用于已核实的原 fork，`PR` 和 `HEAD_SHA` 取当前目标 PR 编号和查询返回的 `head.sha`。

```sh
gh api "repos/awesome-dsh-plugin/awesome-dsh-plugin/pulls/$PR" --jq '{state,repo:.head.repo.full_name,ref:.head.ref,sha:.head.sha}'
gh api "repos/admintertar/awesome-dsh-plugin/contents/data/plugins/admintertar__dsh-e2b-sandbox.yml?ref=$HEAD_SHA" -H 'Accept: application/vnd.github.raw+json'
```

交付时附版本、发布提交、验证结果、Actions 运行、Release、附件和市场 PR 链接，以及远端实际 `tarball`。若仅发布成功而市场同步失败，明确待补步骤，下次复用已发布附件。
