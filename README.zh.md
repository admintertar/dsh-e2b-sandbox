# DSH E2B 沙箱插件

`dsh-e2b-sandbox` 为 DSH 提供 E2B 兼容沙箱管理、命令和文件工具，以及设置页。默认配置面向阿里云 Agent Sandbox 极速版，也可连接其他兼容 E2B API 的服务。

## 功能

- 在 DSH 设置中配置 API URL、Sandbox 域名、模板、超时和 API Key。阿里云默认 API URL 为 `https://api.cn-hangzhou.sandbox.aliyuncs.com`，域名为 `cn-hangzhou.sandbox.aliyuncs.com`，模板为 `code-interpreter-v1`。地域由 URL 与域名决定。
- 通过 Agent 工具创建、列出、连接、查询、暂停、恢复和销毁 Sandbox。Agent 按任务决定创建或复用。
- 在所选 Sandbox 中执行 shell 命令、读取和写入文本文件。
- 将当前 DSH 会话工作区新增文件上传到 Sandbox。已有路径会先返回重复路径清单，Agent 决定跳过或在单独调用中确认覆盖。

## 安装与启用

0.2.0 已发布到 [GitHub Releases](https://github.com/admintertar/dsh-e2b-sandbox/releases)。使用 DSH 0.3.0-rc.4 时，可在插件源码目录打包安装，或下载对应 tarball 安装。

```sh
npm ci
npm pack
dsh plugin --profile web add "$PWD/dsh-e2b-sandbox-0.2.0.tgz"
```

使用 [GitHub Releases](https://github.com/admintertar/dsh-e2b-sandbox/releases) 上的预构建包时，选择文件名以 `dsh-e2b-sandbox-` 开头的 `.tgz`，将上面安装命令中的本地路径换成该文件的下载地址。

Web 版请检查 `$DSH_HOME/profiles/web/package.json` 中的 `dsh.profile.bundles` 数组，添加 `"dsh-e2b-sandbox"` 或用它替换旧包名 `@deepseek-ai/dsh-e2b-sandbox`。运行 `dsh web --dump-config` 检查同名条目，用 `dsh web` 启动 Web 服务。

桌面版由应用管理 `desktop` profile。请通过桌面应用的插件管理界面安装并启用 `dsh-e2b-sandbox`。从旧包升级时，先禁用旧插件。

在 Windows 上使用本地目录时，解压源码后在插件管理器中选择包含 `package.json` 和 `dist/` 的目录，例如 `D:\dsh-e2b-sandbox`。DSH 直接链接该目录。v0.2.0 加入了 DSH 原生会话面板 E2B 沙箱集成，更新目录后重启 DSH 即可。

如果启用时报 `Cannot find module .../dist/index.js`，请用上面生成的 `.tgz` 重新安装。直接安装 Git 仓库时，DSH 可能跳过构建。维护者修改源码后请运行 `npm run build`，将 `dist/` 中更新的 JS 和类型声明与源码一起提交。

**迁移旧设置**。退出 DSH，备份该 profile 和 `$DSH_HOME` 根目录下已有的 `cordis.patch.yml`。找到本插件的 `id: e2b-sandbox` 条目，将 ID 改为 `dsh-e2b-sandbox`。如果条目包含 `name`，也将其改为 `dsh-e2b-sandbox`。保留原有的 `config` 和凭据引用。

打开 **设置 → E2B 沙箱**，选择「阿里云极速版」或「自定义 E2B」。将阿里云 Agent Sandbox 控制台或自定义服务签发的 API Key 填入对应预设并保存。插件自动管理两个预设各自的 DSH 凭据，升级时沿用原引用。保存后页面仅显示配置状态。修改端点或密钥后，用创建或连接工具重新选择沙箱。

API Key 由 Host 的凭据服务读取并只用于控制面请求，不会传给 Agent、工作区上传内容或沙箱环境，也不会出现在普通工具输出中。

会话各自选择沙箱，云端可管理的资源由 API Key 的授权范围决定。共用一个密钥的会话可访问同一批沙箱。连接已暂停的阿里云沙箱会恢复运行，暂停期间可能产生磁盘费用。

阿里云沙箱可创建和运行不代表当前账号的函数同时启用了暂停能力。调用 `e2b_pause_sandbox` 时，如果服务端返回「`pauseSession is not enabled for this function`」，表示该函数未开启暂停配置。工具会如实报告错误，Agent 可改为销毁沙箱；是否启用该能力需在阿里云侧处理。

## Agent 工具

| 工具 | 用途 |
| --- | --- |
| `e2b_create_sandbox` | 按默认模板创建并选择 Sandbox，可传模板覆盖值 |
| `e2b_list_sandboxes` | 列出当前凭据可见的前 50 个 Sandbox |
| `e2b_connect_sandbox` | 连接指定 ID 并将其选为当前会话 Sandbox |
| `e2b_get_sandbox_info` | 查询 Sandbox 生命周期信息 |
| `e2b_pause_sandbox`、`e2b_resume_sandbox`、`e2b_destroy_sandbox` | 管理当前所选 Sandbox 生命周期；暂停能力可能需在服务端为函数开启 |
| `e2b_run_command` | 执行 shell 命令 |
| `e2b_read_file`、`e2b_write_file` | 读写所选 Sandbox 中的文本文件 |
| `e2b_upload_workspace` | 比较并上传当前会话工作区文件 |

## 上传工作区与确认覆盖

上传源为 DSH 会话当前选中的本地工作区。切换到远程执行主机后，上传工具会提示先选择本地工作区。上传过程中切换目录会中止后续写入。

1. Agent 调用 `e2b_create_sandbox`，参数为 `{}`，或调用 `e2b_connect_sandbox`，参数为 `{"sandbox_id":"<沙箱 ID>"}`。
2. 调用 `e2b_upload_workspace`，参数为 `{}`。Host 逐文件上传新增项到 `/home/user/workspace`，保留相对路径。运行项目命令时将 `e2b_run_command` 的 `cwd` 设为返回的 `workspace_dir`。
3. 查看 `uploaded_paths`（已上传）、`unchanged_paths`（同内容）、`conflicts`（不同内容）和 `blocked_paths`（禁止覆盖）。默认跳过所有重复项。若决定覆盖 `src/main.ts`，须先确认它在 `conflicts` 或 `unchanged_paths` 中，再用本次返回的 `scan_id` 单独调用 `e2b_upload_workspace`。

```json
{"overwrite_scan_id":"<scan_id>","overwrite_paths":["src/main.ts"]}
```

确认限同一会话和沙箱连接使用一次，10 分钟内有效。Host 会复核工作区清单、文件内容和对应的远端状态。确认失效时用 `{}` 重新扫描。上传按文件生效，中断时可能已写入部分文件。插件串行处理同一沙箱的上传和文本写入。SDK 的检查与写入分两步执行，上传期间请避免其他进程或命令并发修改目标文件。

每次最多 10,000 个文件、单文件 64 MiB、合计 256 MiB。工具跳过符号链接、`.git`、`node_modules`、`.ssh`、`.aws`、`.npmrc`、`.netrc`、`.env`、`.env.*` 和常见私钥文件。其他文件即使被 `.gitignore` 忽略也可能上传，请先检查工作区中的敏感数据。

阿里云极速版的 32 MiB 单次请求体上限包含封装开销。插件将文件按最多 8 MiB 分块，自定义服务先尝试整文件传输，在明确返回请求过大时对超过 8 MiB 的文件分块。新增和确认覆盖均先写同目录临时文件，多块时在沙箱内使用 `cat` 合并，校验大小和 SHA-256 并复查目标后再重命名。请为分块和合并副本预留空间。[阿里云上传限制](https://help.aliyun.com/zh/agent-sandbox/upload-large-files-to-fc-agent-sandbox)

会话活动显示当前文件已确认的字节数及合并、校验和更新阶段。工具返回 `uploaded_bytes` 和 `uploaded_paths`。失败时查看 `failed_path`、`failed_phase`、`failed_chunk` 和 `confirmed_bytes`，`cleanup_failed_paths` 列出临时文件清理未确认的对应路径。移动结果未知时先核对目标，用 `{}` 重新扫描并确认冲突后重试。

## 范围和兼容说明

插件使用专用 E2B 工具，不替换 DSH 内置 Bash 或 Filesystem。首版不提供 CPU／内存规格、网络策略或 OSS 挂载配置。阿里云 E2B 兼容服务的 API 能力可能与完整 E2B 服务存在差异。

同一会话重新扫描后，旧的覆盖确认立即失效。沙箱管理和文件操作限于上表列出的工具。文件自定义元数据、Volume 管理和模板标签等能力以[阿里云 E2B 兼容说明](https://help.aliyun.com/zh/agent-sandbox/e2b-compatibility-explanation)为准。

源码仓库提供可选的阿里云联调脚本。设置 `DSH_E2B_API_KEY` 后运行 `node test/aliyun-smoke.mjs cn-shenzhen`。脚本创建临时沙箱，执行 `echo hello`，验证文件读写，并尝试暂停和恢复后销毁沙箱。若函数未启用暂停，脚本会报告跳过暂停检查。执行会产生沙箱使用费用。

更多背景和验收范围见[需求文档](docs/requirements/e2b-sandbox-plugin-requirements.md)。

在对话框右上角打开会话面板。“E2B 沙箱”条目右侧显示沙箱已运行时长。点击条目可查看剩余时间和当前操作，也可暂停沙箱或确认销毁。到期后插件会向服务端复查，暂时无法确认状态时会自动重试。收起面板时，会话岛只提示正在执行的工具。[会话面板集成](docs/requirements/e2b-sandbox-plugin-requirements.md#会话面板集成)
