# Remote turn navigation

Thread Atlas 0.31.1 includes an optional Mac companion for Linux workspaces.
Use the complete release on both hosts. The shared navigation core is portable.
Only macOS has a desktop adapter.

## 日常使用

安装完整发行包后，Mac 本地插件默认启动助手。先打开一次本地时间线，
按需授权辅助功能。到可信的 Linux 服务器会话中点轮次即可。
首次定位成功后，Mac 记住该配置的公钥。如果密钥变化或你曾撤销信任，
确认变更原因后，在提示下方选「核对身份」，对比两边的识别码。
助手随本地插件退出。若只使用远程会话，先打开一次 Mac 本地时间线。
关闭助手保留授权。在 Mac 的「关于时间线」→「管理定位」中，本地会话可按识别码撤销信任，远程会话可断开或重新连接。定位信任仅用于跳转消息，连接 Linux 和执行命令仍由 Codex 和服务器控制。
详见[安装说明](../docs/INSTALL.md)。

## 开发者临时试用（另一种配对方式）

1. 只在可信的 Linux 服务器上安装包含 `plugins/timeline/pair.mjs` 的开发版插件。
   使用现有安装方式。试用命令不会替换服务器上的插件。保持 Mac 本地插件不变。
2. 在 Mac 上打开 Codex。首次构建需要 Rust、Cargo 和 Apple 命令行工具。
   启动脚本需要 Node.js 20.3 或更高版本，以及已配置好免交互登录的 SSH 主机别名。
   macOS 必须已允许启动助手的应用使用辅助功能。助手不会主动申请权限。
3. 在仓库根目录执行以下命令。把 `my-linux-host` 换成自己的 SSH 别名。

   ```sh
   navigator/macos/build.sh
   node navigator/try.mjs my-linux-host
   ```

4. 看到 `Paired` 后，在 Mac 上切到对应服务器会话，刷新时间线。
   轮次旁出现箭头后，点具体轮次即可跳转。改点另一轮会取消上一次请求。
   在时间线内按 Esc 即可停止。切到别的窗口也会停止当前请求。
5. 在启动窗口按 Ctrl+C 提前结束，或等 10 分钟自动退出。结束后刷新远程面板，
   轮次恢复为复制图标。可通过 `node navigator/try.mjs my-linux-host 300`
   将有效期改成 300 秒，范围为 30 到 1800 秒。最后还可附加一个小写会话 UUID，
   将本次授权限制在这一条会话。未指定时，对同一远端账号的时间线生效。

**遇到问题时**，先确认主对话和时间线在同一个前台窗口，且能看到一条可识别的提问。
如果提问重复、内容过短、包含敏感信息，或客户端没有加载更早的消息，
助手可能无法核实目标。可等历史消息出现后重试，或手动复制定位词。
仅有 Mac 适配器。Windows 桌面、Linux 桌面没有原生助手。

## Components and limits

- **Core (P0).** A dependency-free Rust library owns one request per UI thread.
  It parses bounded packets, rejects expired or reused nonces, chooses a direction
  from page fingerprints, and requires a complete question match on two visible
  samples at least 40 ms apart. A new epoch invalidates older callbacks. Work
  stops on a stalled page or after 30 seconds. See [the C ABI](atlas.h).
- **Mac adapter (P1).** The Swift process observes focus events in the foreground
  Codex app. It validates the signature, panel, window and chat. It tries the
  built-in user-message rail when available. Otherwise it scrolls from the current
  page via Accessibility. It never opens Find or sends keys. The adapter checks
  the mounted chat after moving and presses the matching result control in the
  panel. A timeout cannot report success. Virtualized history, different UI
  languages, and host changes to accessible elements can limit navigation.
- **Managed helper (P2).** The local MCP process provisions the bundled
  architecture-specific helper, honors opt-out and supervises it with bounded retries.
  Only one instance per profile holds the lock. A short-lived child presents
  the confirmation dialog so dismissal cannot stop the navigation observer.
  A Linux profile holds an owner-only Ed25519 signing key. A separate opaque
  profile ID is included in the signed envelope. A new profile gets provisional
  access only on a focused request after recent input. Only a verified arrival
  pins its key. Each step rechecks the binding. Revocation keeps a tombstone.
  Changed or revoked bindings require explicit approval. This is trust on
  first use, not independent attestation of a remote host. A new profile ID
  can appear as a new server. Use only with trusted remote accounts.
  Managed setup and navigation require no extra SSH sessions or login items.
- **Linux plugin.** The panel requests a signed route for an existing turn key.
  The existing host connection carries the route. Its accessibility classes hold
  a random nonce, turn counts, up to 512 per-click fingerprints and a signature
  (an HMAC in the temporary developer trial).
  Neither the pairing secret nor the original text travels in those classes.
  Other local accessibility tools may inspect these values. Fingerprints of
  predictable text can be identifying. A signed route is accepted only within
  60 seconds of its issue time. Keep both system clocks synchronized.
- **Temporary pairing only.** The launcher uses SSH once for setup and once for cleanup.
  The Linux CLI stores a temporary 0600 file under `$CODEX_HOME` or `~/.codex`.
  Only pair with a trusted remote account. Anyone who can read its key could
  sign navigation requests. No SSH process or listening port is needed for a jump.
  If cleanup fails the file can persist, but it stops authorizing requests at
  expiry. A new trial can replace an expired file. The helper exits when the
  pairing expires or Codex quits. No login item is installed.

## Verification

Run from the repository root.

```sh
npm test
cargo test --manifest-path navigator/Cargo.toml --locked --offline
# Linux only, isolated generated session
node navigator/tests/linux.mjs
# macOS only, with Playwright and Google Chrome installed
navigator/macos/build.sh --fixture
NAV_MANAGED=1 NAV_LONG=1 NAV_STRESS=1 node navigator/tests/fixture.cjs
```

The fixture runs in a separate foreground Chrome window with synthetic messages.
It tests automatic trust, changed and revoked keys, cancellation, crash recovery,
narrow layouts, interruption, 100 alternating jumps, and an
invalid signature. The production build accepts only the Codex application.
Test a real remote window separately before distributing a build.
See [privacy and permissions](../PRIVACY.md).
