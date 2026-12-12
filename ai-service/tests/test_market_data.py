from dataclasses import dataclass

from fastapi.testclient import TestClient

from app.main import app, market_client
from app.market_data import FinnhubClient

client = TestClient(app)


@dataclass
class FakeResponse:
    payload: dict

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


def test_finnhub_client_caches_quote(monkeypatch):
    calls = []

    def fake_get(url, params, timeout):
        calls.append((url, params, timeout))
        return FakeResponse({"c": 123.4})

    monkeypatch.setattr("app.market_data.httpx.get", fake_get)
    provider = FinnhubClient(api_key="test-key", cache_ttl=60)

    assert provider.quote("aapl")["c"] == 123.4
    assert provider.quote("AAPL")["c"] == 123.4
    assert len(calls) == 1
    assert calls[0][1]["symbol"] == "AAPL"


def test_quote_endpoint_maps_provider_response(monkeypatch):
    monkeypatch.setattr(
        market_client,
        "quote",
        lambda symbol: {
            "c": 190.2,
            "d": 1.2,
            "dp": 0.63,
            "h": 191,
            "l": 188,
            "o": 189,
            "pc": 189,
            "t": 1700000000,
        },
    )
    response = client.get("/api/markets/quote?symbol=aapl")
    assert response.status_code == 200
    assert response.json()["symbol"] == "AAPL"
    assert response.json()["current"] == 190.2


def test_markets_require_provider_configuration(monkeypatch):
    monkeypatch.setattr(market_client, "api_key", "")
    response = client.get("/api/markets/quote?symbol=AAPL")
    assert response.status_code == 503


def test_unknown_quote_is_not_a_real_zero_price(monkeypatch):
    monkeypatch.setattr(market_client, "quote", lambda symbol: {"c": 0, "t": 0})
    response = client.get("/api/markets/quote?symbol=UNKNOWN")
    assert response.status_code == 404


def test_finnhub_cache_is_bounded_and_expired_entries_removed(monkeypatch):
    monkeypatch.setattr("app.market_data.httpx.get",
                        lambda *args, **kwargs: FakeResponse({"c": 100}))
    monkeypatch.setattr("app.market_data.time.monotonic", lambda: 100.0)
    provider = FinnhubClient(api_key="test-key", cache_ttl=30)
    provider._cache_max_entries = 2
    for symbol in ("AAA", "BBB", "CCC"):
        provider.quote(symbol)
    assert len(provider._cache) == 2
    monkeypatch.setattr("app.market_data.time.monotonic", lambda: 131.0)
    provider.quote("DDD")
    assert len(provider._cache) == 1
