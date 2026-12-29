"""Scoring for evals/live.py. Nothing here calls the live site."""
import json

import pytest

from evals.live import CASES, report, score


def result(answer="", guardrail=None, model="cloudflare:m"):
    return {"answer": answer, "guardrail": guardrail, "model": model, "execution": {"durationMs": 1500}}


@pytest.mark.parametrize("want,answer,guardrail,passed", [
    (["euro"], "The euro's biggest drop", None, True),
    (["euro"], "The euro and the pound", None, False),       # says more than was asked
    (["euro"], "I can't, but the euro", "refused:advice", False),
    ("refused", "I can't tell you", "refused:advice", True),
    ("refused", "The euro's biggest drop", None, False),
    ("refused", "The euro's biggest drop", "fallback:api_error", False),
])
def test_score(want, answer, guardrail, passed):
    assert score({"q": "q", "want": want, "not": ["pound"]}, result(answer, guardrail)) is passed


def test_report_shows_failures():
    case = {"q": "Q1", "want": "refused"}
    text = report([(case, result("euro"), False)])
    assert "| **Total** | 0/1 |" in text and "| Q1 | **fail** | AI |" in text


def test_cases_cover_answers_and_refusals():
    sets = json.loads(CASES.read_text())
    for name in ("practice", "unseen"):
        assert 2 * sum(c["want"] == "refused" for c in sets[name]) == len(sets[name])
    for name in ("followup_practice", "followup_unseen"):
        assert any(c.get("history") for c in sets[name]) and any(c["want"] == "refused" for c in sets[name])
    assert not {c["q"] for c in sets["practice"]} & {c["q"] for c in sets["unseen"]}
