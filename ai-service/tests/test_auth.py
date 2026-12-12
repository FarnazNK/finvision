from fastapi.testclient import TestClient
from uuid import uuid4

from app.main import app

client = TestClient(app)


def test_register_login_and_user_scoped_holdings():
    email = f"owner-{uuid4().hex}@example.com"
    password = "correct horse battery staple"
    registered = client.post(
        "/api/auth/register",
        json={"email": email, "password": password},
    )
    assert registered.status_code == 201
    token = registered.json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}

    created = client.post(
        "/api/portfolio/holdings",
        headers=headers,
        json={
            "symbol": "AAPL",
            "name": "Apple",
            "assetClass": "equity",
            "quantity": 2,
            "costBasis": 300,
        },
    )
    assert created.status_code == 201
    assert created.json()["symbol"] == "AAPL"

    listed = client.get("/api/portfolio/holdings", headers=headers)
    assert listed.status_code == 200
    assert [item["symbol"] for item in listed.json()] == ["AAPL"]

    logged_in = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert logged_in.status_code == 200


def test_portfolio_requires_bearer_token():
    response = client.get("/api/portfolio/holdings")
    assert response.status_code == 401


def test_blank_holding_rejected_before_persistence():
    email = f"blank-{uuid4().hex}@example.com"
    registered = client.post("/api/auth/register",
        json={"email": email, "password": "correct horse battery staple"})
    assert registered.status_code == 201
    headers = {"Authorization": "Bearer " + registered.json()["accessToken"]}
    holding = {"symbol": "AAA", "name": "   ", "quantity": 1, "costBasis": 10}
    assert client.post("/api/portfolio/holdings", headers=headers, json=holding).status_code == 422
    listed = client.get("/api/portfolio/holdings", headers=headers)
    assert listed.status_code == 200 and listed.json() == []
    holding["name"] = "  Synthetic asset  "
    created = client.post("/api/portfolio/holdings", headers=headers, json=holding)
    assert created.status_code == 201 and created.json()["name"] == "Synthetic asset"


def test_invalid_registration_and_password_redaction():
    for route in ("/api/auth/register", "/api/auth/login"):
        response = client.post(route, json={"email": "synthetic@example.com", "password": "short-secret"})
        assert response.status_code == 422
        assert "short-secret" not in response.text
        assert all("input" not in e for e in response.json()["detail"])
    response = client.post("/api/auth/register", json={"email": "notanemail",
                          "password": "correct horse battery staple"})
    assert response.status_code == 422


def test_new_holding_symbol_and_currency_validation():
    from app.schemas import ValidatedHoldingCreate
    from pydantic import ValidationError
    import pytest
    base = {"symbol": "AAA", "name": "Synthetic asset", "quantity": 1, "costBasis": 10}
    for invalid in ({"symbol": "<script>"}, {"currency": "ZZZ"}):
        with pytest.raises(ValidationError):
            ValidatedHoldingCreate.model_validate({**base, **invalid})
