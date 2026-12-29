## What's new in v0.33.0

- **Related questions stay together.** New summaries reuse existing topics. When too many issues form separate topics, Thread Atlas groups them in the background.
- **Your original solution stays visible.** Small revisions add to the main approach. A release or a local update changes the result without replacing the explanation of how the problem was solved.
- **See what changed and why.** Cards retain supported decisions and reversals. A local development build no longer implies a request to publish a release.
- **A quieter footer.** Summary progress and cancellation share a compact row. The overview arrow stays still.

**Change to background processing.** With background summaries enabled, chats without a saved preference now automatically group fragmented topics. This uses account allowance. The grouping task sends issue titles, IDs, topic names and example titles to Codex without the original messages. To opt out, turn off **用模型整理本会话的历史主题** in timeline settings and save. Previously saved opt-outs are respected.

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

## v0.33.0 更新内容

- **减少零散主题。** 新摘要优先沿用已有主题。单独成组的问题过多时，后台会按标题重新整理。
- **多轮修订保留核心方案。** 微调会追加到原方案，发布或热更新只更新交付结果。短追问也更容易接回前一轮。
- **回顾改动与取舍。** 有原文依据时保留撤回的做法和选择理由。仅要求热更新开发版时，不再因为未发布新版而标记待跟进。
- **简化底栏。** 补齐进度和取消操作合并在一行，概览箭头保持静止。

**后台处理的默认行为有变化。** 安装或升级后，开启后台模型且未单独设置的会话会在主题分散时自动整理，使用账号额度。主题整理任务只发送问题标题、编号、主题名和代表标题，不附问答原文。可在时间线设置中关闭「用模型整理本会话的历史主题」并保存。此前已保存的关闭选择继续生效。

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
