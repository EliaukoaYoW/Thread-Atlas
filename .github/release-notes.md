## What's new in v0.32.0

- **See what still needs attention.** Follow-up status now requires a concrete blocker. Routine instructions and optional checks appear in the expanded details.
- **Find related work faster.** The overview groups similar topics, keeps local and remote navigation separate, and puts less frequent discussions under a single expandable heading.
- **Understand decisions.** Summaries can retain reasons and abandoned approaches when supported by the conversation. Long threads split at changes of goal or phase, with earlier results available in turn history.
- **Read cleaner summaries.** Technical names and sentence boundaries are preserved. Routine build and test details take less space.
- Existing summaries are regrouped locally. Updating does not require a full model rerun. Model-based grouping of historical titles remains opt-in per chat. Background summaries can now use short code excerpts and selected log lines as evidence.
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

## v0.32.0 更新内容

- **减少误报的待跟进**。保留确实阻碍目标完成的问题，刷新提示和可选检查等说明移至展开详情。
- **精简会话概览**。归并同义主题，区分本机与远程定位，零散话题收进「其他讨论」。
- **保留决策依据**。从有证据的对话中提炼选择理由和方案演进。长对话按目标和阶段变化拆分，逐轮记录保留此前的结果。
- **改进摘要阅读体验**。保留技术专有名词，补齐句间标点，减少例行构建和测试信息占用的篇幅。
- 已有摘要会在本机重新归并，升级无需用模型重跑整个会话。历史标题的模型归类仍需按会话单独开启。后台摘要现在可使用短代码片段和筛选后的日志行作为证据。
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
