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

## 发布条件：干净的源码目录必须能直接启用

DSH 从本地目录安装时直接链接该目录，跳过 `npm pack` 和 `prepack`，也不会替插件编译或安装依赖。即使 `dsh plugin add` 成功，启用时仍可能因缺少 `dist/index.js` 或运行时依赖而失败。**发布提交和安装包都必须自带可运行的编译产物。**

| 用途 | 仓库根目录下的 JavaScript | TypeScript 类型声明 |
| --- | --- | --- |
| Host 插件入口 | `dist/index.js` | `dist/index.d.ts` |
| Web 客户端入口 | `dist/client.js` | `dist/client.d.ts` |

1. 将这四个文件的变更与源码一起提交。用 `git show HEAD:package.json` 读取发布提交声明的入口，核对 `main` 指向 `./dist/index.js`，`types` 和 `exports` 与上表一致。用 `git ls-tree -r --name-only HEAD -- dist` 核实该提交包含全部四项，再用 `git diff --exit-code HEAD -- dist` 确认提交内容与本次构建一致。任一检查失败，修复后重新验证再发布。
2. 用仓库的 `test/install-smoke.py` 验证目录安装。CI 的 `activate` 作业使用全新检出，DSH 和 pnpm 安装在插件目录之外。保持被测目录没有 `node_modules`，禁止在其中先执行 `npm ci`、`npm run build` 或 `npm pack`，以免补齐缺失的文件或依赖。
3. 本地复验时，可将 `git archive <发布提交>` 导出到仓库外的空目录。在独立的 `DSH_HOME` 中执行 `dsh plugin --profile web add "<目录绝对路径>"`，确认安装路径链接到原目录，再执行 `dsh web --no-open --host 127.0.0.1 --port 0`。确认服务就绪、插件无导入或启用错误，随后关闭测试进程。若出现 `Cannot find module`、`failed to import` 或 `did not activate`，排查入口路径、已提交的产物和 `tsdown.config.ts` 的依赖打包配置。Windows 和 macOS 的目录启用验证都通过后才能发布。

## 打包和发布新版本

1. 按 `AGENTS.md` 从最新 `main` 建独立分支和 worktree。执行 `npm ci`，用 `npm version "$V" --no-git-tag-version` 同步 `package.json` 和 `package-lock.json` 的根包版本。更新 `README.md`、`README.zh.md` 的当前版本和安装示例，保留历史版本说明。
2. 在任务 worktree 依次运行 `npm test`、`npm run build` 和 `npm pack`。确认 `package.json` 的 `files` 包含 `dist`，按下节验收实际生成的 `dsh-e2b-sandbox-$V.tgz`。验收通过后提交版本文件、双语说明和有变化的编译产物，排除 `.tgz`。合并前若有冲突，回任务 worktree 解决并重验。合并后在 `main` 重跑全量测试和构建，按上节核对发布提交中的四个文件，失败按仓库流程修复。
3. 推送经验证的 `main`，核实远端 SHA 与发布提交一致。普通 push 只跑验证。确认本次发布尚未触发后，执行一次：

   ```sh
   gh workflow run install-and-release.yml -R admintertar/dsh-e2b-sandbox --ref main -f publish=true
   ```

4. 按工作流、`workflow_dispatch` 事件、`main` 和发布 SHA 锁定本次 run ID。跟踪到结束，检查 `package`、Windows 和 macOS 的 `activate` 以及 `release` 都成功。工作流验证 GitHub、目录和 tarball 三种安装方式，再上传同一份已测包。失败时查对应 job 日志，重试前核对 tag、Release 和附件状态。此项目使用 GitHub Releases，无需 `npm publish`。

## 验收安装包中的编译产物

分别检查本地 `npm pack` 生成的包和 GitHub Release 附件。令 `archive` 指向实际的 `.tgz`，用 `tar -tzf "$archive"` 确认上表四个文件全部位于包内的 `package/dist/` 下。

- 逐个读取包内文件，确认都是非空普通文件。本地包与本次构建的 `dist/` 逐字节比对，Release 附件与对应 tag 的发布提交中的 `dist/` 逐字节比对。
- 用 `tar -xOf "$archive" package/package.json` 核实包名 `dsh-e2b-sandbox` 和版本 `$V`。确认 `main`、`types` 及 `exports` 中的 `.` 和 `./client` 分别指向上表对应文件。检查包内的 `package/cordis.patch.yml` 和 `package/locale/*.json`。
- **任一文件缺失、为空、内容不符或入口指向错误，验包即失败。** 本地验包失败时停止发布，修复构建或打包配置后重新打包验收。远端验包失败时停止更新市场，报告具体版本和异常路径。

## 获取并核验 Release 附件

执行 `gh release view "v$V" -R admintertar/dsh-e2b-sandbox --json tagName,isDraft,isPrerelease,url,assets`。确认目标正式版已公开，tag 解析到该版本的发布提交。从 `assets` 选取文件名精确为 `dsh-e2b-sandbox-$V.tgz` 的附件，使用其公开下载 URL，避开 GitHub 自动生成的源码压缩包和临时重定向地址。

匿名下载附件到临时目录。可用 `gh api "repos/admintertar/dsh-e2b-sandbox/releases/tags/v$V"` 获取附件的 `browser_download_url` 和 `digest`。若提供 SHA-256，核对下载文件的摘要。按上节验收附件，通过后才能将其公开下载地址写入市场条目。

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
