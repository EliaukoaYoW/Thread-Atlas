#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
target=${CARGO_TARGET_DIR:-target}
out=${NAVIGATOR_OUT:-build}
mkdir -p "$out"
triple=${ATLAS_TARGET:-$(rustc -vV | sed -n 's/^host: //p')}
case "$triple" in
  aarch64-apple-darwin) cpu=arm64;;
  x86_64-apple-darwin) cpu=x86_64;;
  *) echo 'Only macOS builds are supported' >&2; exit 2;;
esac
cargo build --target "$triple" --locked --offline --release
name=atlas-navigator
case "${1:-}" in
  --fixture) name=atlas-fixture; set -- -D ATLAS_FIXTURE ;;
  --release) name=atlas-navigator-$cpu; set -- ;;
  '') set -- ;;
  *) echo 'usage: build.sh [--fixture|--release]' >&2; exit 2 ;;
esac
swiftc -target "$cpu-apple-macosx13.0" -Osize -whole-module-optimization "$@" -import-objc-header atlas.h \
  macos/Accessibility.swift macos/Trust.swift macos/main.swift "$target/$triple/release/libatlas_navigator.a" \
  -Xlinker -dead_strip -o "$out/$name"
# The linker records absolute paths to Rust object files in the debug map.
if [ "$name" = "atlas-navigator-$cpu" ]; then
  strip -S "$out/$name"
fi
codesign -s - -f -i org.thread-atlas."$name" "$out/$name"
echo "$out/$name"
