#!/usr/bin/env python3
"""PreToolUse hook for Bash: stop commands that AGENTS.md forbids.

Blocks commits on main, pushes to main, forced pushes, skipped git hooks, merging or
opening non-draft pull requests, Vercel deployments, and commands that touch secret files.

It reads the command text, so it catches mistakes, not a determined bypass: a script or an
alias can still hide a command. Branch protection on GitHub is the real barrier. Like the
other hooks, input it cannot read is let through.
"""

from __future__ import annotations

import json
import os
import re
import shlex
import subprocess
import sys
from collections.abc import Callable

from protect_paths import ALLOWED

MAIN = {"main", "master"}
PRIVATE_FILE = re.compile(r"(^|/)\.env(\.[\w-]+)*$|\.(pem|key|p12|pfx)$")
HEREDOC = re.compile(r"<<-?\s*(['\"]?)(\w+)\1([^\n]*)\n.*?^\s*\2\s*$", re.S | re.M)
# These name a file without showing or changing what is in it.
NAMES_ONLY = {"ls", "test", "[", "echo", "printf"}
GIT_NAMES_ONLY = {"check-ignore", "ls-files", "status", "log", "commit"}
PUSH_OPTIONS_WITH_VALUE = {"-o", "--push-option", "--repo", "--receive-pack", "--exec"}


def split(command: str) -> list[list[str]]:
    """The simple commands in a shell line. Text inside quotes and heredocs is not a command."""
    command = HEREDOC.sub(lambda m: m[3] + "\n", command).replace("\\\n", " ")
    lexer = shlex.shlex(command.replace("\n", " ; "), posix=True, punctuation_chars=True)
    lexer.whitespace_split = True
    lexer.commenters = ""
    parts: list[list[str]] = [[]]
    for token in lexer:
        if token and set(token) <= set(";&|()"):
            parts.append([])
        else:
            parts[-1].append(token)
    return [part for part in parts if part]


def current_branch(cwd: str) -> str:
    result = subprocess.run(["git", "-C", cwd or ".", "symbolic-ref", "--short", "-q", "HEAD"],
                            capture_output=True, text=True, timeout=5)
    return result.stdout.strip()


def check_git(args: list[str], cwd: str, branch: Callable[[str], str]) -> str | None:
    while args and args[0].startswith("-"):
        if args[0] in ("-C", "-c", "--git-dir", "--work-tree") and len(args) > 1:
            if args[0] == "-C":
                cwd = os.path.join(cwd, args[1])
            args = args[2:]
        else:
            args = args[1:]
    if not args:
        return None
    verb, rest = args[0], args[1:]
    if verb in ("commit", "push") and "--no-verify" in rest:
        return "Do not skip git hooks. Fix what they report."
    if verb == "commit" and branch(cwd) in MAIN:
        return "Work on a feature branch, never main. Run: git switch -c <branch>"
    if verb != "push":
        return None
    if any(a == "--force" or re.fullmatch(r"-[a-z]*f[a-z]*", a) for a in rest):
        return "Forced pushes can erase work. Push a new commit instead."
    if any(a in ("--all", "--mirror") for a in rest):
        return "Push one feature branch by name, not every branch."
    names, skip = [], False
    for arg in rest:
        if skip:
            skip = False
        elif arg in PUSH_OPTIONS_WITH_VALUE:
            skip = True
        elif not arg.startswith("-"):
            names.append(arg)
    refs = names[1:]  # the first name is the remote
    if any(ref.startswith("+") for ref in refs):
        return "Forced pushes can erase work. Push a new commit instead."
    targets = [ref.split(":")[-1].removeprefix("refs/heads/") for ref in refs]
    if not refs or any(target in ("HEAD", "@") for target in targets):
        targets.append(branch(cwd))
    if MAIN & set(targets):
        return "Never push to main. Push a feature branch and open a draft pull request."
    return None


def check_gh(args: list[str]) -> str | None:
    if args[:2] == ["pr", "merge"]:
        return "Merging is the maintainer's decision."
    if args[:2] == ["pr", "create"] and not {"--draft", "-d", "--help"} & set(args):
        return "Open pull requests as drafts: add --draft."
    if args[:1] == ["api"] and any(re.search(r"/pulls/\d+/merge$|/merges$", a) for a in args):
        return "Merging is the maintainer's decision."
    return None


def check_private_files(words: list[str]) -> str | None:
    if words[0] in NAMES_ONLY or (words[0] == "git" and len(words) > 1 and words[1] in GIT_NAMES_ONLY):
        # Only a redirect can write to the file here.
        words = [words[i + 1] for i, w in enumerate(words[:-1]) if set(w) <= {">", "&"} and ">" in w]
    for word in words:
        if PRIVATE_FILE.search(word) and not ALLOWED.search(word):
            # Never repeat the command: it could contain a password.
            return "Environment files and keys are private. Use .env.example, and tell the user what to set."
    return None


def check(command: str, cwd: str, branch: Callable[[str], str] = current_branch) -> str | None:
    """Return the reason to block this command, or None to allow it."""
    for words in split(command):
        while words and (re.match(r"^\w+=", words[0]) or words[0] in ("sudo", "env", "command", "time", "!")):
            words = words[1:]
        if not words:
            continue
        reason = check_private_files(words)
        program, args = os.path.basename(words[0]), words[1:]
        if program == "cd" and args:
            cwd = os.path.join(cwd, args[0])
        elif program == "git":
            reason = reason or check_git(args, cwd, branch)
        elif program == "gh":
            reason = reason or check_gh(args)
        elif program == "vercel" and (not args or args[0] in ("deploy", "promote", "rollback") or args[0].startswith("-")):
            if not {"--version", "--help", "-v", "-h"} & set(args):
                reason = reason or "Deployments are the maintainer's decision."
        if reason:
            return reason
    return None


def main() -> int:
    try:
        event = json.load(sys.stdin)
        command = event["tool_input"]["command"]
        cwd = event.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or "."
        reason = check(command, cwd)
    except (ValueError, OSError, KeyError, TypeError, AttributeError, subprocess.SubprocessError):
        return 0
    if reason:
        print(f"Blocked command: {reason}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
