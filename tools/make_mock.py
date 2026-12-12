#!/usr/bin/env python3
"""What weep.cc's window mockup is made from, cut out of the repository.

    python3 tools/make_mock.py [path to a WEEP checkout]     (or `just mock`)

The checkout is the argument, else $WEEP_REPO, else ../weep beside this
repository. Writes two files into sites/weep/assets:

  mock-icons.svg   one <symbol> per icon the mockup draws, from the app's own
                   icon folders (crates/weep/assets/icons), painted in
                   currentColor. `weep/` is WEEP's own (MIT), `expui/` is
                   JetBrains' IntelliJ Platform set (Apache 2.0).
  mock-data.js     the files the mockup opens: the first lines of real files
                   of WEEP's repository, a string per line.

The mockup's drawing is mock.css and mock.js beside them, written by hand.
"""

import json
import os
import re
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
# The WEEP checkout the icons and the excerpts are cut from.
ROOT = Path(
    sys.argv[1] if len(sys.argv) > 1 else os.environ.get("WEEP_REPO", SITE.parent / "weep")
).resolve()
ICONS = ROOT / "crates/weep/assets/icons"
OUT = SITE / "sites/weep/assets"

# symbol id -> file under crates/weep/assets/icons
SYMBOLS = {
    "panel-left": "weep/panel-left.svg",
    "panel-bottom": "weep/panel-bottom.svg",
    "panel-right": "weep/panel-right.svg",
    "grid": "weep/grid.svg",
    "user-add": "weep/user-add.svg",
    "branch": "weep/git-branch.svg",
    "bolt": "weep/lightning-filled.svg",
    "run": "weep/run-outline.svg",
    "check": "weep/check.svg",
    "file-rs": "weep/file-rust.svg",
    "file-toml": "weep/file-toml.svg",
    "file-md": "weep/file-markdown.svg",
    "file-json": "weep/file-json.svg",
    "match-case": "weep/match-case.svg",
    "whole-word": "weep/whole-word.svg",
    "regex": "weep/regex.svg",
    "search": "expui/general/search.svg",
    "settings": "expui/general/settings.svg",
    "bell": "expui/toolwindows/notifications.svg",
    "chevron-down": "expui/general/chevronDown.svg",
    "chevron-right": "expui/general/chevronRight.svg",
    "close": "expui/general/closeSmall.svg",
    "add": "expui/general/add.svg",
    "filter": "expui/general/filter.svg",
}

# path in the repository -> how many of its first lines the mockup shows
FILES = {
    "crates/weep-lsp/src/markup.rs": 40,
    "crates/weep-lsp/src/position.rs": 43,
    "crates/weep-lsp/Cargo.toml": 23,
    "crates/weep/assets/themes/dark.json": 30,
    "docs/roadmap.md": 23,
    "Cargo.toml": 30,
}


def symbol(name: str, rel: str) -> str:
    svg = (ICONS / rel).read_text(encoding="utf-8")
    svg = re.sub(r"<!--.*?-->", "", svg, flags=re.S)
    body = re.search(r"<svg[^>]*>(.*)</svg>", svg, flags=re.S).group(1)
    body = re.sub(r'(stroke|fill)="#[0-9A-Fa-f]{3,8}"', r'\1="currentColor"', body)
    body = " ".join(body.split()).replace("> <", "><")
    return f'<symbol id="{name}" viewBox="0 0 16 16" fill="none">{body}</symbol>'


def main() -> None:
    if not ICONS.is_dir():
        sys.exit(f"no WEEP checkout at {ROOT}: pass its path, or set WEEP_REPO")
    sprite = [
        '<svg xmlns="http://www.w3.org/2000/svg">',
        "<!-- Made by tools/make_mock.py from WEEP's crates/weep/assets/icons. The weep/ drawings",
        "     are WEEP's own (MIT); search, settings, bell, the chevrons, close, add and filter are",
        "     from JetBrains' IntelliJ Platform expui set: Copyright 2000-2025 JetBrains s.r.o.",
        "     and contributors, used under the Apache 2.0 license. -->",
    ]
    sprite += [symbol(name, rel) for name, rel in SYMBOLS.items()]
    sprite.append("</svg>")
    (OUT / "mock-icons.svg").write_text("\n".join(sprite) + "\n", encoding="utf-8")

    out = [
        "// Made by tools/make_mock.py: the first lines of real files of WEEP's repository,",
        "// for the window mockup on the landing page (mock.js). Not edited by hand.",
        "window.WEEP_MOCK = { files: [",
    ]
    for path, count in FILES.items():
        lines = (ROOT / path).read_text(encoding="utf-8").split("\n")[:count]
        out.append(f"  {{ path: {json.dumps(path)}, lines: [")
        out += [f"    {json.dumps(line, ensure_ascii=False)}," for line in lines]
        out.append("  ] },")
    out.append("] };")
    (OUT / "mock-data.js").write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"{len(SYMBOLS)} icons, {len(FILES)} files -> {OUT.relative_to(SITE)}, from {ROOT}")


if __name__ == "__main__":
    main()
