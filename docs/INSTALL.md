# 安装对话时间线 · Install Thread Timeline

<p>
  <a href="../README.md"><img alt="Thread Atlas" src="../docs/buttons/home.svg" height="31"></a>
  <a href="../README.zh-CN.md"><img alt="简体中文" src="../docs/buttons/language.svg" height="31"></a>
  <a href="#english"><img alt="English" src="../docs/buttons/language-zh.svg" height="31"></a>
  <a href="../PRIVACY.md"><img alt="隐私与额度" src="../docs/buttons/privacy-zh.svg" height="31"></a>
</p>

## 交给 Codex 安装

将下方指令复制到 Codex 对话中发送。想从首次使用就只在本机归纳，可将命令替换为 `sh Install.command --local-only </dev/null`。

```text
请安装 timeline@thread-atlas。
从 GitHub 的 EliaukoaYoW/Thread-Atlas
最新 Release 下载 thread-atlas.zip
和 thread-atlas.zip.sha256。
校验通过后解压，在 Thread-Atlas 目录
执行 sh Install.command </dev/null
并确认插件已启用。
```

<details>
<summary><strong>查看可直接执行的 macOS 安装命令</strong></summary>

```sh
(
  set -eu
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  cd "$dir"
  url=https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download
  for file in thread-atlas.zip thread-atlas.zip.sha256; do
    curl -fsSL --proto '=https' "$url/$file" -o "$file"
  done
  shasum -a 256 -c thread-atlas.zip.sha256
  unzip -q thread-atlas.zip
  cd Thread-Atlas
  sh Install.command </dev/null
)
```

</details>

## macOS 手动安装

<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip"><img alt="下载 ZIP" src="../docs/buttons/zip-zh.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip.sha256"><img alt="SHA-256" src="../docs/buttons/sha.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases"><img alt="版本记录" src="../docs/buttons/releases-zh.svg" height="31"></a>
</p>

请下载 Release 附件中的 `thread-atlas.zip` 与 `thread-atlas.zip.sha256`。两者放在同一个目录后，可在该目录运行 `shasum -a 256 -c thread-atlas.zip.sha256`。看到 `thread-atlas.zip: OK` 后再解压。若校验失败，请停止安装并重新下载这两个文件。

准备好能打开本地会话、支持插件和侧栏的 Codex 桌面客户端。安装器优先使用电脑上已有的程序。需要 Node.js 20.3+ 和支持 `codex plugin` 的 CLI，桌面客户端带有兼容版本时可以直接用。

1. **完整解压 ZIP**。保留同目录下的 `plugins` 和隐藏的 `.agents` 文件夹。无需安装 Git、登录 GitHub 或运行 `npm install`。
2. **选好首次使用方式**。全新安装默认在面板可见、对话空闲时用已登录的 ChatGPT 账号整理问答摘录，会占用额度。请先阅读隐私说明。
   - 想自动整理，双击 **Install.command**。
   - 想从首次打开就仅在本机归纳，在解压目录打开终端，执行 `sh Install.command --local-only`。
3. 看到 **✓ 已安装并启用** 后按回车。打开已有的本地长对话，在右侧新建标签页，选 **对话时间线**。也可以在输入框键入 `@` 选中插件，发送「打开当前会话的对话时间线」。发送消息会像正常对话一样使用模型。
4. 看到按问题分组的卡片即安装成功。点概览中的主题看相关问题，按 `/` 输入关键词或轮次（如 `#4`），按 Esc 返回。齿轮里的「使用后台模型」对本机所有会话生效。关闭时「用模型整理本会话的历史主题」置灰，开启后可按会话单独授权。

| 选择主题 | 检查后台开关 |
| :--- | :--- |
| <img src="images/topics.png" width="360" alt="示例会话中按主题查看相关问题"> | <img src="images/settings.png" width="342" alt="后台摘要设置，示例中已关闭使用后台模型"> |

安装器把插件复制到 `$CODEX_HOME/timeline-install/<市场名>`，默认在 `~/.codex` 下。它调用本机 Codex 注册本地市场，核对版本、启用状态和时间线服务。完成后可以移走解压目录。安装器不下载依赖、不需要管理员权限，也不安装旧版自动摘要钩子。

常规安装会用空白临时配置检查 CLI 的工具隔离能力，不读取真实会话、不提交模型请求。仅本地安装跳过这项检查。若出现「未确认后台模型所需的工具隔离」，可继续使用本地模式。更新 CLI 或通过 `CODEX_BINARY` 指定兼容程序后重装。检查通过仅代表 CLI 支持所需的隔离功能，实际整理还需要可用的账号和模型。

## 检查更新

1. 打开时间线的齿轮设置，向下找到插件版本。确认版本号下方显示的是目标环境。在 Mac 上连接 Linux 服务器时，从远程会话检查和更新服务器上的插件。
2. 点 **检查更新** 查询 GitHub 最新正式版。打开面板、刷新时间线和后台摘要都不会触发版本查询。
3. 通过安装包安装的正式版发现新版后，点 **更新至 v…** 确认。插件会下载指定版本，核对 SHA-256 和启动配置，再通过 Codex CLI 更新。已有摘要、后台设置和 CLI 路径会保留。如果面板仍显示旧版，请重新打开时间线。

装好 v0.31.2 后，Linux 面板优先下载约 180 KB 的 `thread-atlas-linux-update.zip`。它只包含插件文件，没有安装脚本。手动安装请使用 `thread-atlas.zip`。从 v0.31.1 或更早版升级时，旧更新器仍会下载完整包。如果服务器直连下载超时，请在能访问 GitHub 的终端校验并解压完整包，在目标服务器运行安装脚本。Mac v0.31.1 可继续用于远程定位。

v0.29.0 之前的版本需要先用安装包升级一次。开发版、手动注册的市场和需要更换启动配置的版本请通过原安装来源更新。面板内安装需要能访问 GitHub，并能运行 Codex CLI 和 `/usr/bin/unzip`。

## 常见情况

| 现象 | 处理办法 |
| --- | --- |
| 系统无法验证下载的脚本 | 发行包未签名。核对下载来源及脚本内容。请先核对同一 Release 附带的 SHA-256 文件。确认可信后可在解压目录运行 `sh Install.command`。请保留系统安全保护。 |
| 找不到 Node.js | 安装 Node.js 20.3 或更新版本后重试。 <a href="https://nodejs.org/"><img alt="Node.js" src="buttons/external.svg" height="15"></a> |
| 找不到 CLI 或命令不兼容 | 更新桌面端或 CLI。若装在自定义目录，可按下方示例指定实际可执行文件。 |
| 提示市场已绑定其他来源或检测到旧版 | 从原市场更新。避免同时安装两份同名服务。 |
| 已安装但没有入口 | 确认安装和客户端使用同一用户及 `CODEX_HOME`。检查插件是否已启用，重开侧栏标签页，仍未出现时重启桌面客户端。 |
| 只有本地摘要 | 检查齿轮开关和 ChatGPT 登录。面板可见时等待空闲，普通的最近两轮可能稍后整理。若 CLI 不能提供所需的隔离能力，后台任务不会提交摘录。 |
| Mac 本机会话定位慢或无法跳转 | 自动定位需要辅助功能权限和唯一匹配。远距离定位会优先使用 Codex 内置的用户消息导航。主对话较窄时，客户端可能隐藏这个控件，插件会分段滚动。可加宽主对话，或等旧消息出现后点「继续定位」。在时间线内按 Esc 可停止续查。 |
| Mac 连接 Linux 时，轮次旁显示复制图标 | 检查两端版本。远程定位已断开时，在时间线底部打开「关于时间线」→「管理定位」→「重新连接」。也可复制定位词，在主对话中按 ⌘F、⌘V 查找。 |
| 助手无响应 | 打开 Mac 本地时间线，确认助手已就绪，两端时钟同步。保持主对话和对应时间线在同一前台窗口。 |

## 在 Mac 上定位 Linux 会话

1. 在 Mac 和 Linux 上分别安装完整发行包 0.31.1 或更新版本。打开一次 Mac **本地**时间线，在齿轮设置查看「远程定位助手」。若提示缺少权限，点「去授权」，在 macOS 辅助功能设置中允许后点「重试」。更新后系统可能要求重新授权。
2. 在你信任的 Linux 服务器上打开远程时间线，直接点轮次。首次成功定位后，Mac 自动记住该服务器配置的公钥。下次打开其他会话也能沿用。按 Esc 取消当前定位，旧消息尚未加载时可稍后重试。
3. 如果提示服务器身份变化，先确认服务器或插件的密钥为何变更。确认可信后，点提示下方的「核对身份」。只有 Mac 弹窗和时间线中的四组识别码一致时才确认。无法解释变更时请取消，改用「复制定位词」。

完整发行包中的助手默认随 Mac 本地插件启动，不添加系统登录项。可在本地设置中关闭助手。请先通过 Codex 连接服务器。定位信任只用于跳转到消息，不授予登录服务器、访问文件或执行命令的权限。Windows 和 Linux 桌面端可复制定位词手动查找。

从 v0.31.3 起，在 Mac 的时间线底部打开「关于时间线」→「管理定位」。在本地会话中，可按识别码撤销信任。撤销后不会自动重新信任同一配置。在远程会话中，点「断开」会停用该配置的自动定位并删除签名私钥，所有 Mac 都需重新连接。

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
- **卸载**。使用安装器安装的用户，请关闭时间线，在解压目录运行 `sh Install.command --uninstall`，清除该端插件、专用市场、定位助手及其信任数据，保留摘要与偏好。两台机器需分别操作。单独用下列 CLI 命令卸载插件可能保留助手文件。第一组命令查看安装情况，第二组卸载。移除市场前请确认它只用于此插件。若要清除本地摘要，请先按隐私说明记下专用数据目录。

```sh
MARKET="$(node -p "require('./.agents/plugins/marketplace.json').name")"
codex plugin list --marketplace "$MARKET"
```

```sh
codex plugin remove timeline@thread-atlas
codex plugin marketplace remove "$MARKET"
```

若只装有桌面端，可在插件设置中卸载。卸载后还可删除安装器管理的对应市场副本。关于本地市场的目录结构，可参考 OpenAI 插件打包文档。<a href="https://developers.openai.com/plugins/build/plugins"><img alt="OpenAI" src="buttons/external.svg" height="15"></a>

## English

**Check for updates.** Starting with v0.29.0, open the gear menu, verify the platform below the version, then choose **检查更新**. A remote Linux session checks the server copy. Checking is manual. For installer-managed releases, choose **更新至 v…** to confirm the exact version. The plugin verifies the ZIP against its SHA-256 file, checks launcher compatibility and updates via Codex CLI while retaining summaries, preferences and CLI paths. Reopen the panel if the version stays unchanged.

After you install v0.31.2, Linux in-panel updates prefer the smaller `thread-atlas-linux-update.zip` (about 180 KB). It contains plugin files only. Use `thread-atlas.zip` for manual installation. Older updaters still download the full archive. If that transfer times out, verify and extract the full ZIP in a terminal with GitHub access, then run the installer on the target host. Mac v0.31.1 remains compatible.

In-panel installation needs GitHub access, Codex CLI and `/usr/bin/unzip`. For earlier versions or launcher changes, rerun the installer. Development builds and manually registered marketplaces should be updated from their own source.

<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip"><img alt="Download ZIP" src="../docs/buttons/zip.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip.sha256"><img alt="SHA-256" src="../docs/buttons/sha.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases"><img alt="Releases" src="../docs/buttons/releases.svg" height="31"></a>
</p>

Copy this request into Codex, or follow the manual steps below.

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

1. Use a Codex desktop build that supports local chats, plugins and side panels. You need Node.js 20.3+ and a Codex CLI with plugin support. The launcher can use bundled versions on macOS.
2. Download `thread-atlas.zip` and `thread-atlas.zip.sha256` from the same release. In the download folder, run `shasum -a 256 -c thread-atlas.zip.sha256`. Only extract the ZIP if the checksum matches. Keep the hidden `.agents` directory. The launcher is unsigned. No GitHub account, administrator rights or dependency download is required.
3. **Choose your privacy setting before opening the panel.** New installations send selected excerpts to the model using your ChatGPT sign-in and allowance when the panel is visible and the chat is idle. Double-click **Install.command** for that default, or run `sh Install.command --local-only` in the extracted directory to start with local summaries only. With Node on PATH, `node install.mjs` accepts the same flag.
4. After **Installed and enabled** appears, open a local chat and select **对话时间线** in a new side tab. Search with `/` or type `#4` for turn four. The gear controls background summaries across local chats. The switch for grouping historical topics stays visible but disabled until you enable the background model. Opt in separately for each chat.
5. For a custom CLI, prefix the Node commands with `CODEX_BINARY="/absolute/path/to/codex"`. If the panel is missing, check the active Codex profile, reopen the tab and restart the desktop app if needed. Automatic scrolling requires macOS and optional Accessibility access.
6. A standard installation checks tool isolation in a blank temporary profile, without starting a model turn. Local-only installation skips the check. If you see **Background isolation unconfirmed**, local summaries still work. Update the CLI or select a compatible one. Account and model access are checked separately at runtime.
7. To upgrade from 0.27.0, close timeline panels, leave the old plugin installed and enabled, and rerun the installer. It migrates installer-managed copies to `timeline@thread-atlas`, copies summaries and preferences, and retains the old data. Existing settings persist. If a marketplace is already registered from another source, update there. To uninstall, use plugin settings or the CLI commands above, removing the marketplace only if dedicated to this plugin. Read the privacy guide for data removal steps before uninstalling.

For distant turns in a local Mac chat, the timeline uses the built-in User messages navigation when available. Codex may hide it in narrow layouts. The timeline then scrolls in steps as older messages load. Widening the main chat can make jumps faster. Neither path opens Find. Click another turn to change the destination or press Esc in the timeline to stop further attempts. If loading stalls, choose **继续定位** once the older messages appear.

### Jump from a Linux workspace to a message on Mac

1. Install the complete 0.31.1 release or later on both hosts. Open one local Mac timeline. In settings, check **远程定位助手**. If required, click **去授权**, grant macOS Accessibility access and click **重试**. macOS may ask again after an update.
2. In a trusted Linux workspace, click a turn. The first verified jump pins the server profile’s public key on this Mac. Further chats under that profile reuse it. Keep the main chat and timeline together in the foreground. Esc cancels a jump.
3. If the key changes, establish why before proceeding. Choose **核对身份** below the warning and confirm only if you trust the change and all four code groups match the Mac dialog. Otherwise cancel and copy the search phrase.

The bundled helper starts with the local Mac plugin by default. No login item is added. You can disable the helper in local settings. Connect to the server in Codex first. Trust applies only to message navigation and grants no server login, file access or command execution rights. On Windows and Linux desktops, use the copy icon and paste into Find in the main chat.

Starting with v0.31.3, open **关于时间线 → 管理定位** in the timeline footer on Mac. In a local chat, revoke a server by its code. A revoked profile requires explicit confirmation. In a remote chat, **断开** deletes the signing key and disables navigation for all Macs until **重新连接**.

For installer-managed copies, close the panels and run `sh Install.command --uninstall` in the extracted folder on each machine. This removes the plugin, dedicated marketplace, helper and pairing data while preserving summaries and preferences. CLI-only removal may leave helper files behind.

The installer stores a managed copy under `$CODEX_HOME/timeline-install/<market>`. You can move the extracted files after installation. Desktop integration has been tested on macOS only.

<p><a href="../PRIVACY.md#english"><img alt="Privacy" src="../docs/buttons/privacy.svg" height="31"></a></p>
