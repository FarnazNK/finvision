import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import OperationalError

from app.observability import RequestMetricsMiddleware
from app.request_telemetry import DAY, RequestTelemetry, requests


def store_at(tmp_path):
    return RequestTelemetry(create_engine("sqlite:///" + str(tmp_path / "telemetry.db")))


def test_rolling_summary_and_empty_state(tmp_path):
    store = store_at(tmp_path)
    now = 1_800_000_000
    empty = store.summary(now=now)
    assert empty["requests"] == 0
    assert empty["averageMs"] is None and empty["errorRatePct"] is None
    store.record("/old", 200, 1, now=now - 8 * DAY)
    store.record("/health", 200, 10, now=now - DAY)
    store.record("/test", 404, 20, now=now - 60)
    store.record("/test", 503, 90, now=now)
    result = store.summary(now=now)
    assert result["requests"] == 3
    assert result["averageMs"] == 40
    assert result["p95Ms"] == 90
    assert result["serverErrors"] == 1 and result["clientErrors"] == 1
    assert result["errorRatePct"] == pytest.approx(33.33)
    assert sum(day["requests"] for day in result["daily"]) == 3
    assert result["database"]["telemetryRows"] == 3
    assert result["database"]["lastTelemetryWrite"] == result["windowEnd"]
    assert result["database"]["storageBytes"] is None


def test_request_records_template_not_private_data(tmp_path):
    store = store_at(tmp_path)
    app = FastAPI()
    app.add_middleware(RequestMetricsMiddleware, store=store)

    @app.get("/items/{item_id}")
    def read(item_id: str):
        return {"item": item_id}

    @app.get("/crash")
    def crash():
        raise RuntimeError("private error")

    client = TestClient(app, raise_server_exceptions=False)
    assert client.get("/items/private-id?secret=private-value").status_code == 200
    assert client.get("/crash").status_code == 500
    with store.engine.connect() as conn:
        rows = conn.execute(select(requests)).mappings().all()
    assert {(row["route"], row["status"]) for row in rows} == {
        ("/items/{item_id}", 200), ("/crash", 500),
    }
    assert "private" not in str(rows)
    assert store.summary(now=time.time())["serverErrors"] == 1


def test_failed_writer_does_not_break_request(tmp_path, monkeypatch):
    store = store_at(tmp_path)
    def fail(*args, **kwargs):
        raise OperationalError("insert", {}, RuntimeError("database unavailable"))
    monkeypatch.setattr(store, "record", fail)
    app = FastAPI()
    app.add_middleware(RequestMetricsMiddleware, store=store)

    @app.get("/health")
    def health():
        return {"status": "ok"}

    assert TestClient(app).get("/health").json() == {"status": "ok"}


def test_row_cap_prunes_oldest(tmp_path, monkeypatch):
    from app import request_telemetry
    monkeypatch.setattr(request_telemetry, "MAX_ROWS", 2)
    store = store_at(tmp_path)
    now = 1_800_000_000
    for i in range(3):
        store._next_prune = 0
        store.record("/health", 200, i, now=now+i)
    assert store.summary(now=now+2)["requests"] == 2


def test_api_reports_unconfigured_without_fake_measurements(monkeypatch):
    from app import main
    monkeypatch.setattr(main, "telemetry_store", None)
    assert main.system_observability() == {"state": "not_configured"}


def test_final_response_body_sent_before_telemetry_write(tmp_path, monkeypatch):
    import asyncio

    store = store_at(tmp_path)
    events = []

    def record(*args, **kwargs):
        events.append("write")

    monkeypatch.setattr(store, "record", record)

    async def app(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        if message["type"] == "http.response.body":
            events.append("body")

    scope = {"type": "http", "method": "GET", "path": "/health", "headers": []}
    asyncio.run(RequestMetricsMiddleware(app, store=store)(scope, receive, send))
    assert events == ["body", "write"]
