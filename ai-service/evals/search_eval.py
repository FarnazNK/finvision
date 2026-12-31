"""Scores the agent's paper search. No model and no network: python -m evals.search_eval

found     the right paper is in the results
first     the right paper is the first result
MRR       1 when it is first, 1/2 when second, and so on, averaged
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from app.way_out import search

CASES = json.loads((Path(__file__).parent / "search_cases.json").read_text(encoding="utf-8"))
# Lowest acceptable scores. Raise them when the search improves; never lower them to pass.
GATE = {"tuning": {"found": 1.0, "mrr": 0.9}, "holdout": {"found": 0.8, "mrr": 0.7}}


def score(cases: list[dict]) -> dict:
    ranks, misses, wrong = [], [], []
    for case in cases:
        ids = [hit["id"] for hit in search(case["q"])]
        if case["best"] == "none":
            if ids:
                wrong.append(case["q"])
            continue
        rank = ids.index(case["best"]) + 1 if case["best"] in ids else 0
        ranks.append(rank)
        if rank != 1:
            misses.append(f"{case['q']} (rank {rank or 'none'})")
    count = len(ranks)
    return {"questions": count, "found": sum(rank > 0 for rank in ranks) / count, "first": ranks.count(1) / count,
            "mrr": sum(1 / rank for rank in ranks if rank) / count, "not_first": misses, "found_for_uncovered": wrong}


def main() -> int:
    passed = True
    for name in ("tuning", "holdout"):
        result = score(CASES[name])
        passed &= all(result[key] >= least for key, least in GATE[name].items())
        print(f"{name}: found {result['found']:.0%}, first {result['first']:.0%}, MRR {result['mrr']:.2f} ({result['questions']} questions)")
        print(f"  not first: {'; '.join(result['not_first']) or 'none'}")
        print(f"  results for a question no paper covers: {'; '.join(result['found_for_uncovered']) or 'none'}")
    print("PASS" if passed else "FAIL")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
