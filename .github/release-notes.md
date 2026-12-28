## What's new in v0.30.0

- **Local Mac chats** scroll to a turn without opening Find or touching the clipboard. If older messages are still loading, navigation waits and resumes as they appear. Long jumps can take several seconds.
- Click a different turn to change the destination. Press Esc in the timeline to stop after the current step. If loading stalls, click **继续定位** when the older messages appear.
- **Linux sessions** still use copy and paste. When a turn contains several follow-ups, the search phrase now favors the first question. The plugin on the server cannot scroll the desktop window. This release installs no desktop helper.

To update an installer-managed copy of v0.29.0, open the gear menu on the target host, choose **检查更新**, and confirm the upgrade. For older versions, run the installer on that host.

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

## v0.30.0 更新内容

- **Mac 本机会话**只滚动主对话，不弹出查找框，也不改动剪贴板。遇到加载边界时会等待消息出现，再继续定位。距离较远时需要多等几秒。
- 直接点击另一轮即可更换目标。在时间线内按 Esc 可停止后续滚动。若客户端迟迟未加载，等旧消息出现后点 **继续定位**。
- **Linux 会话**仍使用复制定位词。一轮中有多次补充时，优先从最初的问题选词。服务器上的插件不能直接滚动桌面窗口，本版不安装常驻助手。

通过安装包安装的 v0.29.0 可在对应环境的时间线设置中点 **检查更新** 并确认升级。更早版本请在运行插件的设备上使用安装包升级。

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
