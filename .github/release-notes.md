## What's new in v0.33.1

- **Retry a summary without waiting for other chats.** If a summary fails validation, only that turn backs off. A click on **补齐摘要** or **重新提炼** can start one request during an automatic cooldown, with a three-second guard against repeated clicks. This request counts toward your allowance. Subsequent batches follow your schedule.
- **See when work will resume.** Waits over two minutes use hours and minutes. The last two minutes count down every second without extra requests. Failed requests now explain network, sign-in, timeout and usage-limit errors.
- **Review PRs without confusing past changes with new work.** Recaps and impact analyses show answers or findings. Local summaries skip broken Markdown table fragments and keep complete, labeled rows when a table is the only source.

The installer and Linux update now include the MIT license.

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

## v0.33.1 更新内容

- **单轮摘要未通过核验，只延后该轮重试。** 自动任务冷却期间，点击「补齐摘要」或「重新提炼」仍可发起一次请求。连续点击间隔至少 3 秒，手动请求计入账号用量，后续批次按设置的频率运行。
- **倒计时随剩余时间更新。** 超过两分钟时显示小时和分钟，最后两分钟逐秒倒计时，不增加网络请求。请求失败时会区分网络、登录、超时和额度限制。
- **区分历史回顾与本轮实施。** PR 汇总和效果分析按回答或结论展示。提炼本地摘要时会跳过残缺的 Markdown 表格片段，只有表格时按列名整理完整行。

完整安装包和 Linux 更新包均已附带 MIT 许可证。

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
