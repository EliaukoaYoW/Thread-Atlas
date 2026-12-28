<p align="center">
  <img src="docs/images/thread-atlas.svg" alt="Thread Atlas — A conversation timeline for Codex" width="100%">
</p>
<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip"><strong>Download ZIP</strong></a> &nbsp; · &nbsp;
  <a href="#quick-start">Quick start</a> &nbsp; · &nbsp;
  <a href="#screenshots">Screenshots</a> &nbsp; · &nbsp;
  <a href="PRIVACY.md#english">Privacy</a> &nbsp; · &nbsp;
  <a href="README.zh-CN.md">简体中文</a>
</p>

**Thread Atlas** groups related turns in a Codex conversation into a searchable timeline. Pick up a project days later and see what you tried, why you changed course, and which results you verified.

<picture>
  <source media="(max-width: 640px)" srcset="docs/images/decision-mobile.svg">
  <img src="docs/images/decision.svg" width="100%" alt="Three turns about slow search become one decision. A composite index keeps new posts visible and reduces P95 latency from 1.2 seconds to 420 milliseconds.">
</picture>

<p align="center"><sub>Example decision, translated into English. The sidebar and summaries are primarily in Chinese.</sub></p>

## Quick start

**Plugin ID** &nbsp; `timeline@thread-atlas`

1. [Download the ZIP](https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip) and extract the entire folder.
2. Double-click **Install.command**. For local summaries only, run `sh Install.command --local-only` from the extracted folder instead.
3. In a local Codex chat, open a side tab and select **对话时间线** (Timeline).

New installs use your ChatGPT allowance to summarize selected excerpts while the panel is visible and the chat is idle. No separate API key is needed. [What gets sent?](PRIVACY.md#english)

<details>
<summary><strong>Install from the command line</strong></summary>

Run these commands from the extracted folder with Node.js 20.3+ and a plugin-capable Codex CLI on your PATH. Keep the folder in place when using this method.

```sh
codex plugin marketplace add "$PWD"
codex plugin add timeline@thread-atlas
```

Use one installation method per profile. If you used the installer before, run it again for updates.

</details>

## Find your way back

| When you want to… | In the sidebar |
| --- | --- |
| Resume one of several tasks | Pick a topic in the session overview to see its decisions and open questions. |
| Understand why a fix changed | Expand a card to follow revisions, rejected options and retests. |
| Check the original discussion | Press `/` to search, enter `#4` for turn four, then click the turn number. |
| Return to where you were | Press `Esc` to clear the search and restore your reading position. |

## Screenshots

These examples use sample conversations. Click any image to open it at full size.

<p align="center">
  <a href="docs/images/overview.png"><img src="docs/images/overview.png" width="46%" alt="Decision summary and remaining checks in light mode"></a> &nbsp;
  <a href="docs/images/topics.png"><img src="docs/images/topics.png" width="46%" alt="Session topics and open questions in dark mode"></a>
</p>
<p align="center">
  <a href="docs/images/history.png">Search by turn</a> &nbsp; · &nbsp;
  <a href="docs/images/settings.png">Background settings</a>
</p>

## Before you install

- Use **Codex desktop** with local chats, plugins and side panels. The installer looks for a compatible CLI and Node.js 20.3+. Only macOS has been tested.
- The plugin keeps **summaries and turn references** on your device. Model grouping of historical topics is opt-in per chat. [Review data and usage](PRIVACY.md#english).
- **Automatic scrolling** needs macOS Accessibility access and a unique match. You can also copy a search phrase and use `⌘F` in the chat. Check important decisions against the original messages.

[Installation and updates](docs/INSTALL.md#english) · [Plugin source](plugins/timeline) · [Report an issue](https://github.com/EliaukoaYoW/Thread-Atlas/issues)
