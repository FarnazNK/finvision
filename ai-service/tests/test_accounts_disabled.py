"""With accounts off (the default), nobody can sign up, sign in or use an old session."""
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security import create_access_token

client = TestClient(app)


@pytest.mark.parametrize("value", [None, "", "false", "1"])
def test_accounts_are_closed_unless_explicitly_enabled(monkeypatch, value):
    account = {"email": f"{uuid4().hex}@example.com", "password": "correct horse battery"}
    token = client.post("/api/auth/register", json=account).json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/portfolio/holdings", headers=headers).status_code == 200

    if value is None:
        monkeypatch.delenv("FINVISION_ENABLE_ACCOUNTS")
    else:
        monkeypatch.setenv("FINVISION_ENABLE_ACCOUNTS", value)
    for path in ("register", "login"):
        assert client.post(f"/api/auth/{path}", json=account).status_code == 404
    for path in ("/api/auth/me", "/api/portfolio/holdings", "/api/billing/status"):
        assert client.get(path, headers=headers).status_code == 401
    assert client.post("/api/insights", headers=headers, json={
        "question": "How is my portfolio?", "portfolio": {"holdings": [], "transactions": []}}).status_code == 401


def test_service_key_still_works_when_accounts_are_off(monkeypatch):
    monkeypatch.delenv("FINVISION_ENABLE_ACCOUNTS")
    monkeypatch.setenv("FINVISION_API_KEY", "service-key")
    body = {"question": "How is my portfolio?", "portfolio": {"holdings": [], "transactions": []}}
    assert client.post("/api/insights", headers={"Authorization": "Bearer service-key"}, json=body).status_code == 200
    assert client.post("/api/insights", headers={"Authorization": f"Bearer {create_access_token(1)}"}, json=body).status_code == 401
