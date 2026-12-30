## What's new in v0.33.2

- **Background summaries in remote Linux chats** can reuse the proxy and CA settings of the Codex process that launched the plugin. No proxy URL needs to be entered in Thread Atlas.
- **CLI selection.** If a CLI fails to start, exits during setup or cannot confirm isolation, Thread Atlas checks other installed Codex CLIs within the same one-minute deadline. Excerpts are sent only after all checks pass. An explicit `CODEX_BINARY` pins the worker to that CLI.
- **Clearer troubleshooting.** If the available versions lack isolation support, the panel prompts you to upgrade Codex. These checks use no summary slots and do not delay individual turns. If your installation pins an older CLI, upgrade that binary or reinstall with a compatible CLI. The plugin never installs a CLI on your behalf.

- For a remote Linux session, update the plugin on the server as well as on your Mac.
- Use `thread-atlas.zip` for installation. The smaller `thread-atlas-linux-update.zip` is for the Linux in-panel updater only.

For installer-managed versions from v0.29.0 onward, open timeline settings in a chat on the target host, choose **检查更新**, and confirm the upgrade. For older versions, run the installer on that host.

## Install with Codex

Copy this into a Codex chat to install or update the timeline.

```text
Install timeline@thread-atlas.
Use the latest GitHub release from
EliaukoaYoW/Thread-Atlas. Verify
thread-atlas.zip against its .sha256
file before extracting it. Inside
Thread-Atlas, run
sh Install.command </dev/null
and confirm the plugin is enabled.
```

For manual installation on macOS, download **thread-atlas.zip** under Assets. Check it against **thread-atlas.zip.sha256**, extract the folder, then double-click **Install.command**.

New installations use your ChatGPT allowance to summarize selected conversation excerpts. For local summaries only, use `sh Install.command --local-only`.

## v0.33.2 更新内容

- **Linux 远程会话的后台摘要**可沿用启动插件的 Codex 进程中的代理与 CA 证书设置，无需在插件里填写代理地址。
- **自动选择可用的 CLI。** 候选 CLI 启动失败、准备期间提前退出或无法确认隔离时，会在原有的 60 秒内依次检查已安装的其他 Codex CLI。所有检查通过后才会发送问答。明确设置了 `CODEX_BINARY` 的安装只使用指定的 CLI。
- **明确提示版本问题。** 现有版本不支持隔离时，面板会提示升级 Codex。这类检查不占摘要调度次数，也不会让相关轮次进入冷却。若安装时固定了旧 CLI，请升级该文件或使用兼容的 CLI 重新安装插件。插件不会自行安装或升级 CLI。

- 使用 Linux 远程会话时，请在 Mac 和远程服务器上分别更新插件。
- 手动安装使用 `thread-atlas.zip`。较小的 `thread-atlas-linux-update.zip` 仅供 Linux 面板内更新使用。

通过安装包安装的 v0.29.0 及以上版本，可在对应环境的时间线设置中点 **检查更新** 并确认升级。更早版本请在运行插件的设备上使用安装包升级。

## 交给 Codex 安装

```text
请安装 timeline@thread-atlas。
从 GitHub 的 EliaukoaYoW/Thread-Atlas
最新 Release 下载 thread-atlas.zip
和 thread-atlas.zip.sha256。
校验通过后解压，在 Thread-Atlas 目录
执行 sh Install.command </dev/null
并确认插件已启用。
```

手动安装请下载附件中的 **thread-atlas.zip**，校验通过后完整解压，双击 **Install.command**。新安装默认使用 ChatGPT 账号额度整理问答摘录。如需仅在本机归纳，请改用 `sh Install.command --local-only`。
