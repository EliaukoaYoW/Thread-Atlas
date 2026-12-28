## What's new in v0.31.2

- **Smaller updates for Linux workspaces.** Once v0.31.2 is installed, the Linux updater downloads only the plugin files, about 180 KB. It skips the two Mac binaries and screenshots, retries interrupted downloads once and verifies SHA-256 before installation.
- **Upgrading from v0.31.1 or earlier?** Your current updater still downloads the full archive. If it times out, install the full `thread-atlas.zip` on the Linux host once. The `thread-atlas-linux-update.zip` asset is for the in-panel updater only.
- Mac users can keep v0.31.1. Remote navigation and the Mac helper protocol are unchanged.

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

## v0.31.2 更新内容

- **Linux 后续更新约 180 KB**。装好 v0.31.2 后，面板只下载运行所需的文件，省去两个 Mac 助手和产品截图。下载中断可自动重试一次，安装前仍校验 SHA-256。
- **从 v0.31.1 及更早版本升级**时，旧更新器仍会下载完整包。若遇到超时，请在 Linux 服务器上使用完整的 `thread-atlas.zip` 升级一次。`thread-atlas-linux-update.zip` 仅供面板内更新使用。
- Mac 可继续使用 v0.31.1。远程定位功能和助手协议保持不变。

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
