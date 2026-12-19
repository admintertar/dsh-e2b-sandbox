---
name: release-update-market
description: 发布 DSH 插件的新版本并同步插件市场的 tarball。仅发布新版本时要求使用 GitHub Actions 在 Windows 和 macOS 验证 Git、源码目录和 tarball 安装后能启动，也可用于首次收录、补更已发布版本的市场地址或检查版本差异。
---

# DSH 插件发布与市场同步

这是一套适用于不同 DSH 插件仓库的通用流程。先从当前项目发现包名、入口、构建产物、发布工作流、GitHub 仓库、市场仓库、收录条目和已有 PR，再执行对应阶段。不要把其他插件的包名、路径、版本、PR、分支或产物目录带入当前任务。

仅发布插件新版本时才需要完整的 GitHub Actions 发布验证。日常开发、文档或技能修改、本地打包和补更已发布版本的市场条目，只执行相关的本地检查和远端附件验收，不重跑完整发布 CI。

## 发现当前插件的发布状态

- 读取仓库根目录 AGENTS.md、package.json、锁文件、README、.github/workflows/ 和已有发布脚本。记录 package.json 的 name、version、repository.url、main、types、exports、files、scripts、dsh 声明和包管理器。
- 从 main、Git 远端、tags、GitHub Releases 和 Actions runs 核对当前提交和发布状态。记录工作区未提交内容，保留其他任务改动，不自动清理或覆盖。
- 从 package.json 的 repository.url 和 Git 远端确定插件仓库。再搜索插件市场仓库的开放 PR 和 data/plugins 条目，按插件仓库 URL、包名和条目文件名匹配已有收录 PR。
- 记录市场上游仓库、用户 fork、条目路径、PR 编号、head 仓库、分支、SHA、当前 tarball 和检查状态。首次收录没有已有 PR 时，按市场仓库的投稿规则创建一个只包含该插件条目的 PR。
- 下文 V 表示去掉前缀 v 的版本号，PACKAGE 表示 package.json 的 name。优先采用用户指定版本。仅同步市场且未指定版本时，以最新正式 GitHub Release 为准。
- 已有版本只需要补市场时，直接验收现有 Release 附件并更新条目。目标版本正在发布时，跟踪原 run。遇到同名 tag 指向其他提交、附件冲突、市场条目冲突或查询失败，先查清原因，避免重复发布、移动 tag 或覆盖已有资产。

## 发布提交必须能直接启用

DSH 从本地目录安装时直接链接目录，跳过 npm pack 和 prepack，也不会替插件编译或安装依赖。Git 安装不能依赖 prepare 或其他生命周期脚本现场生成入口。发布提交必须自带所有运行时 JavaScript 入口和构建后的资源，用户拿到干净源码目录就能启用。

1. 从 package.json 的 main、exports、DSH 声明、构建配置和项目文档确定所有运行时入口。入口可能位于 dist、lib、host/lib、web/lib 或其他目录。不要假设固定目录或文件名。
2. 把所有声明的运行时 JavaScript、类型声明和运行时资源列成入口清单。逐个确认它们在发布提交中存在、非空，并与本次构建结果一致。用 git ls-tree -r --name-only <发布提交> 核对提交清单。
3. 确认 package.json 的 files、打包配置或等效发布配置会把入口和运行时资源放进 tarball。包内路径必须与 main、types 和 exports 完全一致。
4. 检查 package.json.scripts。Git 安装测试不得显式放行或依赖插件的 prepare、preinstall、install、postinstall、prepack 等脚本生成运行入口。项目可以保留用于维护者本地打包的构建命令，但发布提交必须已经包含生成结果。

## 仅发布新版本时执行完整 GitHub Actions 验证

在 main 上发布新版本时，必须使用项目的 GitHub Actions，在 windows-latest 和 macos-latest 上分别验证三种安装来源，共六项。先读取项目现有工作流和测试脚本，确认它们覆盖以下要求。已有 CI 只覆盖 Git 和本地目录时，先增加 tarball 安装测试。已有 CI 只在一个平台运行时，先增加另一个平台。缺少实际启动检查时，先补启动检查。

| 安装来源 | 两个平台都必须满足 |
| --- | --- |
| Git 仓库 | 使用仓库 URL 加 #<发布 SHA> 安装，直接使用该提交自带的构建产物。安装配置不得显式放行插件的 prepare、preinstall、install、postinstall 或其他构建生命周期脚本。 |
| 本地源码目录 | 使用全新检出的源码目录直接链接。安装前禁止在插件目录执行 npm install、npm ci、pnpm install、构建或打包，也禁止复制产物。被测插件目录安装前后都不得出现 node_modules。 |
| tarball | 安装打包作业上传的同一份 .tgz。发布时复用这份已经验证的文件。 |

每种安装使用独立的 DSH_HOME 和全新 DSH profile。安装前记录插件目录状态、入口文件摘要和 package 生命周期脚本。安装后核对插件注册、版本、入口和链接或包路径，再真实启动 DSH Web 或对应宿主，确认插件导入、启用和服务启动成功。测试脚本需要明确输出每个平台的三种成功标记。

GitHub Actions 可以在插件目录之外安装 DSH、pnpm 和构建依赖。不要把这些动作误判为插件安装。区分插件源码目录和 DSH 临时运行目录，确认插件目录没有依赖预装。Git 安装和目录安装的日志不得出现插件现场编译行为。

只有以下条件全部满足后才可创建新 Release。

- package、Windows activate、macOS activate 和 release 作业成功。
- 六项安装和启动测试全部执行，没有跳过、失败或依赖现场编译。
- 发布 run 的 headSha 与预期发布提交一致。
- 日志能按平台看到 Git、directory、tarball 三种成功标记。

使用项目实际的 workflow 文件查询 run，不要假设文件名固定。普通 push、文档修改、技能修改和补更市场条目不触发这一完整门槛。

## 打包和创建新 Release

1. 按当前仓库 AGENTS.md 从最新 main 创建独立分支和 worktree。同步 package.json、锁文件和面向用户的版本说明，保留历史版本信息。
2. 在任务 worktree 运行项目要求的测试、类型检查、构建和打包命令。使用入口清单验收源码目录和实际 .tgz。提交源码、版本文件和所有需要随仓库交付的编译产物，排除临时 .tgz。
3. 合并到 main，按 AGENTS.md 在 main 运行完整本地测试和构建，确认构建没有改动未提交的入口文件。推送后核实远端 SHA。
4. 仅在确认是新版本发布且用户已授权时，手动触发发布工作流的发布开关。锁定 workflow、事件、分支和发布 SHA，等待双平台六项测试通过。不要把本地构建成功称为 GitHub Actions 验证成功。
5. 发布工作流应上传经过六项测试的同一份 tarball，并以该文件创建 GitHub Release。项目没有 npm 发布流程时，不执行 npm publish。

## 验收 tarball

分别检查本地打包文件和 GitHub Release 附件。使用包元数据确定入口列表，不要只检查一个入口。

- 用 tar -xOf "$archive" package/package.json 核实 name、version、main、types 和 exports。所有声明的运行时 JS 入口、类型声明和运行时资源都必须存在于 package/ 下，且是非空普通文件。
- 逐个将包内入口与本次构建的工作树文件逐字节比较。Release 附件还要与该 tag 对应发布提交中的文件逐字节比较。
- 用 tar -tzf "$archive" 检查 DSH patch、语言文件和其他 files 声明内容。下载 Release 附件时核对公开 browser_download_url 和 GitHub 提供的 SHA-256 digest。
- 任一入口缺失、为空、内容不符、包版本不符或入口指向错误，验包即失败。新版本发布停止在此处，补更市场停止在此处，先修复并重新验收。

## 更新插件市场条目

- 从当前插件的仓库地址、已有收录条目和开放 PR 发现市场上游与 fork。优先复用仍开放且 head 属于当前用户 fork、内容属于当前插件的 PR。不要固定使用其他插件的 PR 编号或分支名。
- 原 PR 已合并或关闭时，检查上游默认分支的条目和后续开放 PR。条目已存在且需要更新、没有可复用 PR 时，从上游最新默认分支创建更新分支，推送到 fork 并向上游提更新 PR。条目缺失时按市场仓库的收录流程处理。
- 核对条目中的 name 和 url 对应当前插件仓库。只修改顶层 tarball 为已验证的 GitHub Release 附件 URL，保留分类、双语描述、截图和其他字段。相同 URL 跳过写入，较旧版本不得覆盖较新版本。
- 解析 YAML，检查 git diff --check 和实际 diff。只提交条目文件并正常推送到目标 fork 分支，禁止强推。推送后重新查询 PR 的最新 head SHA，按该 SHA 回读远端条目，确认 tarball 与附件 URL 完全一致。
- 区分 PR 已更新、等待合并和上游条目已更新。如果市场检查因仓库年龄、自动扫描或其他外部条件失败，记录具体检查和状态，不重复提交或关闭重开 PR。

## 交付

同步市场后附版本、GitHub Release、附件 URL、市场 PR 和远端实际 tarball。发布新版本时另附发布提交、Actions run、Windows 和 macOS 六项安装启动结果。若发布成功而市场同步失败，明确待补步骤，下次复用已发布附件。
