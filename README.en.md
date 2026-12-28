# Thread Atlas · Thread Timeline

[Download ZIP](https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip) · [简体中文](README.md) · [Setup and updates](docs/INSTALL.md#english) · [Privacy, permissions and usage](PRIVACY.md#english)

Revisit the decisions behind a long Codex conversation without scrolling through every turn.

Why did the team drop caching and choose a composite index? One card shows that the query lacked an index, caching delayed new results, and the final change brought P95 latency from 1.2 seconds to 420 milliseconds. Expand the card to see how the decision changed, then use the turn number to check the original discussion.

## See it in action

| Understand a decision | Find a specific revision |
| :--- | :--- |
| <img src="docs/images/overview.png" width="380" alt="A decision card with rationale, alternatives and measured results"> | <img src="docs/images/history.png" width="361" alt="Turn four highlighted in a ten-turn export bug investigation"> |
| See the adopted solution, rejected options and open questions together. | Search for `#4 旧版解析库` to find the fourth turn about the old parser. |

These screenshots use sample conversations. See the [multi-topic view](docs/images/topics.png) and [background settings](docs/images/settings.png). The interface and generated summaries are primarily in Chinese.

## Get started

The plugin ID in the Thread Atlas marketplace is `thread-timeline@thread-atlas`.

1. [Download the ZIP](https://github.com/EliaukoaYoW/Thread-Atlas/archive/refs/heads/main.zip) and extract the entire package. On macOS, double-click **Install.command**. With Node.js 20.3 or newer you can also run `node install.mjs` from the extracted directory.
2. Wait for “Installed and enabled”. In a local conversation, open a side tab and select **对话时间线**. You can also mention the plugin with `@` and ask it to open the timeline for this chat.
3. Select a topic to bring related issues together, even if other discussions interrupted them. Expand a card to review revisions. Press `/` to search or Esc to return to your reading position.

**New installations enable background summaries by default.** When the panel is visible and the conversation is idle, the plugin sends selected excerpts to a model using your ChatGPT login and allowance. No separate API key is required. For local processing from the start, run `node install.mjs --local-only` instead, or run `node background.mjs disable` before opening the panel. [Read about data and usage](PRIVACY.md#english).

## Compatibility

- You need a desktop client supporting local Codex plugins and side panels, plus locally saved conversation history. Cloud-only conversations in a browser are unsupported.
- Tested on macOS. The launcher looks for Node and the Codex CLI bundled with the desktop app. [Custom locations](docs/INSTALL.md) are supported. Desktop integration on other systems is unverified.
- Automatic navigation within the main conversation is macOS-only and may require Accessibility permission. Unloaded or ambiguous messages may require a manual search.
- Summaries can miss context. Verify important decisions against the original turn.

[Installation and troubleshooting](docs/INSTALL.md#english) · [Privacy and data removal](PRIVACY.md#english) · [Plugin source](plugins/thread-timeline)
