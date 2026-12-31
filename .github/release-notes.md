## What's new in v0.34.4

- **Catch up in order.** Automatic summaries and manual backfill now process up to five eligible turns per batch, oldest first. Turns that need to wait no longer hold up the rest. Per-turn excerpt limits and verification rules stay the same.
- **Read every step in a discussion.** When a turn still needs a summary, its history row shows a labeled local excerpt from that reply or a short version of the original question, when safe. The verified summary replaces the preview automatically.
- **Shorter waits for manual backfill.** Batches run one at a time, with at least 15 seconds between manual batch starts. Work pauses while the chat is active and respects service rate limits. Settings show the updated schedule.

A small local diagnostic log helps distinguish waiting, failed and saved turns. It stores no conversation text or model output. See PRIVACY.md for details.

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

## v0.34.4 更新内容

- **按轮次顺序补齐。** 自动整理和手动补齐都从最早符合条件的轮次开始，每批最多 5 轮。暂时无法处理的轮次先跳过，后面的轮次可以继续整理。每轮摘录长度和核验标准保持不变。
- **逐轮记录有内容可看。** 独立摘要尚未生成时，优先显示该轮回答的「本地摘录」，其次显示精简的「原提问」。无法安全摘录时会给出提示。模型摘要通过核验后自动替换预览。
- **手动补齐减少等待。** 连续补齐时每批依次执行，两次启动至少间隔 15 秒。主对话执行期间仍会暂停，遇到服务限流会按要求等待。设置中可以查看各档调度时间。

本机新增精简的调度记录，用于区分等待、失败和保存等状态。记录不含问答正文或模型输出，详情见 PRIVACY.md。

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
