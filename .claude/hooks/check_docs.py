#!/usr/bin/env python3
"""Finds links in Markdown files that point at a missing file or heading.

check_file.py uses it after each Markdown edit, and test_claude_setup.py runs it on every
Markdown file in CI. To check them all by hand: python3 .claude/hooks/check_docs.py
"""

from __future__ import annotations

import os
import re
import subprocess
import sys

LINK = re.compile(r"!?\[(?:[^\[\]]|\[[^\]]*\])*\]\(([^)\s]+)\)")
CODE_BLOCK = re.compile(r"^(```|~~~).*?^\1", re.S | re.M)
EXTERNAL = re.compile(r"^[a-z][a-z0-9+.-]*:", re.I)


def anchors(text: str) -> set[str]:
    """Heading ids the way GitHub writes them, including -1, -2 for repeats."""
    found: set[str] = set()
    counts: dict[str, int] = {}
    for heading in re.findall(r"^#{1,6} +(.+?)\s*#*$", CODE_BLOCK.sub("", text), re.M):
        plain = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading)
        slug = re.sub(r"[^\w\- ]", "", plain.lower()).replace(" ", "-")
        seen = counts.get(slug, 0)
        counts[slug] = seen + 1
        found.add(f"{slug}-{seen}" if seen else slug)
    return found


def read(path: str) -> str:
    with open(path, encoding="utf-8") as handle:
        return handle.read()


def broken_links(path: str) -> list[str]:
    problems = []
    for link in LINK.findall(CODE_BLOCK.sub("", read(path))):
        if EXTERNAL.match(link):
            continue
        target, _, anchor = link.partition("#")
        file = os.path.normpath(os.path.join(os.path.dirname(path), target)) if target else path
        if not os.path.exists(file):
            problems.append(f"{link}: no such file")
        elif anchor and file.endswith(".md") and anchor not in anchors(read(file)):
            problems.append(f"{link}: no such heading")
    return problems


def main() -> int:
    files = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "*.md"],
                           check=True, capture_output=True, text=True).stdout.splitlines()
    problems = [f"{path}: {problem}" for path in files if os.path.exists(path) for problem in broken_links(path)]
    print("\n".join(problems) or f"{len(files)} Markdown files, no broken links")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
