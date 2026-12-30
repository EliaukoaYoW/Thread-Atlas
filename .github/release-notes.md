## What's new in v0.33.4

- **Edit and resend after stopping a reply.** On macOS and in remote Linux chats, the timeline follows the edited request and subsequent replies. If you stop without editing, the interrupted turn stays visible.
- **Keep the history you retained.** Earlier turns and their matching summaries stay in place. Replaced messages are excluded from the timeline, search and navigation.
- **Catch edits while idle.** The panel checks for a branch change on its regular refresh cycle, even when the previous conversation file stops changing. This check runs locally and uses no model allowance.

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

## v0.33.4 更新内容

- **中断后编辑重发。** Mac 本地和 Linux 远程会话都会跟随修改后的提问，继续显示新回答和后续轮次。只中断、没有编辑的记录仍会保留。
- **保留编辑前的历史。** 编辑点之前的轮次和匹配的摘要继续沿用。已被替换的消息不再出现在时间线、搜索结果或定位目标中。
- **空闲时也能识别编辑。** 即使原会话文件停止更新，面板也会在原有刷新周期内检查分支变化。检查在本地完成，不消耗模型额度。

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
