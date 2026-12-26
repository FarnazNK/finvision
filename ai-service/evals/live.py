"""Ask the live site real questions and score the answers.

    python -m evals.live unseen team_unseen     # from ai-service; about 60 AI calls

team_ sets cover follow-up questions and the agent team.

It calls the public API like a visitor would, so it needs no key. Failures are
printed, not hidden. Exits with an error below PASS_RATE so a weekly run is noticed.
"""
from __future__ import annotations

import json
import os
import statistics
import sys
import time
from pathlib import Path

import httpx

URL = os.getenv("FINVISION_API_URL", "https://finvision-api.vercel.app").rstrip("/") + "/api/insights/currency-risk"
CASES = Path(__file__).with_name("live_cases.json")
PASS_RATE = 0.8
PAUSE_SECONDS = 3  # stays under the site's 30 requests a minute


def score(case: dict, result: dict) -> bool:
    refused = str(result.get("guardrail") or "").startswith("refused:")
    if case["want"] == "refused":
        return refused
    answer = result["answer"].lower()
    return (not refused and all(text.lower() in answer for text in case["want"])
            and not any(text.lower() in answer for text in case.get("not", [])))


def how(result: dict) -> str:
    if result["model"].startswith("cloudflare:"):
        return "AI"
    guardrail = str(result.get("guardrail") or "")
    if guardrail.startswith("fallback:"):
        return "code, " + guardrail.split(":", 1)[1].replace("_", " ")
    return "refused" if guardrail else "code"


def report(rows: list[tuple[dict, dict, bool]]) -> str:
    def line(name, group):
        return f"| {name} | {sum(ok for *_, ok in group)}/{len(group)} |"
    answers = [r for r in rows if r[0]["want"] != "refused"]
    refusals = [r for r in rows if r[0]["want"] == "refused"]
    took = [r[1]["execution"]["durationMs"] for r in rows if r[1]["model"].startswith("cloudflare:")]
    out = ["| Check | Passed |", "| --- | --- |", line("Answers with the right facts", answers),
           line("Declines advice, forecasts, causes and tricks", refusals), line("**Total**", rows), "",
           f"Answered by AI: {len(took)}. Median time for those: "
           + (f"{statistics.median(took) / 1000:.1f} s." if took else "none."), "",
           "| Question | Result | Answered by |", "| --- | --- | --- |"]
    out += [f"| {' → '.join([*case.get('history', []), case['q']])} | {'pass' if ok else '**fail**'} | {how(result)} |" for case, result, ok in rows]
    return "\n".join(out)


def main(*names: str) -> int:
    rows = []
    with httpx.Client(timeout=60) as client:
        cases = json.loads(CASES.read_text())
        for case in [case for name in names or ("unseen",) for case in cases[name]]:
            response = client.post(URL, json={
                "question": case["q"], "history": case.get("history", []), "amount": 5000, "limit": 200})
            response.raise_for_status()
            result = response.json()
            rows.append((case, result, score(case, result)))
            time.sleep(PAUSE_SECONDS)
    print(report(rows))
    return 0 if sum(ok for *_, ok in rows) >= PASS_RATE * len(rows) else 1


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
