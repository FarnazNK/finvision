"""Use a private schema per test on a disposable local PostgreSQL server or SQLite."""
import os
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from app import ledger, main
from app.persistence import Base, UserRecord
from app.security import create_access_token

ROOT = "/api/ledger"
BILL = {"reference": "SUP-1", "currency": "CAD", "direction": "bill", "due": "2027-01-10", "amount_cents": 100000}


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setenv("FINVISION_ENABLE_LEDGER", "true")
    monkeypatch.setattr(main, "_requests", defaultdict(deque))
    url = os.getenv("LEDGER_TEST_DATABASE_URL")
    schema = "ledger_" + uuid4().hex
    if url:
        admin = create_engine(url)
        with admin.begin() as conn:
            conn.execute(text(f"CREATE SCHEMA {schema}"))
        engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
    else:
        engine = create_engine(f"sqlite:///{tmp_path / 'ledger.db'}")
    sessions = sessionmaker(engine)
    monkeypatch.setattr(ledger, "SessionLocal", sessions)
    monkeypatch.setattr(main, "SessionLocal", sessions)
    Base.metadata.create_all(engine)
    config = Config("alembic.ini")
    with engine.begin() as conn:
        config.attributes["connection"] = conn
        command.upgrade(config, "head")
    with sessions.begin() as session:
        for email in ("one@example.test", "two@example.test"):
            session.add(UserRecord(email=email, password_hash="unused"))
    try:
        with TestClient(main.app) as client:
            yield client, engine
    finally:
        engine.dispose()
        if url:
            with admin.begin() as conn:
                conn.execute(text(f"DROP SCHEMA {schema} CASCADE"))
            admin.dispose()


def headers(owner=1):
    return {"Authorization": "Bearer " + create_access_token(owner), "Idempotency-Key": str(uuid4())}


def test_account_boundaries_and_validation(api, monkeypatch):
    client, _ = api
    url = ROOT + "/invoices"
    assert client.get(ROOT + "/ready").status_code == 200
    assert client.get(url).status_code == 401
    owner = headers()
    assert client.post(url, headers=owner, json={**BILL, "amount_cents": 1.25}).status_code == 422
    response = client.post(url, headers=owner, json=BILL)
    assert response.status_code == 200
    assert response.json() == client.post(url, headers=owner, json=BILL).json()
    assert client.post(url, headers=owner, json={**BILL, "amount_cents": 1}).status_code == 409
    assert client.post(url, headers=headers(), json=BILL).status_code == 409
    other = headers(2)
    assert client.get(url, headers=other).json() == []
    path = f"{url}/{response.json()['id']}/payments"
    assert client.get(path, headers=other).status_code == 404
    assert client.post(path, headers=other, json={"amount_cents": 1}).status_code == 404
    assert client.post(url, headers=other, json=BILL).status_code == 200
    monkeypatch.delenv("FINVISION_ENABLE_LEDGER")
    assert client.get(url, headers=owner).status_code == 404


def test_concurrent_retries_and_overpayment(api):
    client, engine = api
    url = ROOT + "/invoices"
    invoice_id = client.post(url, headers=headers(), json=BILL).json()["id"]
    path = f"{url}/{invoice_id}/payments"
    key = headers()

    def pay(h, amount):
        return client.post(path, headers=h, json={"amount_cents": amount})

    with ThreadPoolExecutor(max_workers=6) as pool:
        retries = list(pool.map(lambda _: pay(key, 30000), range(6)))
        assert all(response.status_code == 200 and response.json() == retries[0].json() for response in retries)
        competing = list(pool.map(lambda _: pay(headers(), 70000), range(2)))
        assert sorted(response.status_code for response in competing) == [200, 409]
    engine.dispose()  # Lose all pooled connections before replaying the original response.
    assert pay(key, 30000).json() == retries[0].json()
    assert pay(key, 40000).status_code == 409
    assert client.get(url, headers=key).json()[0]["remaining_cents"] == 0
    history = client.get(path, headers=key)
    assert history.headers["cache-control"] == "private, no-store"
    assert [row["remaining_cents"] for row in history.json()] == [70000, 0]


def test_readiness_does_not_disclose_database_errors(api):
    client, engine = api
    with engine.begin() as conn:
        conn.execute(text("DROP TABLE cash_payments"))
    response = client.get(ROOT + "/ready")
    assert response.status_code == 503
    assert "cash_payments" not in response.text
    assert client.get("/health").status_code == 200


def test_failure_between_balance_update_and_payment_insert_rolls_back(api, caplog):
    client, engine = api
    url = ROOT + "/invoices"
    invoice_id = client.post(url, headers=headers(), json=BILL).json()["id"]
    path = f"{url}/{invoice_id}/payments"
    key = headers()

    def interrupt(conn, cursor, statement, parameters, context, executemany):
        if "INSERT INTO cash_payments" in statement:
            raise OperationalError(statement, parameters, RuntimeError("private-detail"))

    event.listen(engine, "before_cursor_execute", interrupt)
    try:
        response = client.post(path, headers=key, json={"amount_cents": 30000})
    finally:
        event.remove(engine, "before_cursor_execute", interrupt)
    assert response.status_code == 503
    assert "private-detail" not in caplog.text + response.text
    assert client.get(url, headers=key).json()[0]["paid_cents"] == 0
    assert client.get(path, headers=key).json() == []
    retry = client.post(path, headers=key, json={"amount_cents": 30000})
    assert retry.json()["remaining_cents"] == 70000
