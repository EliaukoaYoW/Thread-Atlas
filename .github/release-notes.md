## What's new in v0.31.5

- **Clearer update errors on Mac.** If an update is missing the installed navigation helper, the updater keeps the current version and explains why it stopped.
- **Reliable settings controls.** While saving, pairing, checking for updates, or installing an update, the dialog blocks conflicting actions and accidental dismissal. You can close it again if the operation fails.
- **Reopen the timeline tab once after updating.** This release removes the obsolete version label from the panel startup script. An already open tab may still show the previous layout or a reload warning. Close just the timeline tab and open it again.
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

## v0.31.5 更新内容

- **修复 Mac 更新校验**。如果更新包缺少本机已安装的定位助手，插件会保留当前版本并说明原因。
- **避免设置弹窗被误关**。保存、配对、检查更新或安装期间，暂时禁用冲突操作，防止按 Esc、点击遮罩或关闭按钮中断操作。操作失败后可正常关闭或重试。
- **更新后请重新打开一次时间线标签**。本次删除了面板启动脚本中已废弃的版本提示。旧标签可能仍显示原界面或提示新版暂未加载，关闭右侧时间线标签再打开即可。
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
