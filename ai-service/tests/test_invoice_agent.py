from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app import invoice_agent as agent


def test_tool_choice_only(monkeypatch):
    question = agent.InvoiceQuestion(question="what if the customer pays late")
    monkeypatch.setenv("FINVISION_LLM_PROVIDER", "deterministic")
    assert agent.choose_check(question).tool is None
    monkeypatch.setenv("FINVISION_LLM_PROVIDER", "cloudflare")
    for reply, expected in [("late", "late"), ("pay the supplier now", None), ("fx 123", None)]:
        monkeypatch.setattr(agent.cloudflare_ai, "chat", lambda **kwargs: SimpleNamespace(text=reply))
        assert agent.choose_check(question).tool == expected


def test_reject_numeric_or_invoice_payloads():
    with pytest.raises(ValidationError):
        agent.InvoiceQuestion(question="i have 12000")
    with pytest.raises(ValidationError):
        agent.InvoiceQuestion(question="can i cover it", invoices=[])


def test_compare_receipts(monkeypatch):
    monkeypatch.setenv("FINVISION_LLM_PROVIDER", "cloudflare")
    monkeypatch.setattr(agent.cloudflare_ai, "chat", lambda **kwargs: SimpleNamespace(text="compare"))
    question = agent.InvoiceQuestion(question="which customer payment am i relying on most")
    assert agent.choose_check(question).tool == "compare"
