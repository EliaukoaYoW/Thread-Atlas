## What's new in v0.30.4

- **Local Mac chats** use Codex’s built-in user message navigation when available. In narrow windows, the timeline scrolls in steps and waits for gaps in the history to load. Neither path opens Find.
- **Repeated jumps** recover from temporarily missing or reordered messages. Clicking **重试** immediately retries native navigation. The panel gives more specific feedback if a message is still loading or cannot be verified.
- **Formatted questions** match more reliably across inline code, lists, quotes and links. Follow-up prompts within a turn are taken into account when choosing a destination.
- **Mac connected to a Linux server** still uses search when the plugin runs on Linux. Click a turn to copy a search phrase, focus the main chat, then press **⌘F** and **⌘V**. This release does not add automatic scrolling for remote sessions.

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

## v0.30.4 更新内容

- **Mac 本机会话**优先使用 Codex 内置的用户消息导航。窄屏下没有可用按钮时，时间线会分段滚动，等待缺失的历史消息加载。两种方式都不会弹出查找框。
- **连续跳转**时，遇到消息暂时消失或顺序变化会自动重试。点击「重试」可以立即重新尝试原生导航。面板会区分消息仍在加载和无法核对提问等情况。
- **提问匹配**支持更多行内代码、列表、引用和链接格式。选择跳转位置时会考虑同一轮中的补充输入。
- **Mac 连接 Linux 服务器**时，如果插件在 Linux 上运行，仍需点轮次复制定位词，点主对话，再按 **⌘F**、**⌘V** 查找。本版暂不支持远程会话自动滚动。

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
