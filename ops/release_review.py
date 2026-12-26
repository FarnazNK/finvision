"""Check that a pull request answers the release review for the risk its files carry.

It checks that the review was written, not that it is right: that is the owner's job.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys

LEVELS = ("low", "medium", "high")
QUESTIONS = ("AI", "Privacy", "Security", "Architecture", "Undo")
MIN_ANSWER = 8  # characters; stops "ok" and "n/a"
HIGH = re.compile(
    r"^ai-service/app/(currency_risk_agent|risk_team|cloudflare_ai|llm|guardrails|privacy|rag|usage_limits|circuit_breaker"
    r"|billing|auth\w*|persistence|market_archive|request_telemetry|mcp_server)\.py$"
    r"|^\.github/workflows/|^ops/release_review\.py$|^ai-service/evals/release_gate\.py$|^aws_agentcore/|^k8s/|^vercel\.json$|^ai-service/vercel\.json$"
    r"|(^|/)(Dockerfile[^/]*|docker-compose\.yml|requirements[^/]*\.txt|package(-lock)?\.json)$")
LOW = re.compile(r"\.(md|png|svg)$|(^|/)tests?/|\.test\.tsx?$|(^|/)test_\w+\.py$|^ai-service/evals/")


def risk(files: list[str]) -> str:
    """The highest risk of any file. Unknown files count as medium."""
    if any(HIGH.search(f) for f in files):
        return "high"
    return "low" if files and all(LOW.search(f) for f in files) else "medium"


def answers(body: str) -> dict[str, str]:
    text = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    return {m[1].lower(): m[2].strip() for m in re.finditer(r"^[ \t]*(?:-[ \t]*)?(\w+):[ \t]*(.*)$", text, re.M)}


def missing(body: str, files: list[str]) -> list[str]:
    found, needed = answers(body or ""), risk(files)
    stated = found.get("risk", "").lower()
    if stated not in LEVELS:
        return [f"Add a line such as 'Risk: {needed}'."]
    problems = []
    if LEVELS.index(stated) < LEVELS.index(needed):
        problems.append(f"The files changed make this '{needed}' risk, but it says '{stated}'.")
    level = max(stated, needed, key=LEVELS.index)
    if level != "low":
        questions = QUESTIONS + (("Tested",) if level == "high" else ())
        problems += [f"Answer '{q}:' in a few words." for q in questions if len(found.get(q.lower(), "")) < MIN_ANSWER]
    return problems


def main() -> int:
    with open(os.environ["GITHUB_EVENT_PATH"], encoding="utf-8") as handle:
        pull = json.load(handle)["pull_request"]
    if pull["user"]["login"] == "dependabot[bot]":
        print("Dependency update: covered by the tests and the dependency audit.")
        return 0
    listed = subprocess.run(
        ["gh", "api", "--paginate", f"repos/{os.environ['GITHUB_REPOSITORY']}/pulls/{pull['number']}/files",
         "--jq", ".[]|.filename,(.previous_filename//empty)"], check=True, capture_output=True, text=True).stdout
    files = listed.split("\n")[:-1]
    problems = missing(pull["body"], files)
    print(f"Risk from the files changed: {risk(files)}")
    print("\n".join(problems) if problems else "Release review complete.")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
