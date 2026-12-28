#!/bin/sh
# Launch the local installer without downloading or sourcing remote code.
set -u
cd "$(dirname "$0")" || exit 1
run() {
  for node in "$(command -v node || true)" /opt/homebrew/bin/node /usr/local/bin/node \
    /Applications/ChatGPT.app/Contents/Resources/node "$HOME/Applications/ChatGPT.app/Contents/Resources/node" \
    /Applications/Codex.app/Contents/Resources/node "$HOME/Applications/Codex.app/Contents/Resources/node"; do
    case "$node" in /*) ;; *) continue ;; esac
    [ -f "$node" ] && [ -x "$node" ] || continue
    "$node" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>20||a===20&&b>=3?0:1)' >/dev/null 2>&1 || continue
    "$node" ./install.mjs "$@"
    return $?
  done
  echo "请安装 Node.js 20.3+ 后重试。 Install Node.js 20.3+ from https://nodejs.org/"
  return 1
}
run "$@"
status=$?
if [ -t 0 ]; then
  printf '\n按回车关闭 / Press Return to close. '
  read -r ignored
fi
exit "$status"
