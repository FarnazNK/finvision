"""Currency risk explanation: mocked Workers AI only, no quota consumed."""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import cloudflare_ai
from app.currency_risk_agent import explain_currency_risk
from app.market_quant import fx_basket_risk, fx_loss_check
from tests.test_market_quant import dataset

REPORT = {"risk": {"assets": {
    "USD/CAD": {"maxDrawdown": -0.0333005}, "EUR/CAD": {"maxDrawdown": -0.0584192},
    "GBP/CAD": {"maxDrawdown": -0.0358289}}}}
CHECK = fx_loss_check(REPORT, 5000, 200)
# Placeholders by order: F1 amount, F2 limit, then drop/loss for euro, pound, US dollar.
GOOD = ("The euro would have cost you {{F4}}, above your limit. "
        "The British pound would have cost you {{F6}}, within your limit. "
        "The US dollar would have cost you {{F8}}, within your limit.")


@pytest.fixture
def cloudflare(monkeypatch):
    monkeypatch.setenv("FINVISION_LLM_PROVIDER", "cloudflare")
    monkeypatch.setenv("CLOUDFLARE_FREE_ONLY", "true")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "a" * 32)
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "test-token")
    sent = []

    def reply(text, status=200):
        def handle(request):
            sent.append(json.loads(request.content))
            return httpx.Response(status, json={"choices": [
                {"finish_reason": "stop", "message": {"content": text}}]})
        original = httpx.Client
        monkeypatch.setattr(cloudflare_ai.httpx, "Client",
                            lambda **kw: original(transport=httpx.MockTransport(handle), **kw))
        return sent
    return reply


def test_loss_check_scales_and_ranks():
    assert [r["symbol"] for r in CHECK["currencies"]] == ["EUR", "GBP", "USD"]
    assert CHECK["currencies"][0]["loss"] == pytest.approx(292.096)
    assert [r["aboveLimit"] for r in CHECK["currencies"]] == [True, False, False]


def test_accepted_explanation_uses_real_values_and_one_call(cloudflare):
    sent = cloudflare(GOOD)
    result = explain_currency_risk(CHECK)
    assert result.guardrail is None and result.model.startswith("cloudflare:")
    assert "euro would have cost you 292.10 CAD, above your limit" in result.answer
    assert len(sent) == 1


def test_no_amount_limit_or_result_figure_reaches_the_model(cloudflare):
    sent = cloudflare(GOOD)
    explain_currency_risk(fx_loss_check(REPORT, 98765, 4321))
    user = sent[0]["messages"][1]["content"]
    for figure in ("98765", "98,765", "4321", "4,321", "5.84", "0.058", "5769"):
        assert figure not in user
    assert "{{F1}}" in user


@pytest.mark.parametrize("draft", [
    GOOD.replace("{{F4}}", "$999"),                                 # invented figure
    GOOD.replace("{{F4}}", "{{F8}}"),                               # another currency's figure
    GOOD.replace("above your limit", "within your limit"),          # reversed result
    GOOD.replace("{{F8}}, within", "{{F8}}, above"),                # reversed result
    GOOD.replace("above your limit", "which did not exceed your limit"),
    "The US dollar would have cost you {{F8}}, within your limit.",  # omits the euro
    "The euro and the US dollar were above your limit; the euro cost {{F4}}.",
    GOOD + " The euro will recover.",
    GOOD + " You should avoid the euro.",
])
def test_misleading_drafts_are_replaced(cloudflare, draft):
    cloudflare(draft)
    result = explain_currency_risk(CHECK)
    assert result.model == "deterministic"
    assert result.guardrail in ("fallback:unverified_numbers", "fallback:advice_in_output")
    assert "euro's biggest drop (5.84%) would have cost 292.10 CAD, above your limit" in result.answer


@pytest.mark.parametrize("draft", [
    GOOD.replace("{{F4}}, above your limit", "{{F4}}, which exceeds your limit of {{F2}}"),
    "The euro cost {{F4}}, above your limit. The British pound and the US dollar were both within your limit.",
    GOOD.replace("{{F8}}, within your limit", "{{F8}}, which did not exceed your limit"),
])
def test_correct_rewordings_are_accepted(cloudflare, draft):
    cloudflare(draft)
    assert explain_currency_risk(CHECK).guardrail is None


def test_provider_failure_and_offline_mode_fall_back(cloudflare, monkeypatch):
    cloudflare("", status=503)
    assert explain_currency_risk(CHECK).guardrail == "fallback:api_error"
    monkeypatch.delenv("FINVISION_LLM_PROVIDER")
    assert explain_currency_risk(CHECK).guardrail == "fallback:offline"


@pytest.mark.parametrize("amount,limit", [(1, 0), (1e9, 1e9), (0.99 + 0.02, 0.01), (333.33, 12.5)])
def test_deterministic_answer_verifies_at_the_edges(amount, limit):
    explain_currency_risk(fx_loss_check(REPORT, amount, limit))


def test_endpoint(monkeypatch):
    monkeypatch.setattr(main, "_quant_dataset", lambda series, days: dataset(series))
    client = TestClient(main.app)
    body = client.post("/api/insights/currency-risk", json={"amount": 5000, "limit": 200, "days": 90}).json()
    drop = abs(fx_basket_risk(90, lambda s, d: dataset(s))["risk"]["assets"]["EUR/CAD"]["maxDrawdown"])
    assert f"{5000 * drop:,.2f} CAD" in body["answer"]
    assert body["execution"]["route"] == "published_market"
    for bad in ({"amount": 0, "limit": 1}, {"amount": 5, "limit": -1}, {"amount": 5, "limit": 1, "days": 7}):
        assert client.post("/api/insights/currency-risk", json=bad).status_code == 422
