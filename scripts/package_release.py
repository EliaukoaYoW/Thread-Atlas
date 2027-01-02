"""Build an installable local marketplace without developer files or profiles."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = "plugins/timeline"
CATALOG = ".agents/plugins/marketplace.json"
MARKET = "thread-atlas"
LOCAL_PATH = re.compile(rb"/(?:Users/[^/\s\x00]+|home/[^/\s\x00]+|private/tmp|(?:private/)?var/folders)/")
MODULES = """
automatic backfill background-mode codex-cli continuity decision desktop-assistant diagnostics directory focus host icon intents remote-identity
lifecycle mac-locator navigate navigator overview pair preferences review-worker review rollout runtime scheduler
semantics server sleep summary text-primitives title transcript turn-data updates install-update
""".split()
ASSETS = ["plugin.json", "mcp.json", "panel.html", "reveal-mac.js",
          "assets/timeline.png", "assets/timeline.svg"]
FILES = ["Install.command", "install.mjs", "background.mjs", "LICENSE", "README.md", "README.zh-CN.md",
         "PRIVACY.md", "docs/INSTALL.md", CATALOG]
FILES += ["docs/images/" + name + ".png" for name in ("overview", "history", "topics", "settings")]
FILES += ["docs/images/" + name + ".svg" for name in (
    "thread-atlas", "decision", "decision-mobile", "decision-zh", "decision-zh-mobile")]
FILES += ["docs/buttons/" + name + ".svg" for name in (
    "external", "home", "sha", "zip", "zip-zh", "releases", "releases-zh",
    "language", "language-zh", "guide", "guide-zh", "issue", "issue-zh", "privacy", "privacy-zh")]
FILES += [PLUGIN + "/" + name for name in ASSETS + [m + ".mjs" for m in MODULES]]


def contents(require_navigator=False):
    entries = {}
    for path in FILES:
        src = ROOT / path
        if src.resolve() != src or not src.is_file():
            raise ValueError("Expected regular release file: " + path)
        entries[path] = src.read_bytes()
    catalog = json.loads(entries[CATALOG])
    if (len(catalog["plugins"]) != 1 or catalog["plugins"][0]["name"] != "timeline"
            or json.loads(entries[PLUGIN + "/plugin.json"])["name"] != "timeline"
            or catalog["plugins"][0]["source"]["path"] != "./" + PLUGIN):
        raise ValueError("Unexpected plugin catalogue")
    if catalog["name"] != MARKET or catalog["interface"]["displayName"] != "Thread Atlas":
        raise ValueError("Unexpected marketplace")
    entries[CATALOG] = (json.dumps(catalog, ensure_ascii=False, indent=2) + "\n").encode()
    guard = f"plugins/cache/{MARKET}/timeline".encode()
    if entries[PLUGIN + "/server.mjs"].count(guard) != 1:
        raise ValueError("Check the cache guard before packaging")
    for name, payload in entries.items():
        if name.endswith(".png"):
            continue
        text = payload.decode("utf-8")
        if LOCAL_PATH.search(payload):
            raise ValueError("Review a local path in " + name)
        if name.endswith(".md"):
            for link in re.findall(r'(?:\]\(|(?:src|srcset|href)=")([^)"\s#]+)', text):
                if link.startswith("https://"):
                    continue
                target = (ROOT / name).parent / link
                rel = target.resolve().relative_to(ROOT).as_posix()
                if rel not in entries and not any(f.startswith(rel + "/") for f in entries):
                    raise ValueError(f"Missing {name} target: {link}")
    # Keep the launcher format compatible with the existing allowlisted
    # updater. These are data modules, parsed as JSON without evaluating JS.
    for arch, cpu, tag in (("arm64", "arm64", 0x100000C), ("x64", "x86_64", 0x1000007)):
        src = ROOT / "navigator/build" / ("atlas-navigator-" + cpu)
        if not src.exists() and not require_navigator:
            continue
        if not src.is_file() or src.resolve() != src:
            raise ValueError("Build macOS helper first: " + cpu)
        raw = src.read_bytes()
        if LOCAL_PATH.search(raw):
            raise ValueError("Local path in macOS helper. Rebuild with --release: " + cpu)
        if (raw[:4] != b"\xcf\xfa\xed\xfe" or int.from_bytes(raw[4:8], "little") != tag
                or ("org.thread-atlas.atlas-navigator-" + cpu).encode() not in raw):
            raise ValueError("Invalid native helper: " + cpu)
        meta = dict(arch=arch, protocol="atlas-nav-3", sha256=hashlib.sha256(raw).hexdigest(),
                    payload=base64.b64encode(raw).decode("ascii"))
        value = ("export default " + json.dumps(meta, separators=(",", ":")) + ";\n").encode()
        if len(value) >= 1024 * 1024:
            raise ValueError("Native helper exceeds updater size limit")
        entries[f"{PLUGIN}/navigator-{arch}.mjs"] = value
    return entries


def write_archive(dest, entries):
    with ZipFile(dest, "w") as archive:
        for name in sorted(entries):
            item = ZipInfo("Thread-Atlas/" + name, (2026, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = (0o100755 if name == "Install.command" else 0o100644) << 16
            archive.writestr(item, entries[name], compress_type=ZIP_DEFLATED, compresslevel=9)
    digest = hashlib.sha256(dest.read_bytes()).hexdigest()
    dest.with_suffix(".zip.sha256").write_text(f"{digest}  {dest.name}\n", encoding="ascii")
    print(f"{dest}  {len(entries)} files  {dest.stat().st_size} bytes  {MARKET}")
    print("SHA-256", digest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    parser.add_argument("--require-navigator", action="store_true")
    args = parser.parse_args()
    entries = contents(args.require_navigator)
    version = json.loads(entries[PLUGIN + "/plugin.json"])["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Invalid plugin version")
    args.out.mkdir(parents=True, exist_ok=True)
    # Keep the full installer URL stable for older clients. The Linux updater
    # only needs the portable plugin files, before native assets are appended.
    write_archive(args.out / "thread-atlas.zip", entries)
    portable = {name: entries[name] for name in FILES if name == "LICENSE" or name.startswith(PLUGIN + "/")}
    write_archive(args.out / "thread-atlas-linux-update.zip", portable)


if __name__ == "__main__":
    main()
