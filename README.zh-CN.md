<p align="center">
  <img src="docs/images/thread-atlas.svg" alt="Thread Atlas — A conversation timeline for Codex" width="100%">
</p>
<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip"><img alt="下载 ZIP" src="docs/buttons/zip-zh.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases"><img alt="版本记录" src="docs/buttons/releases-zh.svg" height="31"></a>
  <a href="README.md"><img alt="English" src="docs/buttons/language-zh.svg" height="31"></a>
</p>

**Thread Atlas 对话时间线**把 Codex 长对话中围绕同一问题的多轮讨论归到一起。几天后再打开项目，你仍能看清试过哪些办法、为什么改了方案，以及哪些结果已经验证。

## 交给 Codex 安装

点击代码块右上角的复制按钮，粘贴到 Codex 对话中发送。

```text
请安装 timeline@thread-atlas。
从 GitHub 的 EliaukoaYoW/Thread-Atlas
最新 Release 下载 thread-atlas.zip
和 thread-atlas.zip.sha256。
校验通过后解压，在 Thread-Atlas 目录
执行 sh Install.command </dev/null
并确认插件已启用。
```

安装完成后，在本地会话右侧新建标签页，选择 **对话时间线**。

**已安装的用户**可从 v0.29.0 起在齿轮设置中选择 **检查更新**。先看版本号下方的运行环境，连接 Linux 时检查的是服务器上的插件，Mac 本机独立管理。旧版需先用安装包升级一次。

全新安装默认开启后台摘要。面板可见且对话空闲时，插件会使用你的 ChatGPT 账号额度整理问答摘录。只想在本机归纳时，请在上面的指令中把安装命令改为 `sh Install.command --local-only </dev/null`。

<details>
<summary><strong>手动安装或更新</strong></summary>

下载最新 Release 中的 `thread-atlas.zip`，完整解压后双击 **Install.command**。更新时请先关闭时间线面板，保留已安装的插件和现有数据。无需下载源代码。

<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip"><img alt="下载 ZIP" src="docs/buttons/zip-zh.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip.sha256"><img alt="SHA-256" src="docs/buttons/sha.svg" height="31"></a>
  <a href="docs/INSTALL.md"><img alt="安装指南" src="docs/buttons/guide-zh.svg" height="31"></a>
</p>

</details>

<picture>
  <source media="(max-width: 640px)" srcset="docs/images/decision-zh-mobile.svg">
  <img src="docs/images/decision-zh.svg" width="100%" alt="三轮讨论归为一个决定。缓存让新内容无法及时检索，改用联合索引后，P95 从 1.2 秒降至 420 毫秒。">
</picture>

<p align="center"><sub>示例中的三轮讨论归入同一张卡片，保留了放弃缓存的原因和复测结果。</sub></p>

## 回到上次讨论的地方

| 想回顾什么 | 在侧栏里怎么找 |
| --- | --- |
| 同一会话里并行推进的几个任务 | 点击会话概览中的主题，查看相关决定和待跟进事项。 |
| 同一轮里又追加了什么 | 输入 `#4` 查看第 4 轮涉及的所有问题。展开卡片，回看补充、修改、撤回和已完成的事项。 |
| 为什么最后换了修复方案 | 展开问题卡片，逐轮回看修改、放弃的方案和复测结果。 |
| 当时具体说了什么 | 按 `/` 搜索，输入 `#4` 筛选第 4 轮。点轮次旁的箭头跳转，或点复制图标获取定位词。 |
| 刚才读到哪里 | 按 `Esc` 清空搜索，回到原来的阅读位置。 |

## 界面预览

截图均来自示例会话，点击图片可查看大图。

<p align="center">
  <a href="docs/images/overview.png"><img src="docs/images/overview.png" width="46%" alt="浅色时间线展示用联合索引替代缓存的理由、P95 改善结果和待完成的峰值压测"></a> &nbsp;
  <a href="docs/images/topics.png"><img src="docs/images/topics.png" width="46%" alt="深色会话概览展示 4 个主要话题、1 项待跟进和折叠的 2 条其他讨论"></a>
</p>

<details>
<summary><strong>逐轮检索与后台设置</strong></summary>

<p align="center">
  <a href="docs/images/history.png"><img src="docs/images/history.png" width="46%" alt="搜索 #3，在订单导出超时的五轮修订记录中高亮改用分批读取的第 3 轮"></a> &nbsp;
  <a href="docs/images/settings.png"><img src="docs/images/settings.png" width="46%" alt="时间线设置中已开启后台模型和历史主题归类，可调整摘要质量、问题归并程度与调度频率，并检查更新"></a>
</p>

</details>

## 使用前了解

- 使用支持本地会话、侧栏和插件的 **Codex 桌面端**。启动器会查找可用的 Codex CLI 和 Node.js 20.3+。目前仅在 macOS 上完成了验证。
- **重新提炼与补齐历史摘要**在独立后台会话中完成，不向主对话发消息。开启后台模型后可用，会消耗账号额度。可在侧栏取消，提炼失败时保留原摘要。
- **摘要和轮次关联**保存在运行插件的机器上。开启后台摘要后，主题分散时会自动用模型整理问题标题和主题名，消耗账号额度。可按会话关闭。
- **点轮次跳回主对话**。先用 Codex 连接可信的 Linux 服务器。两端安装 v0.31.1 或更高版本后，在 Mac 打开本地时间线并允许辅助功能。首次成功跳转后，Mac 自动记住服务器，密钥变化或撤销信任后需重新确认。Windows 桌面端可复制定位词查找。

<p align="center">
  <a href="docs/INSTALL.md"><img alt="安装指南" src="docs/buttons/guide-zh.svg" height="31"></a>
  <a href="PRIVACY.md"><img alt="隐私与额度" src="docs/buttons/privacy-zh.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/issues"><img alt="反馈问题" src="docs/buttons/issue-zh.svg" height="31"></a>
</p>
