# 隐私、权限与模型用量 · Privacy, permissions and usage

<p>
  <a href="README.md"><img alt="Thread Atlas" src="docs/buttons/home.svg" height="36"></a> &nbsp;
  <a href="README.zh-CN.md"><img alt="简体中文" src="docs/buttons/language.svg" height="36"></a> &nbsp;
  <a href="docs/INSTALL.md"><img alt="安装指南" src="docs/buttons/guide-zh.svg" height="36"></a> &nbsp;
  <a href="#english"><img alt="English" src="docs/buttons/language-zh.svg" height="36"></a>
</p>

**先做选择。** 全新安装默认开启后台摘要。若会话涉及客户资料、内部代码或其他不适合交给模型的内容，首次安装就用 `sh Install.command --local-only`。已安装用户可在齿轮中关闭「使用后台模型」并保存，或运行 `node background.mjs disable`。这会阻止面板发起新的模型任务，已有摘要保留，已发出的请求无法撤回。此开关不控制 Codex 主对话本身。

## 哪些数据会离开本机

一轮执行可以对应多个问题。插件在本机内存中区分用户追加的要求，从对话中可见的进度消息提取明确完成的事项，用于回看同一轮的变化。进度消息不会作为额外摘录发送给后台模型，也不会另存一份进度记录。自动整理时，同轮各问题共享这一轮的摘录预算，只使用能归属到对应问题的最终答复。

在 Mac 本地会话中定位确认消息时，插件会将确认框中的提问和你的回答合起来计算数字指纹，用于核对主对话里显示的整条消息。指纹仅在内存中使用，确认框的提问不会因此写入摘要或发给后台模型。

| 操作 | 数据与去向 | 模型用量 |
| --- | --- | --- |
| 手动检查更新、确认安装 | 运行插件的设备向 GitHub 查询公开发行版。确认更新后才下载指定版本的 ZIP 和校验文件。GitHub 可见请求的 IP 地址及常规网络信息，插件不会随请求发送聊天内容、会话标识、安装路径或登录凭据。 | 不调用模型 |
| 查看时间线、搜索、筛选、复制、手动刷新、空闲检查 | 在本机读取当前会话、索引和摘要。刷新可能为之后的调度发现新任务。 | 操作本身不调用模型 |
| 自动整理问答，默认开启 | 面板可见且对话空闲时，通过本机 Codex 把每批 1–5 轮问答摘录、轮号和必要的前一轮简短上下文交给 OpenAI 模型。分批处理可逐步覆盖更早的内容。 | 使用已登录 ChatGPT 账号额度 |
| 「用模型整理本会话的历史主题」 | 开启后台模型后，主题分散时默认自动整理。独立归类任务每批最多发送 48 个问题的标题、编号和主题名，以及已有主题目录和代表标题，不附问答原文。摘要任务也可参考已有主题和标题示例。可在齿轮设置中按会话关闭，升级保留已保存的关闭选择。 | 可能增加输入和调用次数 |
| 点击「重新提炼」 | 通过独立临时会话发送所选问题各轮的脱敏摘录。只用这张卡片包含的轮次，跳过穿插的其他问题。单次最多 48 轮，问题、回答正文总预算分别为 6,000 和 18,000 个 UTF-16 单位。 | 使用深入档，计入账号额度 |
| 点击「补齐历史摘要」 | 在后台分批处理点击时缺少摘要的问答，每批最多 5 轮，按自动摘要的规则提供必要上下文。已保存的摘要保留。 | 按后台设置使用账号额度 |
| 用户自己在主对话要求重新提炼或补齐 | 通过主对话发送请求，可能提供所选轮次的问答资料。 | 即使后台关闭，主动请求也会使用对话额度 |

面板操作不会在主对话追加消息。每次只处理一个批次，优先处理重新提炼，再补齐历史、整理近期问答，最后按本会话设置整理主题。手动补齐和重新提炼首批保留 3 秒防连点间隔，连续补齐的批次启动时间至少相隔 15 秒。手动任务计入用量，跳过自动降频和近期等待。主对话执行中仍暂停，服务限流时遵守返回的重试时间。单轮摘要未通过核验只延后该轮的自动重试，连续调用故障才会触发全局冷却。取消、隐藏面板或关闭后台模型会停止相应任务，已发送的摘录和产生的用量无法撤回。已保存的批次不会回滚。

插件没有自建的上传服务或使用统计。后台使用本机 Codex App Server <a href="https://learn.chatgpt.com/docs/app-server"><img alt="App Server" src="docs/buttons/external.svg" height="15"></a> 和现有 ChatGPT 登录，无需另填 API Key。当前后台任务请求的模型为 `gpt-6.1-sol`，取决于账号可用性。插件不直接读取账号密钥。自动任务使用独立的临时会话，检查登录方式、默认服务提供方、只读环境和工具隔离，确认后才提交摘录。若条件不满足，保留本地归纳。模型服务的数据处理仍取决于使用的账号和组织设置。

**后台网络设置。** 后台任务仅额外传递 `HTTP_PROXY`、`HTTPS_PROXY`、`ALL_PROXY`、`NO_PROXY`（含小写）、`CODEX_CA_CERTIFICATE` 和 `SSL_CERT_FILE`。Linux 上，插件核对同一用户的直接父进程为 `codex` 后，按需从 `/proc` 读取可执行路径及环境，用这些字段补齐缺项。读取失败时沿用插件已有环境。代理地址可能含凭据，插件只在内存中传给后台 CLI，不写入配置、日志、报错或模型输入。未固定 `CODEX_BINARY` 时，如果 CLI 启动失败、准备期间提前退出或无法确认隔离，插件会尝试其他已安装的 CLI。开始发送问答后，不会切换 CLI 重发。

后台摘要可能发送短代码块，以及从较长代码块中选取的测试、报错和耗时等日志行。插件会跳过识别出的敏感信息，过滤图片数据、链接、部分本机路径和邮箱。**过滤可能遗漏内部名称、行内代码、个人信息或密钥。** 插件不把原图作为后台请求的附件。对图片的文字描述及引用内容仍可能出现在摘录中。本地模式同样会在本机处理会话。

## 额度怎么估

默认使用「均衡、适中、常规」。本地检查没有待办时不发模型请求。最近两轮普通问答在低频、常规、高频下的保护时间分别为 5 分钟、3 分钟、90 秒。已有后续完整回答、明确的决定或修正时可提前入队。自动整理和手动补齐都按轮次从早到晚处理，暂时无法处理的轮次会跳过。关闭或隐藏面板后不再持续派发任务。安装器不注册开机常驻服务。

| 摘要质量 | 每轮问题 / 回答的目标摘录长度 | 推理强度 |
| --- | ---: | --- |
| 轻量 | 320 / 960 | 低 |
| 均衡 | 480 / 1,600 | 低 |
| 深入 | 800 / 2,600 | 中 |

长度单位为 UTF-16 代码单元。以均衡模式五轮为例，问答正文预算约为 10,400 个单位。实际 Token 还取决于语言、提示、上下文、结构化输出和推理。重试及主题任务也可能计入用量。插件记录批次，不能据此承诺固定额度或费用。问题归并程度调整哪些相关讨论显示在一起，不直接限定用量。

| 调度频率 | 空闲等待 / 常规最短间隔 | 滚动 1 小时达到阈值后 | 滚动 24 小时达到阈值后 |
| --- | --- | --- | --- |
| 低频 | 45 秒 / 3 分钟 | 4 批，间隔 10 分钟 | 12 批，间隔 20 分钟 |
| 常规 | 10 秒 / 1 分钟 | 8 批，间隔 5 分钟 | 36 批，间隔 10 分钟 |
| 高频 | 5 秒 / 45 秒 | 16 批，间隔 3 分钟 | 72 批，间隔 5 分钟 |

这些是同一插件数据目录下多个面板共用的**降速阈值**。达到后仍可能继续整理，滚动窗口过期时可恢复。连续失败会延长等待。若需要完全避免后台用量，请关闭后台模型。

## 本机权限与保留期限

- **安装和运行。** 以当前用户权限注册本地市场、安装插件、使用本机 Node.js 和 Codex 子进程。时间线通过标准输入输出通信，无需开放本地 HTTP 端口。安装包不附带旧的自动摘要钩子。
- **本地会话。** 通过宿主提供的会话标识找到 `$CODEX_HOME/sessions` 下对应的记录，读取问题、回答、时间和状态，按需回读原文。为跟随重新编辑的请求，在环境支持时只读查询 Codex 本地索引中当前会话的文件路径，按编辑边界读取同一会话的历史。插件不另存整份聊天记录。摘要、标题和索引仍可能含有可识别的原始内容。
- **辅助功能，可选。** macOS 自动定位会通过辅助功能读取当前客户端窗口的界面文字、匹配目标并尝试滚动。可拒绝授权，手动用 ⌘F 查找。插件不会代为开启系统权限。点击复制会把摘要或定位词放进系统剪贴板，可能受设备剪贴板同步设置影响。
- **跨段定位。** Mac 本机定位优先使用前台主对话的「用户消息」导航按钮。没有可用按钮时，从当前阅读位置分段滚动。遇到加载空缺，插件会核对前台窗口和加载标记的位置，必要时在标记处发送少量滚轮事件以加载消息。定位后核对原提问及其可见位置。不会打开查找框、显示额外浮层、模拟按键或改动剪贴板。窗口失焦或无法确认会话时停止。
- **位置判断。** 点击定位时，插件会在本机临时计算提问和部分回答的数字指纹，供定位进程判断翻页方向。只有画面中缺少可识别的提问时才参考回答指纹。这些定位指纹不会保存到磁盘或发送给模型。
- **远程会话。** 插件在 Linux 服务器运行时，摘要和索引也保存在服务器。点带复制图标的轮次时，面板通过现有连接获取最多 24 个字符的定位词，尝试写入桌面剪贴板。手动查找无需授权辅助功能。
- **远程定位助手。** 完整版助手默认随 Mac 本地插件运行，需系统辅助功能权限，不添加登录项。正常工作时不在设置中显示状态栏。首次定位只检查最近是否有输入，不收集按键内容。Linux 端首次请求时在插件数据目录的 `navigator-key.json` 保存仅当前用户可读写的签名密钥。Mac 在 `navigator/` 保存助手、开关、服务器标识及首次成功定位时确认的公钥。取消或失败的首次跳转不会创建 Mac 信任记录。
- **信任范围。** 服务器标识从 Linux 机器标识、用户编号和插件数据目录派生。缺少机器标识时使用 `navigator-profile` 中的随机值。只传递派生标识。首次信任无法独立验证服务器归属，请仅对可信服务器使用。换机器、迁移数据目录或重置标识可能视为新配置。相同标识下更换密钥、撤销信任均需重新核对。关闭助手保留记录，撤销会留下拒绝自动信任的标记。此前在 Linux 上手动断开的配置仍保持停用，需主动重新连接。两端各自执行安装器的 `--uninstall` 可移除对应的助手和配对数据。
- **跳转时传递的内容。** 现有面板传递签名、服务器标识、公钥、目标轮次、短期随机标识和文本指纹。其他辅助功能程序可能看到这些值，指纹并非匿名数据。Mac 助手在前台 Codex 中核对主对话和目标位置，返回状态。自动定位不调用模型、不读写剪贴板、不另建 SSH 连接或监听端口。

- **临时定位助手（开发版，可选）。** 仅对可信服务器手动运行。配对脚本在开始和结束时使用 SSH，Linux 上的 `$CODEX_HOME/atlas-navigator.session` 仅当前用户可读写，保存短期密钥、到期时间和可选会话标识。正常退出会删除文件。连接中断时密钥最迟 30 分钟后失效，磁盘上的过期文件可能保留到下次配对。点击轮次时，时间线通过现有面板传递带签名的轮次和一次性文本指纹。指纹可能被同机辅助功能程序读取，不能视作匿名数据。助手通过辅助功能读取前台 Codex 主对话中已加载的文字并滚动，回传状态。助手不记录原文，不打开查找框，不读写剪贴板，也不调用模型。
- **调度诊断。** 本机的 `review-events.json` 只记录会话标识的截断哈希、轮号、时间、状态码和可选的核验拒收码。调度账本中的失败记录也可含固定拒收码。重试时，在本批摘录之外只附加对应轮次的预设纠偏提示，不发送上次被拒的输出或错误详情。最多保留 512 条，在后续调度时清理超过 7 天的记录。诊断不会保存问答、模型输出、地址或凭据。逐轮记录中的本地摘录和原提问仅在展示时生成。
- **本机文件。** 默认 `CODEX_HOME` 为 `~/.codex`。安装器副本位于 `timeline-install/<市场名>`，插件缓存由 Codex 管理。数据保存在宿主分配的 `PLUGIN_DATA`，缺省回退到 `$CODEX_HOME/thread-timeline`。摘要、轮次关联和指纹、主题、偏好及开关以本机文件保存，插件未额外加密，没有定期删除承诺。调度账本在写入时滚动清理，通常保留最近 24 小时的批次时间、指纹和重试状态，最多 256 条。长期不写入时旧文件可继续存在。

从 0.27.0 使用安装器升级时，安装器会在本机将原有摘要、索引、主题、偏好和调度记录复制到新标识的数据目录，不覆盖已存在的文件。旧目录会保留。若需要彻底清理，可在升级前按下方步骤记下旧目录，卸载后核对并分别清理新旧两处。

### 停用 Mac 远程定位

在完整安装包的解压目录打开终端，运行下方命令。它只停用本机的远程定位助手，保留摘要、服务器信任记录和系统权限。需要恢复时，在本地时间线设置中点「开启」。

```sh
codex mcp list --json | node --input-type=module -e '
import {readFileSync} from "node:fs";
import {isAbsolute} from "node:path";
import {createAssistant} from "./plugins/timeline/desktop-assistant.mjs";
const dir=JSON.parse(readFileSync(0,"utf8")).find(s=>s.name==="timeline")?.transport?.env?.PLUGIN_DATA;
if (process.platform!=="darwin" || !dir || !isAbsolute(dir)) throw Error("Mac timeline data directory not found");
await createAssistant(dir).action({action:"disable"});'
```

### 如何删除

1. 关闭后台模型并关闭所有时间线面板。**卸载前**在终端执行以下命令，只打印本插件数据目录。若没有返回路径，请先核对插件是否已启用及当前用户配置。
2. 在插件设置中卸载。确认路径属于本插件后，按需备份并在文件管理器中删除对应的专用数据目录和安装器副本。请保留其他插件、`sessions` 和整个 Codex 配置目录。
3. 卸载不会撤回已发送的模型请求或清除主聊天。在 Codex 中单独管理原始会话。

```sh
codex mcp list --json | node -e 'const servers=JSON.parse(require("node:fs").readFileSync(0,"utf8")); console.log(servers.find(s=>s.name==="timeline")?.transport?.env?.PLUGIN_DATA || "")'
```

## English

**Update checks are manual.** The machine running the plugin requests public release metadata from GitHub. It downloads the selected archive and checksum only after you confirm the update. GitHub receives the source IP and routine request metadata. These requests include no chat content, thread IDs, local paths or account credentials and use no model allowance.

**Background summaries are on for new installations.** For local processing from the start, run `sh Install.command --local-only`. To stop new model requests from the panel, turn off **使用后台模型** in the gear menu and save, or run `node background.mjs disable`. Existing summaries remain. The switch cannot retract submitted requests or control the main Codex conversation.

- **Local access.** The plugin reads messages, timestamps and status from the active local Codex session. To follow edits, it can look up this session’s file path in the local Codex index in read-only mode and read the retained history of the same session up to the edit boundary. It stores summaries, turn references, fingerprints, topic assignments, preferences and scheduling data. It does not keep a second full transcript. Titles and summaries can still contain private text. Browsing, search, refresh and idle checks do not themselves call a model. A visible panel can schedule work after a refresh.
- **Background network settings.** The worker can inherit only the following additional variables — `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY` (including lowercase forms), `CODEX_CA_CERTIFICATE` and `SSL_CERT_FILE`. On Linux, the plugin checks that its direct parent is a same-user `codex` process before reading its executable path and environment from `/proc` to fill missing settings. If access fails, existing settings still apply. The plugin passes proxy values to the CLI in memory and keeps them out of configuration files, logs, errors and prompts. Unless `CODEX_BINARY` pins a CLI, another installed CLI may be tried if startup fails, the process exits during setup or isolation is unconfirmed. The plugin never switches CLIs to resend a turn.
- **Changes within a turn.** Follow-up requests and completion reports from visible progress messages are organized in local memory. The plugin neither stores a separate progress log nor adds these reports to model requests. Separate issues in one turn share its automatic excerpt budget. For each issue, only the portion of the final reply attributable to it is eligible as an answer.
- **Local Mac navigation.** To match a confirmation as it appears in the chat, the plugin computes a numeric fingerprint of the dialog question and your answer together. The fingerprint stays in memory. This check does not add the dialog question to saved summaries or background model requests.
- **Model processing.** While the panel is visible and the conversation is idle, a separate temporary Codex session can send excerpts from 1–5 turns, turn numbers and brief preceding context to OpenAI using your ChatGPT login. The worker requests `gpt-6.1-sol` subject to account availability and checks provider and isolation settings before sending excerpts. No separate API key is needed. No plugin-operated analytics or upload service is used. Your account and organization settings govern the provider's processing.
- **Panel actions.** Rewriting one summary uses deep mode and only the turns belonging to that card. A request covers up to 48 turns with combined question and answer excerpt budgets of 6,000 and 18,000 UTF-16 units. Filling gaps covers the missing turns at the time of the click, up to five per batch. Both automatic and manual batches take the earliest eligible turns first. Both actions count toward usage. They bypass automatic pacing but respect the active chat, serial execution and provider retry deadlines. An initial manual start has a three-second guard. Further fill batches start at least 15 seconds apart. Neither posts to the main chat. Cancelling or hiding the panel stops remaining work. Completed batches stay saved.
- **Topic grouping.** With background summaries enabled, the plugin automatically groups fragmented topics unless you turn this off for the chat. Upgrades respect saved opt-outs. A separate grouping request contains up to 48 issue titles, IDs and topic names, plus a catalogue with sample titles. It excludes the original messages. Summary requests may also include earlier topics and example titles. Both use account allowance. Direct requests in the main chat can still use allowance when automatic processing is off.
- **Sensitive data.** Background summaries may include short code blocks and selected test results, errors and timings from longer blocks. The plugin omits raw images, tries to skip recognized secrets and filters links, some paths and email addresses. Descriptions of images and private text may remain. Use local mode for sensitive conversations.
- **Usage.** The tables above give question and answer excerpt budgets in UTF-16 units and rolling batch thresholds. Balanced mode targets 480 and 1,600 units per turn. Normal scheduling waits 10 seconds of idle time and ordinarily spaces starts by at least 60 seconds. At 8 starts per hour or 36 per day the interval increases to 5 or 10 minutes respectively. Recent routine turns can wait 5 minutes, 3 minutes or 90 seconds depending on frequency. A later completed reply may release the previous turn sooner. These slowdowns are shared across panels and do not cap usage. Token counts also depend on context, prompts, output, reasoning and retries.
- **Permissions.** Installation registers a local marketplace and runs Node.js and Codex as the current user over stdio. It adds no login service or legacy summary hook. Optional macOS Accessibility access lets automatic navigation inspect the app window and scroll to a match. Manual search works without this permission. Copy actions write to the system clipboard.
- **Position hints.** On a navigation click, the local helper uses temporary numeric fingerprints to determine which way to scroll. It consults reply fingerprints only when there is no identifiable question on screen. These navigation fingerprints are never saved to disk or sent to a model.
- **Distant turns on Mac.** Local navigation uses the built-in User messages buttons when available. Otherwise, it scrolls in steps from your reading position. To load missing pages, the plugin may send small scroll wheel events at a loading indicator after checking its position and the foreground window. It checks the original question and its visibility after navigation. It does not open Find, add an overlay, send keystrokes or modify the clipboard. Navigation stops if it loses the window or cannot confirm the current conversation.
- **Remote chats.** When the plugin runs on Linux, it stores summaries and indexes there. Clicking a turn with a copy icon retrieves a search phrase of up to 24 characters over the existing connection for the desktop clipboard. Manual search requires no Accessibility access.
- **Remote navigation.** The bundled helper starts with the local Mac plugin by default. It needs Accessibility access and adds no login item. A working helper stays hidden in settings. To disable it, run the command under **停用 Mac 远程定位** above from the extracted full installer folder. This preserves existing trust records. To restart it, click **开启** in local timeline settings. First use checks elapsed time since input without collecting keystrokes. A Linux navigation request creates an owner-only signing key in `navigator-key.json`. The Mac stores the helper, preference, profile identifier and pinned public key under `navigator/`. Only a verified first jump creates automatic trust.
- **Trust scope.** A profile ID is derived from Linux machine ID, user ID and plugin data directory. Without a machine ID the plugin stores a random value in `navigator-profile`. Only the derived ID is sent. First use does not independently authenticate server ownership. Use only trusted servers. Replacing a machine, migrating the profile or resetting the ID may create a new identity. Key changes under a known ID and revoked profiles require confirmation. Turning off the helper retains trust. Revocation keeps a block marker. Previously disconnected Linux profiles stay disabled until explicitly reconnected. Run the installer's `--uninstall` on each host to remove its helper and pairing data.
- **During a jump.** The panel carries a signature, profile ID, public key, turn number, short-lived nonce and text fingerprints. Accessibility tools may see these potentially identifying values. The helper verifies the foreground Codex chat and target and returns a status. Automatic jumps use no model, clipboard, extra SSH connection or listening port.

- **Optional developer trial.** Only pair with a trusted host. The separate launcher uses SSH for setup and cleanup. The owner-only Linux file `$CODEX_HOME/atlas-navigator.session` holds a temporary key, an expiry and an optional thread ID. Normal cleanup removes it. If cleanup fails, the key expires within 30 minutes and the file may remain until the next trial. A click passes signed turn numbers and per-click text fingerprints through the existing panel. Other accessibility tools may see the fingerprints. Treat them as potentially identifying. The Mac helper reads loaded text in the foreground Codex chat via Accessibility, navigates and returns a status. It does not log chat text, open Find, use the clipboard or call a model.
- Upgrading from 0.27.0 with the installer copies known summary files, indexes, topics, preferences and scheduling records into the new plugin data directory without replacing existing files. The old folder stays on disk. To remove both copies later, note the original folder before upgrading and the new folder before uninstalling.
- **Retention and removal.** Data files in `PLUGIN_DATA` have no extra plugin encryption or automatic expiration. The fallback is `$CODEX_HOME/thread-timeline`. The scheduling ledger retains up to 256 rows on a rolling day, or longer for active provider limits. The local diagnostic log contains only a truncated session hash, round number, time, status and an optional validation code. Failed ledger entries may include the same code. A retry uses a predefined hint for the relevant turn without sending prior model output or error details. It holds at most 512 transitions and drops events seven days old on subsequent scheduling activity. Disable summaries and close panels. Before uninstalling, run the command above to identify the dedicated data folder. After uninstalling, back up or delete only that verified folder and the managed copy in `$CODEX_HOME/timeline-install/<market>`. Leave the original Codex session files intact. Local deletion does not recall model requests.
