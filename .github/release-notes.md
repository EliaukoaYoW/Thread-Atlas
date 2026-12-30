## What's new in v0.34.1

- **Edit and resend more than once.** The timeline follows the exact previous edit and checks the full retained record count. This fixes the “incomplete edit history” error that could block both refresh and summary backfill.
- **Track several requests in one turn.** A clearly separate task can have its own card under the same turn number. Open a card to see additions, corrections and withdrawals. Searching for `#4` finds all cards that include turn 4.
- **Keep results reported along the way.** When the final reply omits an earlier completion, the timeline can show that result on the card. Superseded reports stay in its history. The two-line label keeps the text aligned in narrow sidebars.

For a remote Linux chat, check for updates in the **remote** timeline settings. If the affected chat won't load, use another chat on the same server. Updating only the desktop installation leaves the server on its previous version.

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

## v0.34.1 更新内容

- **连续编辑后可继续刷新和补齐摘要。** 时间线会沿着实际编辑顺序读取保留的历史，核对各段的累计记录数。修复再次编辑后可能一直提示「编辑记录尚不完整」的问题。
- **一轮可以有多个问题。** 执行中追加独立任务时，可以生成同轮的另一张卡片。补充、修改和撤回保留在对应问题下。搜索 `#4` 可查看第 4 轮涉及的所有问题。
- **保留中途汇报的成果。** 最后答复未重复提到的完成事项可以显示为阶段成果。后续已修改或撤回的内容保留在记录里。「阶段成果」分两行显示，正文与其他内容对齐。

Linux 远程会话请从**远程时间线**的设置中检查更新。若当前会话打不开，可在同一服务器的其他会话中更新。只更新桌面端不会更换服务器上的插件。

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
