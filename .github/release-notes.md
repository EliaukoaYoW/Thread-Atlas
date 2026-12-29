## What's new in v0.31.4

- **Quieter settings.** The Mac helper runs in the background without a status row when it is working. The timeline footer no longer includes a navigation management menu or a list of trusted servers.
- **Consistent guidance.** Local Mac chats and remote Linux chats now show the same instructions for jumping to a turn. In narrow panels, the instructions wrap between phrases.
- **Trust is preserved.** A changed server key or revoked trust still requires confirmation. If you previously disconnected, you can reconnect in remote timeline settings. The privacy guide explains how to disable the Mac helper.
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

## v0.31.4 更新内容

- **精简设置**。Mac 定位助手正常运行时不再显示状态栏。移除「关于时间线」中的「管理定位」入口及已信任服务器列表。
- **统一定位说明**。Mac 本地会话与 Linux 远程会话使用相同的跳转说明。窄面板按短句换行，避免拆开「主对话」等词语。
- **保留已有信任记录**。服务器密钥变更或信任已撤销时仍需核对身份。此前手动断开的用户可在远程时间线设置中重新连接。停用 Mac 助手的方法见隐私说明。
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
