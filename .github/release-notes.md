## What's new in v0.34.3

- **Keep the same turn while Codex waits for you.** A clarification can appear before a task is finished. The card now stays in progress while you answer or revise the request.
- **See each change in context.** Expand a card to see confirmations, corrections and withdrawals under the turn they belong to. Results reported during a turn appear together, with repeated status updates left out.
- **Jump between turns in local Mac chats.** Navigation now follows the order of individual messages, even when several share a turn number. It skips the pinned copy of the latest message when scrolling forward. If the original request is missing from the displayed history, the timeline can jump to a verified follow-up for that same issue and tell you where you landed.

The turn status and history changes also apply to Linux. For a remote chat, check for updates in the timeline on that server. This release leaves the remote navigation helper unchanged.

Use `thread-atlas.zip` for installation. The smaller `thread-atlas-linux-update.zip` is for the Linux in-panel updater only.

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

## v0.34.3 更新内容

- **等待确认时保持「进行中」。** Codex 执行中途向你提问时，卡片不会提前显示「已处理」。同一次执行里的确认、补充和修改共用原轮号。
- **逐轮回看改了什么。** 展开卡片就能在对应轮次下看到确认、修改和撤回。同一问题在一轮内完成的多项成果合并展示，减少重复汇报。
- **修复 Mac 本地会话跳转。** 同一轮有多条消息时，定位按消息先后顺序翻页，向下查找时跳过固定在列表末尾的最新消息。优先定位原请求。如果界面没有显示原请求，时间线会尝试核验同一问题的后续消息，并提示实际落点。

Linux 同样获得轮次状态和逐轮记录的改进。远程会话请在对应服务器的时间线设置中检查更新。本次未更改远程定位助手。

手动安装使用 `thread-atlas.zip`。较小的 `thread-atlas-linux-update.zip` 仅供 Linux 面板内更新使用。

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
