"""Only the shared instructions are marked for caching, never customer content."""
import json
from types import SimpleNamespace

import pytest
from prometheus_client import REGISTRY

from app import llm
from app.mcp_server import SAMPLE_PORTFOLIO, PortfolioInput
from fakes import ScriptedClient, text, tool_calls

SNAP = PortfolioInput.model_validate(SAMPLE_PORTFOLIO).to_snapshot()
OTHER = SNAP.model_copy(update={"holdings": SNAP.holdings[:1], "transactions": []})


def requests_for(question, snapshot):
    client = ScriptedClient(tool_calls("get_portfolio_summary"), text("Done."), text("Done."))
    llm.generate_insight(question, snapshot, client=client)
    assert len(client.requests) >= 2
    return client.requests


def prefix(request) -> str:
    return json.dumps([request["tools"], request["system"]])


@pytest.mark.parametrize("mode", ["masked", "full"])
def test_prefix_is_identical_across_calls_questions_and_customers(monkeypatch, mode):
    monkeypatch.setenv("FINVISION_MODEL_DATA", mode)
    sent = [*requests_for("How is my portfolio doing overall?", SNAP),
            *requests_for("What is my account worth, about 98765?", OTHER)]
    assert len({prefix(request) for request in sent}) == 1


@pytest.mark.parametrize("mode", ["masked", "full"])
def test_only_the_static_prefix_is_marked(monkeypatch, mode):
    monkeypatch.setenv("FINVISION_MODEL_DATA", mode)
    for request in requests_for("How is my portfolio doing overall?", SNAP):
        assert [block["cache_control"] for block in request["system"]] == [{"type": "ephemeral"}]
        assert "cache_control" not in request  # would also cache the conversation
        assert "cache_control" not in json.dumps(request["messages"], default=str)
        for holding in SNAP.holdings:
            assert holding.name not in prefix(request)


def _count(label):
    return REGISTRY.get_sample_value("finvision_model_input_tokens_total", {"cache": label}) or 0


def test_cache_usage_is_counted_and_missing_usage_is_ignored():
    before = {label: _count(label) for label in ("read", "write", "none")}
    llm._record_cache_usage(SimpleNamespace(usage=SimpleNamespace(
        cache_read_input_tokens=900, cache_creation_input_tokens=0, input_tokens=120)))
    llm._record_cache_usage(SimpleNamespace())
    assert {k: _count(k) - v for k, v in before.items()} == {"read": 900, "write": 0, "none": 120}
