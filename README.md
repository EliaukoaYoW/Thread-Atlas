# Thread Atlas · 对话时间线

[下载安装包](https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip) · [English](README.en.md) · [安装与更新](docs/INSTALL.md) · [隐私、权限与额度](PRIVACY.md)

在 Codex 的长对话里，找回当时做决定的理由。

几天前，团队试过给搜索加缓存。今天又有人问，为什么最后用了联合索引？打开时间线，一张卡片就能看到原查询缺少索引、缓存让新内容延迟出现、最终选择联合索引，还有实测的 P95 从 1.2 秒降到 420 毫秒。想核实细节，点轮次就能回看当时的讨论。

## 先看效果

| 看懂一次决策 | 回到具体轮次 |
| :--- | :--- |
| <img src="docs/images/overview.png" width="380" alt="会话概览与搜索接口优化的原因、选择理由、方案演进和验证结果"> | <img src="docs/images/history.png" width="361" alt="搜索第 4 轮旧版解析库，查看十轮修订中的原始位置"> |
| 一起查看已采用的方案、放弃的选项和没验证的部分。 | 输入 `#4 旧版解析库`，在同一问题的十轮修订中找到第 4 轮。 |

截图使用示例数据。还可以查看[多主题概览](docs/images/topics.png)和[后台设置](docs/images/settings.png)。界面与自动摘要以中文为主。

## 第一次使用

在 Thread Atlas 市场中，插件的安装标识为 `thread-timeline@thread-atlas`。

1. [下载 ZIP](https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip) 并完整解压。macOS 用户双击 **Install.command**。已安装 Node.js 20.3 或更新版本时，也可以在解压目录运行 `node install.mjs`。
2. 等待终端显示「已安装并启用」。在本地会话右侧新建标签页，选择 **对话时间线**。也可在输入框用 `@` 选择插件，发送「打开当前会话的对话时间线」。
3. 先看概览。点击主题可筛出散落在不同轮次的相关问题。展开卡片能逐轮查看方案变化。按 `/` 搜索，按 Esc 清空查询并回到原来的阅读位置。

**全新安装默认开启后台摘要。** 面板可见、对话空闲时，插件会用当前 ChatGPT 登录把选中的问答摘录交给模型整理，消耗账号额度。无需另配 API Key。如果只想在本机归纳，首次安装时直接运行 `node install.mjs --local-only`，或在打开面板前用 `node background.mjs disable` 关闭。请先阅读[数据和用量说明](PRIVACY.md)。

## 适用范围

- 需要支持本地插件和会话侧栏的 Codex 桌面客户端，以及可读取的本地会话记录。浏览器中的云端聊天无法直接使用。
- 已在 macOS 上验证。安装器可查找桌面版自带的 Node 和 Codex CLI。非标准安装路径可[显式指定](docs/INSTALL.md)。其他系统的桌面集成尚未验证。
- 主对话自动滚动仅支持 macOS，可能需要辅助功能权限。消息未加载或无法唯一匹配时，可复制定位词手动查找。
- 摘要可能遗漏上下文。涉及正式决策时请回查原始轮次。未明确说明的取舍理由不会强行补写。

[安装教程与故障排查](docs/INSTALL.md) · [隐私与清除数据](PRIVACY.md) · [查看插件源码](plugins/thread-timeline)
