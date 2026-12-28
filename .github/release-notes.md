## What's new in v0.29.0

- Open the gear menu and choose **检查更新** to compare the current installation with the latest GitHub release. Checks are manual and use no model allowance.
- Installer-managed copies can update after confirmation. Each update verifies the selected ZIP against its SHA-256 file and preserves existing summaries, settings and CLI paths. Development copies stay on their own channel.
- In Linux sessions, click a turn to copy a search phrase, then paste it into Find in the main chat. Local macOS sessions retain automatic scrolling.

Use the installer once to upgrade from an earlier release. Run it on the machine that hosts the plugin.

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

## v0.29.0 更新内容

- 在齿轮设置中查看版本和运行环境，点击 **检查更新** 才会查询 GitHub，不消耗模型额度。
- 通过安装包安装的正式版可在确认后升级。更新时校验指定版本的 ZIP 和 SHA-256，保留摘要、设置与 CLI 路径。开发版仅检查版本。
- Linux 会话中点击轮次可复制定位词，回到主对话按 ⌘F 或 Ctrl+F 粘贴查找。Mac 本机会话保留自动滚动。

旧版需在运行插件的设备上用安装包升级一次。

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
