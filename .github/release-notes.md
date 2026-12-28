## What's new in v0.31.1

- **Click a turn in a Linux workspace to jump to the message on Mac.** Update both machines and open a local timeline once. Grant macOS Accessibility access if needed. Use this feature only with servers you trust.
- The first verified jump pins that server profile’s public key. Future chats reuse it. Changed or revoked keys require explicit confirmation. If a change is unexpected, cancel and use manual search.
- The bundled Mac helper starts with the local plugin and respects your off switch. No login item, listening port, extra SSH connection or Find window. Revoke individual servers in local settings or disconnect all Macs in the Linux panel.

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

## v0.31.1 更新内容

- **Mac 上直接定位 Linux 会话**。两端都更新后，在 Mac 打开一次本地时间线。按需授权辅助功能，即可在可信的远程时间线中点轮次跳转，不弹出查找框。
- **首次定位成功后记住服务器**。同一配置的其他会话可沿用信任。密钥变化或撤销信任后需重新确认。来源不明时请取消，改用手动查找。
- 助手默认随 Mac 本地插件启动，关闭后会记住选择。不添加系统登录项、不监听端口、不另建 SSH 连接。可在 Mac 上撤销单个服务器的信任，或在 Linux 端断开所有 Mac。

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
