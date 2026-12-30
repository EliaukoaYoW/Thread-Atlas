<p align="center">
  <img src="docs/images/thread-atlas.svg" alt="Thread Atlas — A conversation timeline for Codex" width="100%">
</p>
<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip"><img alt="Download ZIP" src="docs/buttons/zip.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases"><img alt="Releases" src="docs/buttons/releases.svg" height="31"></a>
  <a href="README.zh-CN.md"><img alt="简体中文" src="docs/buttons/language.svg" height="31"></a>
</p>

**Thread Atlas** groups related turns in a Codex conversation into a searchable timeline. Pick up a project days later and see what you tried, why you changed course, and which results you verified.

## Install with Codex

Copy the block below into a Codex chat and send it.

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

Once installed, open a new side tab in a local chat and select **对话时间线** (Timeline).

**Already installed?** From v0.29.0, open the gear menu and choose **检查更新** (Check for updates). The panel shows where the plugin runs. A Linux session checks the server installation independently of your Mac. Earlier versions need the installer once.

New installations use your ChatGPT allowance to summarize selected excerpts when the panel is visible and the chat is idle. For local summaries only, replace the command above with `sh Install.command --local-only </dev/null`.

<details>
<summary><strong>Install or update manually</strong></summary>

Download `thread-atlas.zip` from the latest release, extract the entire folder, and double-click **Install.command**. For updates, close the timeline panel first and leave the existing plugin installed.

<p align="center">
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip"><img alt="Download ZIP" src="docs/buttons/zip.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/releases/latest/download/thread-atlas.zip.sha256"><img alt="SHA-256" src="docs/buttons/sha.svg" height="31"></a>
  <a href="docs/INSTALL.md#english"><img alt="Install guide" src="docs/buttons/guide.svg" height="31"></a>
</p>

</details>

<picture>
  <source media="(max-width: 640px)" srcset="docs/images/decision-mobile.svg">
  <img src="docs/images/decision.svg" width="100%" alt="Three turns about slow search become one decision. A composite index keeps new posts visible and reduces P95 latency from 1.2 seconds to 420 milliseconds.">
</picture>

<p align="center"><sub>Example decision, translated into English. The sidebar and summaries are primarily in Chinese.</sub></p>

## Find your way back

| When you want to… | In the sidebar |
| --- | --- |
| Resume one of several tasks | Pick a topic in the session overview to see its decisions and open questions. |
| Review requests added mid-turn | Enter `#4` to find every issue in turn four. Expand a card to see changes, withdrawals and results reported along the way. |
| Understand why a fix changed | Expand a card to follow revisions, rejected options and retests. |
| Check the original discussion | Press `/` to search, enter `#4` for turn four, then click the turn number. |
| Return to where you were | Press `Esc` to clear the search and restore your reading position. |

## Screenshots

These examples use sample conversations. Click any image to open it at full size.

<p align="center">
  <a href="docs/images/overview.png"><img src="docs/images/overview.png" width="46%" alt="Light timeline showing why a composite index replaced caching, the P95 improvement and a pending peak-load test"></a> &nbsp;
  <a href="docs/images/topics.png"><img src="docs/images/topics.png" width="46%" alt="Dark session overview with four main topics, one follow-up and two other discussions collapsed"></a>
</p>

<details>
<summary><strong>Search by turn and background settings</strong></summary>

<p align="center">
  <a href="docs/images/history.png"><img src="docs/images/history.png" width="46%" alt="Searching for #3 highlights the switch to batch reads in a five-turn history of an order export fix"></a> &nbsp;
  <a href="docs/images/settings.png"><img src="docs/images/settings.png" width="46%" alt="Timeline settings with background summaries and topic grouping enabled, quality, grouping and scheduling preferences, and the update check"></a>
</p>

</details>

## Before you install

- Use **Codex desktop** with local chats, plugins and side panels. The installer looks for a compatible CLI and Node.js 20.3+. Only macOS has been tested.
- **Refine a summary or fill gaps** directly in the sidebar. Both actions use your background model allowance without adding messages to your chat. You can cancel them, and a failed rewrite leaves the original summary intact.
- **Summaries and turn references** stay on the machine running the plugin. With background summaries on, the model automatically groups fragmented topics using issue titles and topic names. This uses account allowance and can be turned off per chat.
- **Jump to a turn on Mac.** Connect to a trusted Linux host in Codex first. Install v0.31.1 or later on both machines, open a local Mac timeline and grant Accessibility access. Your Mac remembers the server after the first successful jump. A changed key or revoked trust requires confirmation. On Windows, copy a search phrase to find the turn manually.

<p align="center">
  <a href="docs/INSTALL.md#english"><img alt="Install guide" src="docs/buttons/guide.svg" height="31"></a>
  <a href="PRIVACY.md#english"><img alt="Privacy" src="docs/buttons/privacy.svg" height="31"></a>
  <a href="https://github.com/EliaukoaYoW/Thread-Atlas/issues"><img alt="Report an issue" src="docs/buttons/issue.svg" height="31"></a>
</p>
