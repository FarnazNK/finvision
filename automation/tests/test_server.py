import pytest
from fastapi.testclient import TestClient

from automation.cash_flow import RatesUnavailable
from automation.server import create_app
from automation.store import ReviewStore
from automation.tests.test_agent import AT_RISK, plan

KEY = "k" * 40


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("AUTOMATION_API_KEY", KEY)
    monkeypatch.setenv("AUTOMATION_OWNER", "Farnaz")
    monkeypatch.delenv("AUTOMATION_MODEL_PROVIDER", raising=False)
    app = create_app(load_rates=lambda request: {}, store=ReviewStore(str(tmp_path / "a.db")))
    return TestClient(app, headers={"Authorization": f"Bearer {KEY}"})


def body(request=AT_RISK):
    return request.model_dump(mode="json")


def test_refuses_to_start_unsafely(monkeypatch):
    monkeypatch.setenv("AUTOMATION_OWNER", "Farnaz")
    monkeypatch.setenv("AUTOMATION_API_KEY", "short")
    with pytest.raises(RuntimeError, match="KEY"):
        create_app()
    monkeypatch.setenv("AUTOMATION_API_KEY", KEY)
    monkeypatch.delenv("AUTOMATION_OWNER")
    with pytest.raises(RuntimeError, match="OWNER"):
        create_app()


def test_every_review_route_needs_the_key(client):
    for method, path in (("post", "/reviews"), ("post", "/reviews/x/decision"), ("post", "/reviews/x/delivered"),
                         ("get", "/reviews/x/history")):
        assert client.request(method, path, headers={"Authorization": "Bearer no"}).status_code == 401


def test_approve_then_deliver_once(client):
    first = client.post("/reviews", json=body()).json()
    assert (first["status"], first["owner"]) == ("pending", "Farnaz")
    assert client.post("/reviews", json=body()).json() == first
    path = f"/reviews/{first['reviewId']}"
    # Nothing can be delivered before a person approves.
    assert client.post(path + "/delivered", json={"itemId": "1"}).json()["changed"] is False
    yes, no = ({"approved": a, "channel": "slack"} for a in (True, False))
    assert client.post(path + "/decision", json=yes).json()["changed"] is True
    late = client.post(path + "/decision", json=no).json()
    assert (late["changed"], late["status"]) == (False, "approved")
    assert client.post(path + "/delivered", json={"itemId": "77"}).json()["status"] == "delivered"
    assert client.post(path + "/delivered", json={"itemId": "78"}).json()["changed"] is False
    assert [e["event"] for e in client.get(path + "/history").json()["events"]] == ["created", "approved", "delivered"]


def test_nothing_to_approve(client):
    fine = plan("900", ("A", "bill", "10", "CAD", "2026-12-15"))
    assert client.post("/reviews", json=body(fine)).json()["status"] == "no_action"


def test_errors_do_not_echo_invoice_values(client):
    bad = body()
    bad["invoices"][0]["amount"] = "SECRET-4242"
    response = client.post("/reviews", json=bad)
    assert response.status_code == 422 and "4242" not in response.text


def test_missing_rates_save_nothing(tmp_path, monkeypatch, client):
    def down(_):
        raise RatesUnavailable("Recent USD rates are unavailable")
    store = ReviewStore(str(tmp_path / "b.db"))
    down_client = TestClient(create_app(load_rates=down, store=store), headers={"Authorization": f"Bearer {KEY}"})
    assert down_client.post("/reviews", json=body()).status_code == 503
