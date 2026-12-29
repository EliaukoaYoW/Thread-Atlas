## What's new in v0.32.1

- **Jump past pasted Markdown.** Local macOS and remote Linux sessions now recognize messages with escaped backticks, bold text, and line breaks. A matching prefix guides scrolling. The destination still requires a full message match.
- **See progress and cancel a jump.** A compact bar at the bottom shows when the timeline is moving or waiting for older messages. It stays clear of the timeline rail and respects reduced motion.
- **Keep short overviews open.** Only primary topics count toward the default collapse threshold. Topics grouped under Other discussions no longer close the overview, and your saved preference still takes priority.
- **Read the sidebar more easily.** Turn ranges now have a centered arrow, the return button has a lighter background, and spacing replaces repeated dot separators.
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

## v0.32.1 更新内容

- **修复粘贴 Markdown 后无法定位的问题。** Mac 本地和 Linux 远程会话都能识别带转义反引号、粗体和换行的提问。消息前缀只用于判断滚动方向，跳转到目标提问时仍会核对完整内容。
- **定位时可查看进度并随时取消。** 底部浮条会提示当前到达的轮次，或说明正在等待加载更早的消息。浮条避开时间线竖线，并遵循系统的减少动态效果设置。
- **主要话题较少时，概览默认展开。** 收进「其他讨论」的话题不再计入默认折叠阈值。已保存的展开或折叠偏好继续生效。
- **优化窄侧栏阅读体验。** 多轮箭头垂直居中，「返回概览」按钮改用浅色底，时间和轮次等信息改用间距分隔。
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
