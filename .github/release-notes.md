## What's new in v0.31.3

- **Historical topics stay visible.** With background summaries off, the switch is disabled and explains how to enable it. Model grouping still requires a separate choice per chat.
- **Trust details stay out of everyday settings.** On Mac, open **关于时间线 → 管理定位** at the bottom of the timeline to manage trusted servers locally or reconnect a Linux workspace. A changed key or revoked trust still requires confirmation.
- **First use on Mac.** Connect to a trusted Linux host in Codex, open a local Mac timeline and grant Accessibility access. The first successful jump remembers that server for message navigation only. Windows desktops support copying a search phrase for manual lookup.
- Use `thread-atlas.zip` for installation. The smaller `thread-atlas-linux-update.zip` is for the Linux in-panel updater only. Both packages include the same settings fixes.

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

## v0.31.3 更新内容

- **历史主题开关始终可见**。关闭后台模型时，开关置灰并说明启用条件。使用模型整理历史主题仍需按会话单独开启。
- **日常设置默认隐藏信任信息**。在 Mac 的时间线底部打开「关于时间线」→「管理定位」，可在本地会话管理已信任的服务器，或在远程会话重新连接。密钥变化或信任已撤销时仍需核对身份。
- **首次使用**。先用 Codex 连接可信的 Linux 主机，在 Mac 打开本地时间线并允许辅助功能。首次跳转成功后自动记住服务器，仅用于消息定位。Windows 桌面端可复制定位词手动查找。
- 手动安装使用 `thread-atlas.zip`。较小的 `thread-atlas-linux-update.zip` 供 Linux 面板内更新使用，两个包都包含相同的设置修复。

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
