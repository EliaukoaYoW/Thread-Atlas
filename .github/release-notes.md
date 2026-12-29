## What's new in v0.32.2

- **Keep your place while reading.** The sticky header now spans the panel with a frosted background and a thin divider. The search field has a clearer outline and lines up with the overview, expanded cards, status menu, and jump progress bar.
- **Dismiss controls without moving the cursor to search.** Clicking the × on the return bar or clearing a status filter with an empty query no longer activates search. Dismissing the return bar with the keyboard restores focus to the card you were reading.
- **Use one compact footer.** Open the quick guide, return to the overview, or copy the timeline as Markdown from a single row. With a filter active, Copy exports only matching entries. A green check confirms success.
- **See the footer controls in light mode.** The overview and copy buttons and the expanded guide keep their gray backgrounds even when Codex supplies a white secondary color.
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

## v0.32.2 更新内容

- **滚动时顶栏不再出现截断的阴影。** 吸顶栏改用通栏毛玻璃和细分隔线。搜索框轮廓更清晰，右缘与概览、展开卡片、筛选菜单和定位进度条对齐。
- **关闭提示后继续阅读。** 用鼠标关闭返回提示，或在搜索框为空时清除状态筛选，搜索框不再意外高亮。用键盘关闭返回提示，焦点会回到正在阅读的卡片。
- **底部操作合并为一行。** 点「关于」查看用法，点「概览」回到顶部，点「复制」导出 Markdown。筛选后只复制匹配的条目，成功时显示绿色对勾。
- **修复浅色模式下底栏灰底消失的问题。** 即使 Codex 提供的次级背景是白色，「概览」「复制」按钮和展开的说明区也会保留浅灰底色。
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
