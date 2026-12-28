<p align="center">
  <img src="docs/images/thread-atlas.svg" alt="Thread Atlas — A conversation timeline for Codex" width="100%">
</p>
<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip"><strong>下载 ZIP</strong></a> &nbsp; · &nbsp;
  <a href="#快速安装">快速安装</a> &nbsp; · &nbsp;
  <a href="#界面预览">界面预览</a> &nbsp; · &nbsp;
  <a href="PRIVACY.md">隐私与用量</a> &nbsp; · &nbsp;
  <a href="README.md">English</a>
</p>

**Thread Atlas 对话时间线**把 Codex 长对话中围绕同一问题的多轮讨论归到一起。几天后再打开项目，你仍能看清试过哪些办法、为什么改了方案，以及哪些结果已经验证。

<picture>
  <source media="(max-width: 640px)" srcset="docs/images/decision-zh-mobile.svg">
  <img src="docs/images/decision-zh.svg" width="100%" alt="三轮讨论归为一个决定。缓存让新内容无法及时检索，改用联合索引后，P95 从 1.2 秒降至 420 毫秒。">
</picture>

<p align="center"><sub>示例中的三轮讨论归入同一张卡片，保留了放弃缓存的原因和复测结果。</sub></p>

## 快速安装

**插件标识** &nbsp; `timeline@thread-atlas`

1. [下载 ZIP](https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip) 并完整解压。
2. 双击 **Install.command**。如果只想在本机归纳，请改为在解压目录运行 `sh Install.command --local-only`。
3. 打开 Codex 本地会话，在右侧新建标签页，选择 **对话时间线**。

全新安装默认启用后台摘要。面板可见且对话空闲时，插件会用现有 ChatGPT 账号的额度整理选中的问答摘录，无需另配 API Key。[查看会发送哪些信息](PRIVACY.md)

<details>
<summary><strong>通过命令行安装</strong></summary>

如果已配置 Node.js 20.3+ 和支持插件的 Codex CLI，可在解压目录运行以下命令。采用这种方式时，请保留该目录。

```sh
codex plugin marketplace add "$PWD"
codex plugin add timeline@thread-atlas
```

同一份 Codex 配置只选一种安装方式。之前用安装器安装的用户请继续使用安装器更新。

</details>

## 回到上次讨论的地方

| 想回顾什么 | 在侧栏里怎么找 |
| --- | --- |
| 同一会话里并行推进的几个任务 | 点击会话概览中的主题，查看相关决定和待跟进事项。 |
| 为什么最后换了修复方案 | 展开问题卡片，逐轮回看修改、放弃的方案和复测结果。 |
| 当时具体说了什么 | 按 `/` 搜索，输入 `#4` 筛选第 4 轮，点击轮次尝试定位主对话。 |
| 刚才读到哪里 | 按 `Esc` 清空搜索，回到原来的阅读位置。 |

## 界面预览

截图均来自示例会话，点击图片可查看大图。

<p align="center">
  <a href="docs/images/overview.png"><img src="docs/images/overview.png" width="46%" alt="浅色模式下的决策摘要和待跟进事项"></a> &nbsp;
  <a href="docs/images/topics.png"><img src="docs/images/topics.png" width="46%" alt="深色模式下的多主题会话概览"></a>
</p>
<p align="center">
  <a href="docs/images/history.png">逐轮检索</a> &nbsp; · &nbsp;
  <a href="docs/images/settings.png">后台设置</a>
</p>

## 使用前了解

- 使用支持本地会话、侧栏和插件的 **Codex 桌面端**。启动器会查找可用的 Codex CLI 和 Node.js 20.3+。目前仅在 macOS 上完成了验证。
- 插件在本机保存**摘要和轮次关联**。用模型整理历史主题需按会话单独开启。[查看隐私与用量说明](PRIVACY.md)。
- **自动滚动**需要 macOS 辅助功能权限，并且需要唯一匹配。也可复制定位词后在主对话按 `⌘F` 查找。重要决定请回查原文。

[安装、更新与排查](docs/INSTALL.md) · [查看插件源码](plugins/timeline) · [反馈问题](https://github.com/EliaukoaYoW/Thread-Atlas/issues)
