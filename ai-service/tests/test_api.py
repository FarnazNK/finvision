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


def test_version_reports_the_release_commit(monkeypatch):
    monkeypatch.delenv("FINVISION_COMMIT", raising=False)
    monkeypatch.delenv("RENDER_GIT_COMMIT", raising=False)
    monkeypatch.delenv("VERCEL_GIT_COMMIT_SHA", raising=False)
    assert client.get("/version").json() == {"commit": "unknown"}
    monkeypatch.setenv("VERCEL_GIT_COMMIT_SHA", "abc1234def")
    assert client.get("/version").json() == {"commit": "abc1234def"}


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
    assert "Answer computed directly by FinVision\'s analytics tools." in body["answer"]
    assert "ANTHROPIC_API_KEY" not in body["answer"]


def test_removed_features_are_gone_and_the_service_key_still_works(monkeypatch):
    for path in ("/api/auth/login", "/api/billing/webhook", "/api/portfolio/holdings", "/api/research", "/api/graphql",
                 "/api/agentcore/portfolio/ask", "/api/insights/account"):
        assert client.post(path, json={}).status_code == 404, path
    monkeypatch.delenv("FINVISION_API_KEY", raising=False)
    for headers in ({}, {"Authorization": "Bearer "}, {"Authorization": "Bearer anything"}):
        assert client.get("/metrics", headers=headers).status_code == 401
    monkeypatch.setenv("FINVISION_API_KEY", "test-key")
    assert client.get("/metrics", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/metrics", headers={"Authorization": "Bearer test-key"}).status_code == 200


def test_bond_questions_are_declined():
    from app.currency_risk_agent import read_question
    assert read_question("What is the 5-year bond yield?", 5000, 200, 365) == "off_topic"
