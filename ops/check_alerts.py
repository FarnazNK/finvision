"""Hourly check of the live site. Opens one GitHub issue when something is wrong, closes it when fixed.

Standard library and the gh command only. The issue is assigned to the on-call person,
so GitHub emails them. Text comes from this file and FinVision's own goals, never from visitors.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request

API = "https://finvision-api.vercel.app"
SITE = "https://farnaznk.github.io/finvision/"
RUNBOOK = "https://github.com/FarnazNK/finvision/blob/main/docs/on-call.md"
ON_CALL = "FarnazNK"
TITLE = "Alert: FinVision needs attention"


def get(url: str) -> bytes:
    if not url.startswith("https://"):
        raise ValueError("Only HTTPS addresses are allowed")
    with urllib.request.urlopen(url, timeout=20) as response:  # noqa: S310  # nosec B310
        return response.read()


def up(url: str, tries: int = 3, wait: float = 20) -> bool:
    """Several tries, so one lost packet does not wake anyone."""
    for attempt in range(tries):
        try:
            get(url)
            return True
        except OSError:
            if attempt + 1 < tries:
                time.sleep(wait)
    return False


def problems(site_up: bool, api_up: bool, goals: list[dict] | None, ai_test: str | None) -> dict[str, str]:
    """Runbook section -> what is wrong now."""
    found = {}
    if not site_up:
        found["website-down"] = "The website does not load."
    if not api_up:
        found["server-down"] = "The server does not answer."
    elif goals is None:
        found["goals-unavailable"] = "The server answers, but its goals cannot be read."
    names = {"success": "errors", "speed": "slow", "data_age": "old-rates"}
    for goal in goals or []:
        if goal["status"] == "missed" and goal["key"] in names:
            found[names[goal["key"]]] = f"{goal['name']}: {goal['now']} (goal: {goal['target']})."
    if ai_test == "failure":
        found["ai-test"] = "The weekly test of the live AI failed or scored below 80%."
    return found


def body(found: dict[str, str]) -> str:
    lines = [f"- {text} [What to do]({RUNBOOK}#{section})" for section, text in sorted(found.items())]
    return "\n".join(["The hourly check found:", "", *lines, "",
                      "This issue closes by itself when the check passes again.", "", f"<!-- {','.join(sorted(found))} -->"])


def current(issues: list[dict]) -> dict | None:
    """The open alert this job created. Anyone can open an issue with the same title, so the author counts."""
    ours = [i for i in issues if i["title"] == TITLE and i["user"]["login"] == "github-actions[bot]"]
    return min(ours, key=lambda i: i["number"]) if ours else None


def plan(found: dict[str, str], issue: dict | None) -> str:
    """open, update, close or nothing. An unchanged problem stays quiet."""
    if not issue:
        return "open" if found else "nothing"
    if not found:
        return "close"
    return "nothing" if f"<!-- {','.join(sorted(found))} -->" in issue["body"] else "update"


def gh(*args: str) -> str:
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout


def main() -> int:
    repo = os.environ["GITHUB_REPOSITORY"]
    api_up = up(f"{API}/health")
    goals = None
    if api_up:
        try:
            goals = json.loads(get(f"{API}/api/system/slo"))["goals"]
        except (OSError, ValueError, KeyError):
            pass
    runs = json.loads(gh("api", f"repos/{repo}/actions/workflows/live-ai-scores.yml/runs?status=completed&per_page=1"))
    found = problems(up(SITE), api_up, goals, next((r["conclusion"] for r in runs["workflow_runs"]), None))
    # Listed directly: GitHub's search can miss an issue opened minutes ago, which would open it twice.
    issue = current(json.loads(gh("api", f"repos/{repo}/issues?state=open&per_page=100&sort=created&direction=desc")))
    step = plan(found, issue)
    print(step, json.dumps(found, indent=2))
    if step == "open":
        gh("issue", "create", "--repo", repo, "--title", TITLE, "--body", body(found), "--assignee", ON_CALL)
    elif step == "update":
        gh("issue", "edit", str(issue["number"]), "--repo", repo, "--body", body(found))
        gh("issue", "comment", str(issue["number"]), "--repo", repo, "--body", "The problems changed. See the updated list above.")
    elif step == "close":
        gh("issue", "close", str(issue["number"]), "--repo", repo, "--comment", "The hourly check passes again.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
