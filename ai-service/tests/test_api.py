from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

PAYLOAD = {
    "question": "How is my portfolio doing?",
    "portfolio": {
        "holdings": [{
            "id": "h1", "symbol": "AAA", "name": "A", "assetClass": "equity",
            "quantity": 10, "costBasis": 100, "price": 150,
            "dayChangePct": 0.01, "currency": "USD"
        }],
        "transactions": [], "baseCurrency": "USD"
    },
}


def test_health():
    assert client.get("/health").json() == {"status": "ok"}


def test_insights_offline(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("FINVISION_API_KEY", "test-api-key")
    r = client.post(
        "/api/insights",
        json=PAYLOAD,
        headers={"Authorization": "Bearer test-api-key"},
    )
    assert r.status_code == 200
    body = r.json()
    assert "1,500" in body["answer"] or "1500" in body["answer"]
    assert body["model"] == "offline-fallback"


def test_recent_activity_full_timestamp_and_verification_failure(monkeypatch):
    from app import guardrails
    from app.llm import deterministic_answer
    from app.schemas import PortfolioSnapshot

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("FINVISION_API_KEY", "test-api-key")
    portfolio = {**PAYLOAD["portfolio"], "transactions": [{
        "id": "t_1", "date": "2026-12-11T15:42:39.231Z", "type": "deposit",
        "description": "Synthetic deposit", "amount": 1234.56,
        "currency": "USD", "status": "settled",
    }]}
    response = client.post("/api/insights",
        json={"question": "Summarize my recent activity.", "portfolio": portfolio},
        headers={"Authorization": "Bearer test-api-key"})
    assert response.status_code == 200
    body = response.json()
    assert "2026-12-11" in body["answer"] and "1,234.56" in body["answer"]
    assert "39.231" not in body["answer"]
    assert any(c["kind"] == "figure" for c in body["citations"])
    monkeypatch.setattr(guardrails, "verify_numbers",
                        lambda *args, **kwargs: guardrails.Verification(unsupported=["1234.56"]))
    rejected = deterministic_answer("Summarize my recent activity.",
        PortfolioSnapshot.model_validate(portfolio), guardrail=None)
    assert rejected.guardrail == "refused:unverified_numbers"
    assert not rejected.citations and "1234" not in rejected.answer
