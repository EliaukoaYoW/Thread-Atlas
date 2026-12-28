# 安装对话时间线 · Install Thread Timeline

[English README](../README.md) · [中文介绍](../README.zh-CN.md) · [English instructions](#english) · [隐私与用量 / Privacy](../PRIVACY.md)

[下载 Thread Atlas](https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip) · `timeline@thread-atlas`

## macOS 快速安装

准备好能打开本地会话、支持插件和侧栏的 Codex 桌面客户端。安装器优先使用电脑上已有的程序。需要 Node.js 20.3+ 和支持 `codex plugin` 的 CLI，桌面客户端带有兼容版本时可以直接用。

1. **完整解压 ZIP**。保留同目录下的 `plugins` 和隐藏的 `.agents` 文件夹。无需安装 Git、登录 GitHub 或运行 `npm install`。
2. **选好首次使用方式**。全新安装默认在面板可见、对话空闲时用已登录的 ChatGPT 账号整理问答摘录，会占用额度。[先了解哪些内容会交给模型](../PRIVACY.md)。
   - 想自动整理，双击 **Install.command**。
   - 想从首次打开就仅在本机归纳，在解压目录打开终端，执行 `sh Install.command --local-only`。
3. 看到 **✓ 已安装并启用** 后按回车。打开已有的本地长对话，在右侧新建标签页，选 **对话时间线**。也可以在输入框键入 `@` 选中插件，发送「打开当前会话的对话时间线」。发送消息会像正常对话一样使用模型。
4. 看到按问题分组的卡片即安装成功。点概览中的主题看相关问题，按 `/` 输入关键词或轮次（如 `#4`），按 Esc 返回。齿轮里的「使用后台模型」对本机所有会话生效。历史主题的模型整理需按会话单独开启。

| 选择主题 | 检查后台开关 |
| :--- | :--- |
| <img src="images/topics.png" width="360" alt="示例会话中按主题查看相关问题"> | <img src="images/settings.png" width="342" alt="后台摘要设置，示例中已关闭使用后台模型"> |

安装器把插件复制到 `$CODEX_HOME/timeline-install/<市场名>`，默认在 `~/.codex` 下。它调用本机 Codex 注册本地市场，核对版本、启用状态和时间线服务。完成后可以移走解压目录。安装器不下载依赖、不需要管理员权限，也不安装旧版自动摘要钩子。

常规安装会用空白临时配置检查 CLI 的工具隔离能力，不读取真实会话、不提交模型请求。仅本地安装跳过这项检查。若出现「未确认后台模型所需的工具隔离」，可继续使用本地模式。更新 CLI 或通过 `CODEX_BINARY` 指定兼容程序后重装。检查通过仅代表 CLI 支持所需的隔离功能，实际整理还需要可用的账号和模型。

## 常见情况

| 现象 | 处理办法 |
| --- | --- |
| 系统无法验证下载的脚本 | 发行包未签名。核对下载来源及脚本内容。若随包提供了 SHA-256 文件，请一并核验。确认可信后可在解压目录运行 `sh Install.command`。请保留系统安全保护。 |
| 找不到 Node.js | 安装 [Node.js](https://nodejs.org/) 20.3 或更新版本后重试。 |
| 找不到 CLI 或命令不兼容 | 更新桌面端或 CLI。若装在自定义目录，可按下方示例指定实际可执行文件。 |
| 提示市场已绑定其他来源或检测到旧版 | 从原市场更新。避免同时安装两份同名服务。 |
| 已安装但没有入口 | 确认安装和客户端使用同一用户及 `CODEX_HOME`。检查插件是否已启用，重开侧栏标签页，仍未出现时重启桌面客户端。 |
| 只有本地摘要 | 检查齿轮开关和 ChatGPT 登录。面板可见时等待空闲，普通的最近两轮可能稍后整理。若 CLI 不能提供所需的隔离能力，后台任务不会提交摘录。 |
| 无法跳到主对话 | 自动定位仅支持 macOS。已加载的文字需能唯一匹配。按需允许辅助功能，或点「复制定位词」后在主对话用 ⌘F 查找。 |

## 终端安装与维护

以下命令都在解压目录中执行。常规安装只需第一行。第二行展示自定义路径，请将示例路径换成实际位置。

```sh
node install.mjs
CODEX_BINARY="/absolute/path/to/codex" node install.mjs --local-only
```

手动设置的 CLI 路径失效时，安装器会报错。更新或移动程序后，用新路径重新安装。自定义位置的 Node 也可以直接用绝对路径启动 `install.mjs`。

```sh
node background.mjs status
node background.mjs disable
node background.mjs enable
```

以上命令分别查看、关闭或开启后台摘要。开启时会停用检测到的旧配套钩子。若使用自定义 CLI，请在这些命令前同样加上 `CODEX_BINARY`。

- 从相同来源解压新版，再运行安装器即可**更新**。常规重装保留原来的开关，`--local-only` 会明确关闭。手动注册源码目录的用户请继续从原市场更新。
- **从 0.27.0 升级**时，请先关闭所有时间线面板，保留启用状态的旧插件，直接运行新版安装器。它会将原安装器管理的旧标识迁移到 `timeline@thread-atlas`，保留原数据并复制摘要和设置。完成后重开面板。手动注册的市场和开发版不参与自动迁移。
- **验证或卸载**。在已配置 `codex` 的终端运行下列命令。第一组仅查看，第二组卸载。移除市场前请确认它只用于此插件。若要清除本地摘要，请先按[隐私说明](../PRIVACY.md)记下专用数据目录。

```sh
MARKET="$(node -p "require('./.agents/plugins/marketplace.json').name")"
codex plugin list --marketplace "$MARKET"
```

```sh
codex plugin remove timeline@thread-atlas
codex plugin marketplace remove "$MARKET"
```

若只装有桌面端，可在插件设置中卸载。卸载后还可删除安装器管理的对应市场副本。关于本地市场的目录结构，见 [OpenAI 插件打包文档](https://developers.openai.com/plugins/build/plugins)。

## English

1. Use a Codex desktop build that supports local chats, plugins and side panels. You need Node.js 20.3+ and a Codex CLI with plugin support. The launcher can use bundled versions on macOS.
2. Extract the entire archive, including the hidden `.agents` directory. Check the source and any supplied checksum before running the unsigned launcher. No GitHub account, administrator rights or dependency download is required.
3. **Choose your privacy setting before opening the panel.** New installations send selected excerpts to the model using your ChatGPT sign-in and allowance when the panel is visible and the chat is idle. See [Privacy](../PRIVACY.md#english). Double-click **Install.command** for that default, or run `sh Install.command --local-only` in the extracted directory to start with local summaries only. With Node on PATH, `node install.mjs` accepts the same flag.
4. After **Installed and enabled** appears, open a local chat and select **对话时间线** in a new side tab. Search with `/` or type `#4` for turn four. The gear controls background summaries across local chats. Model-based topic grouping is opt-in per chat.
5. For a custom CLI, prefix the Node commands with `CODEX_BINARY="/absolute/path/to/codex"`. If the panel is missing, check the active Codex profile, reopen the tab and restart the desktop app if needed. Automatic scrolling requires macOS and optional Accessibility access.
6. A standard installation checks tool isolation in a blank temporary profile, without starting a model turn. Local-only installation skips the check. If you see **Background isolation unconfirmed**, local summaries still work. Update the CLI or select a compatible one. Account and model access are checked separately at runtime.
7. To upgrade from 0.27.0, close timeline panels, leave the old plugin installed and enabled, and rerun the installer. It migrates installer-managed copies to `timeline@thread-atlas`, copies summaries and preferences, and retains the old data. Existing settings persist. If a marketplace is already registered from another source, update there. To uninstall, use plugin settings or the CLI commands above, removing the marketplace only if dedicated to this plugin. See the [data removal steps](../PRIVACY.md#english) before uninstalling.

The installer stores a managed copy under `$CODEX_HOME/timeline-install/<market>`. You can move the extracted files after installation. Desktop integration has been tested on macOS only.
