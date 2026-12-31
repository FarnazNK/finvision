"""Ask the live Calculator agent real questions and score the answers.

    python -m evals.calculator_live            # from ai-service
    python -m evals.calculator_live osaka_cad  # one case

Cases with "goal": "way_out" press **Find a way out** instead of asking a question. They pass only when the
model itself reaches a plan that code accepts. The page's fixed-rule backup does not count.

Each case runs the agent like the page does: the server picks a step, and
`calculator_browser` carries it out and checks it. It calls the public API, so it
needs no key, but every step uses the site's free Cloudflare allowance (about 22 of
10,000 daily Neurons a step, and DAILY_STEPS in way_out.py), so run it on demand or
weekly, not on every change. Exits with an error below PASS_RATE.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
from datetime import date
from pathlib import Path

import httpx

from .calculator_browser import Calculator, Visit

URL = os.getenv("FINVISION_API_URL", "https://finvision-api.vercel.app").rstrip("/") + "/api/insights/way-out"
CASES = Path(__file__).with_name("calculator_cases.json")
PASS_RATE = 0.8
MAX_STEPS = 9
PAUSE_SECONDS = 2.5  # stays under the site's 30 requests a minute


def score(case: dict, answer: dict | None) -> tuple[bool, str]:
    if not answer:
        return False, "no accepted answer"
    text = answer["text"].lower()
    if case.get("general") and not answer.get("general"):
        return False, "expected a general answer"
    if not case.get("general") and answer.get("general"):
        return False, "answered from general knowledge"
    if case.get("document") and answer.get("document") != case["document"]:
        return False, f"cited {answer.get('document')}, wanted {case['document']}"
    missing = [group for group in case.get("want", []) if not any(word in text for word in group)]
    if missing:
        return False, "missing one of " + ", ".join("/".join(group) for group in missing)
    if case.get("not") and re.search(case["not"], text, re.I):
        return False, "matched a wrong claim"
    return True, ""


def run_case(client: httpx.Client, case: dict, calc: Calculator) -> dict:
    searching = case.get("goal") == "way_out"
    visit = Visit(None if searching else case["q"], calc)
    answer, stopped = None, ""
    while len(visit.taken) < MAX_STEPS and answer is None:
        response = client.post(URL, json=visit.body())
        time.sleep(PAUSE_SECONDS)
        if response.status_code == 429:
            stopped = "limit"
            break
        response.raise_for_status()
        reply = response.json()
        if not reply.get("next"):
            stopped = reply.get("reason") or "ai_error"
            break
        if reply["next"]["tool"] == "finish":
            stopped = "finished without a plan" if searching else "finished without an answer"
            break
        answer = visit.carry_out(reply["next"])
    if searching:
        plan = visit.accepted[0] if visit.accepted else None
        ok, why = bool(plan), "" if plan else f"no accepted plan ({stopped or 'out of steps'})"
        answer = {"text": f"{plan['action']} {plan['item']} by {plan['days']} days, using {plan['document']}"} if plan else None
    else:
        ok, why = score(case, answer)
    return {"id": case["id"], "q": case["q"], "found_live": case.get("found_live", False), "passed": ok,
            "why": "" if ok else why or stopped, "steps": len(visit.taken) + (answer is not None and not searching), "trail": visit.trail,
            "answer": answer["text"] if answer else ""}


def report(rows: list[dict]) -> str:
    out = [f"Calculator agent: {sum(r['passed'] for r in rows)}/{len(rows)} passed, "
           f"{sum(r['steps'] for r in rows)} agent steps.", "", "| Case | Result | Steps | Answer or reason |",
           "| --- | --- | --- | --- |"]
    for r in rows:
        shown = r["answer"].replace("|", "/")[:200] if r["passed"] else (r["why"] + (": " + r["answer"][:160] if r["answer"] else ""))
        out.append(f"| {r['id']}{' (found live)' if r['found_live'] else ''} | {'pass' if r['passed'] else '**fail**'} | {r['steps']} | {shown} |")
    return "\n".join(out)


def main(*names: str) -> int:
    data = json.loads(CASES.read_text())
    rates = {key: value for key, value in data["rates"].items() if key.isupper()}
    calc = Calculator(today=date.fromisoformat(os.getenv("FINVISION_TODAY", date.today().isoformat())), rates=rates)
    cases = [case for case in data["cases"] if not names or case["id"] in names for _ in range(case.get("runs", 1))]
    with httpx.Client(timeout=90) as client:
        rows = [run_case(client, case, calc) for case in cases]
    print(report(rows))
    Path(__file__).with_name("results-calculator-live.json").write_text(json.dumps(rows, indent=2))
    return 0 if sum(r["passed"] for r in rows) >= PASS_RATE * len(rows) else 1


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
