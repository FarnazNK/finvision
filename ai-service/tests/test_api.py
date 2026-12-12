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


def test_invalid_snapshot_values_are_rejected_without_echo(monkeypatch):
    import json
    monkeypatch.setenv("FINVISION_API_KEY", "test-api-key")
    headers = {"Authorization": "Bearer test-api-key", "Content-Type": "application/json"}
    for field, value in [("price", -100), ("price", float("nan")), ("quantity", float("inf")),
                         ("symbol", "<script>"), ("currency", "ZZZ")]:
        holding = {**PAYLOAD["portfolio"]["holdings"][0], field: value}
        payload = {**PAYLOAD, "portfolio": {**PAYLOAD["portfolio"], "holdings": [holding]}}
        r = client.post("/api/insights", content=json.dumps(payload), headers=headers)
        assert r.status_code == 422
        assert all("input" not in e for e in r.json()["detail"])


def test_snapshot_count_and_body_limits():
    holding = PAYLOAD["portfolio"]["holdings"][0]
    body = {**PAYLOAD, "portfolio": {**PAYLOAD["portfolio"], "holdings": [holding]*501}}
    assert client.post("/api/insights", json=body).status_code == 422
    assert client.post("/api/insights", content=b"x"*1_000_001,
                       headers={"Content-Type": "application/json"}).status_code == 413


def test_metrics_routes_are_distinct_and_protected(monkeypatch):
    monkeypatch.setenv("FINVISION_API_KEY", "synthetic-metrics-key")
    headers = {"Authorization": "Bearer synthetic-metrics-key"}
    for path in ("/metrics", "/metrics/prometheus"):
        assert client.get(path).status_code == 401
        assert sum(getattr(route, "path", None) == path for route in app.routes) == 1
    assert "requests_total" in client.get("/metrics", headers=headers).json()
    response = client.get("/metrics/prometheus", headers=headers)
    assert response.status_code == 200
    assert "text/plain" in response.headers["content-type"]
    assert "finvision_http_requests_total" in response.text
