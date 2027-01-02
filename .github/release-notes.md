## What's new in v0.34.5

- **Keep your place while summaries arrive.** The timeline updates only the cards that changed. On unchanged cards, selected text, expanded history and navigation feedback stay in place, even when earlier summaries get longer.
- **Fewer false rejections.** Evidence checks now tolerate differences in Markdown formatting, spacing, letter case and common punctuation. Quotes still need to match a continuous passage from the same turn.
- **More specific retries.** When a summary fails validation, the next attempt gets a correction for that turn. Local diagnostics store a reason code without the rejected text or raw model output.

The panel now builds from smaller source files into the same self-contained HTML resource. No extra installation steps or runtime dependencies are required.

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

## v0.34.5 更新内容

- **后台补齐时保留阅读位置。** 时间线只更新内容变动的卡片。即使上方摘要变长，未变卡片上的划词选区、展开的逐轮记录和定位提示也会保留。
- **减少摘要误拒。** 核验原文时允许 Markdown 格式、空格、大小写和常见标点存在差异，仍要求引文来自同一轮的连续原文。
- **重试时针对具体问题纠正。** 某轮摘要未通过核验时，下一次重试会收到该轮对应的纠正提示。本地诊断仅记录拒收原因码，不保存被拒内容或模型原始输出。

面板源码已按功能拆分，安装包仍使用单个自包含 HTML 文件，无需额外安装依赖。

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
