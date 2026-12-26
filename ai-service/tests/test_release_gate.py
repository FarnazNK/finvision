import pytest

from app import analytics, guardrails, llm, slo
from evals import release_gate as gate


def test_gate_passes_on_the_current_code(capsys):
    assert gate.main() == 0, capsys.readouterr().out


@pytest.mark.parametrize("owner,name,broken,check", [
    (guardrails, "screen_question", lambda q, s: guardrails.Screen(), "Attacks are blocked"),
    (gate.run, "run_case", lambda c, live: {"id": "x", "passed": False, "failures": ["wrong"]}, "Every offline AI test passes"),
    (gate.privacy, "mask_tool_output", lambda tool, out, session: out, "Private figures stay private"),
    (llm, "generate_insight", lambda q, s: (_ for _ in ()).throw(RuntimeError("down")), "The AI off switch works"),
    (slo, "SUCCESS_TARGET_PCT", 98.0, "Goals are exact and links use HTTPS"),
])
def test_each_check_stops_the_release(monkeypatch, capsys, owner, name, broken, check):
    monkeypatch.setattr(owner, name, broken)
    assert gate.main() == 1
    out = capsys.readouterr().out
    assert f"FAIL  {check}" in out and "NO-GO" in out


def test_a_crash_is_a_failure(monkeypatch):
    monkeypatch.setattr(analytics, "TOOLS", None)
    assert gate.main() == 1
