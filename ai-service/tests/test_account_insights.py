from uuid import uuid4
import time

from fastapi.testclient import TestClient
from app import main

client = TestClient(main.app)


def test_saved_account_isolation_and_verified_marks(monkeypatch):
    main._requests.clear()
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setattr(main, "billing_enabled", lambda: False)
    monkeypatch.setattr(main.market_client, "quote", lambda symbol: {
        "c": 150 if symbol == "AAA" else 999, "pc": 140, "t": int(time.time()),
    })
    def user(symbol, qty):
        token = client.post("/api/auth/register", json={
            "email": f"{uuid4().hex}@example.com", "password": "correct horse battery staple",
        }).json()["accessToken"]
        headers = {"Authorization": f"Bearer {token}"}
        response = client.post("/api/portfolio/holdings", headers=headers, json={
            "symbol": symbol, "name": symbol, "quantity": qty, "costBasis": 100,
        })
        assert response.status_code == 201
        return headers
    first = user("AAA", 10)
    user("BBB", 200)
    result = client.post("/api/insights/account", headers=first, json={
        "question": "How is my portfolio doing?", "portfolio": {"holdings": [{"price": 999999}]},
    })
    assert result.status_code == 200, result.text
    assert "1,500" in result.json()["answer"]
    assert "999999" not in result.json()["answer"]
    assert client.post("/api/insights/account", json={"question": "portfolio"}).status_code == 401
    monkeypatch.setattr(main.market_client, "quote", lambda symbol: {"c": 0, "pc": 140, "t": 0})
    stale = client.post("/api/insights/account", headers=first, json={"question": "portfolio"})
    assert stale.status_code == 200
    assert stale.json()["guardrail"] == "unavailable:market_prices"
    assert "1,000.00 USD" in stale.json()["answer"]  # cost, not a market value
    main._requests.clear()
