from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app, public_fx_client
from app.market_data import MarketDataError
from app.public_market_data import PublicFxClient, normalize_fx


def row(day, value):
    return {"d": day, "FXUSDCAD": {"v": value}}


def test_normalize_sorts_and_counts_missing():
    payload = {"observations": [row("2025-01-03", "1.45"), row("2025-01-02", None), row("2025-01-01", "1.4")]}
    observations, missing = normalize_fx(payload, "FXUSDCAD", date(2025, 1, 1), date(2025, 1, 3))
    assert observations == [{"date": "2025-01-01", "value": 1.4}, {"date": "2025-01-03", "value": 1.45}]
    assert missing == 1


@pytest.mark.parametrize("value", ["nan", "inf", "-1", "0", True, {}, "invalid"])
def test_bad_values_fail_closed(value):
    with pytest.raises(MarketDataError):
        normalize_fx({"observations": [row("2025-01-02", value)]}, "FXUSDCAD", date(2025, 1, 1), date(2025, 1, 3))


def test_duplicate_and_out_of_range_dates():
    for rows in ([row("2025-01-02", "1.4")] * 2, [row("2025-02-01", "1.4")]):
        with pytest.raises(MarketDataError):
            normalize_fx({"observations": rows}, "FXUSDCAD", date(2025, 1, 1), date(2025, 1, 3))


def test_cached_history(monkeypatch):
    today = datetime.now(ZoneInfo("America/Toronto")).date()
    calls = []
    def get(url, **kwargs):
        calls.append(url)
        return httpx.Response(200, request=httpx.Request("GET", url), json={"observations": [
            row((today - timedelta(days=50)).isoformat(), "1.4"),
            row((today - timedelta(days=2)).isoformat(), "1.45"),
        ]})
    monkeypatch.setattr("app.public_market_data.httpx.get", get)
    provider = PublicFxClient()
    first = provider.history("FXUSDCAD", "90")
    second = provider.history("FXUSDCAD", "30")
    assert len(calls) == 1
    assert first["cacheHit"] is False and second["cacheHit"] is True
    assert len(first["observations"]) == 2 and len(second["observations"]) == 1
    assert second["ageDays"] == 2
    assert second["source"] == "Bank of Canada" and second["dataMode"] == "published"


def test_failure_cooldown(monkeypatch):
    calls = []
    def fail(*args, **kwargs):
        calls.append(1)
        raise httpx.ConnectError("offline")
    monkeypatch.setattr("app.public_market_data.httpx.get", fail)
    provider = PublicFxClient()
    for _ in range(2):
        with pytest.raises(MarketDataError):
            provider.history("FXUSDCAD", "90")
    assert len(calls) == 1


def test_endpoint_errors(monkeypatch):
    client = TestClient(app)
    assert client.get("/api/markets/public-fx?series=INVALID").status_code == 422
    assert client.get("/api/markets/public-fx?days=999").status_code == 422
    def fail(*args):
        raise MarketDataError("offline")
    monkeypatch.setattr(public_fx_client, "history", fail)
    response = client.get("/api/markets/public-fx")
    assert response.status_code == 503
    assert "observations" not in response.json()
