from datetime import date

import pytest

from app import closing_prices
from app.market_archive import MarketArchive
from app.market_data import MarketDataError

TODAY = date(2026, 12, 14)


def bars(*days, close=100.0):
    return [{"date": d + "T00:00:00.000Z", "close": close + i, "adjClose": close + i - 0.5,
             "open": 1, "high": 1, "low": 1, "volume": 10} for i, d in enumerate(days)]


def test_normalize_keeps_dated_closes_only():
    data = closing_prices.normalize("AAPL", bars("2026-12-10", "2026-12-11"), now=TODAY)
    assert data["source"] == "Tiingo"
    assert data["observations"] == [
        {"date": "2026-12-10", "close": 100.0, "adjClose": 99.5},
        {"date": "2026-12-11", "close": 101.0, "adjClose": 100.5},
    ]


@pytest.mark.parametrize("raw", [
    bars("2026-12-11"),                               # one session
    bars("2026-12-11", "2026-12-11"),                 # duplicate
    bars("2026-12-12", "2026-12-14"),                 # weekend session
    bars("2026-12-11", "2026-12-15"),                 # future session
    bars("2026-12-10", "2026-12-11", close=0),        # non-positive price
    [{"date": "2026-12-10", "close": 1}] * 2,         # missing adjClose
    {"detail": "Invalid token"},                      # provider error body
])
def test_normalize_rejects_invalid_responses(raw):
    with pytest.raises(MarketDataError):
        closing_prices.normalize("AAPL", raw, now=TODAY)


def test_unknown_symbol_rejected():
    with pytest.raises(ValueError):
        closing_prices.series_key("XYZ")
    assert closing_prices.series_key("BRK.B") == "EOD_BRK_B"


def test_fetch_sends_key_as_header_not_query(monkeypatch):
    seen = {}

    def fake(url, *, params=None, headers=None, max_bytes=0):
        seen.update(url=url, params=params, headers=headers)
        return bars("2026-12-10", "2026-12-11")

    monkeypatch.setattr(closing_prices, "bounded_json", fake)
    closing_prices.fetch("BRK.B", "secret-key", now=TODAY)
    assert seen["url"].endswith("/BRK-B/prices")
    assert "secret-key" not in str(seen["params"])
    assert seen["headers"]["Authorization"] == "Token secret-key"


def test_present_omits_invalid_symbols_and_fails_when_empty():
    good = closing_prices.normalize("AAPL", bars("2026-12-10", "2026-12-11"), now=TODAY)
    retired = {**closing_prices.normalize("MSFT", bars("2026-12-10", "2026-12-11"), now=TODAY), "source": "Other"}
    result = closing_prices.present({"AAPL": good, "MSFT": retired, "VTI": None}, now=TODAY)
    assert list(result["series"]) == ["AAPL"]
    assert result["asOf"] == "2026-12-11"
    with pytest.raises(MarketDataError):
        closing_prices.present({"MSFT": retired}, now=TODAY)


def test_endpoint_serves_archive_and_503_without_data(monkeypatch):
    from fastapi.testclient import TestClient
    from app import main

    client = TestClient(main.app)
    monkeypatch.setattr(main, "_archive_entry", lambda series: None)
    assert client.get("/api/markets/closing-prices").status_code == 503
    payload = closing_prices.normalize("VTI", bars("2026-12-10", "2026-12-11"), now=TODAY)
    monkeypatch.setattr(main, "_archive_entry",
                        lambda series: {"payload": payload} if series == "EOD_VTI" else None)
    body = client.get("/api/markets/closing-prices").json()
    assert body["source"] == "Tiingo" and list(body["series"]) == ["VTI"]


def test_ingestion_records_failures_without_losing_last_good(tmp_path, monkeypatch):
    from app import market_ingest

    archive = MarketArchive("sqlite:///" + str(tmp_path / "eod.db"))
    archive.initialize()
    monkeypatch.setattr(market_ingest.time, "sleep", lambda seconds: None)
    good = closing_prices.normalize("AAPL", bars("2026-12-10", "2026-12-11"), now=TODAY)
    monkeypatch.setattr(closing_prices, "fetch", lambda symbol, key: good if symbol == "AAPL" else (_ for _ in ()).throw(MarketDataError("x")))
    failures = market_ingest.ingest_closing_prices(archive, "k")
    assert failures == len(closing_prices.SYMBOLS) - 1
    assert archive.get("EOD_AAPL")["payload"]["observations"][-1]["date"] == "2026-12-11"
    monkeypatch.setattr(closing_prices, "fetch", lambda symbol, key: (_ for _ in ()).throw(MarketDataError("x")))
    market_ingest.ingest_closing_prices(archive, "k")
    record = archive.get("EOD_AAPL")
    assert record["status"] == "failed" and record["payload"]["symbol"] == "AAPL"


def test_endpoint_reads_through_with_server_key_and_throttles(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from app import main

    archive = MarketArchive("sqlite:///" + str(tmp_path / "rt.db"))
    monkeypatch.setattr(main, "market_archive", archive)
    monkeypatch.setenv("TIINGO_API_KEY", "server-only-key")
    calls = []

    def fake_fetch(symbol, key):
        calls.append(symbol)
        if symbol != "AAPL":
            raise MarketDataError("down")
        return closing_prices.normalize("AAPL", bars("2026-12-10", "2026-12-11"), now=TODAY)

    monkeypatch.setattr(closing_prices, "fetch", fake_fetch)
    monkeypatch.setattr(closing_prices, "market_day", lambda: TODAY)
    client = TestClient(main.app)
    response = client.get("/api/markets/closing-prices")
    assert response.status_code == 200 and list(response.json()["series"]) == ["AAPL"]
    assert "server-only-key" not in response.text
    assert len(calls) == len(closing_prices.SYMBOLS)
    client.get("/api/markets/closing-prices")
    assert len(calls) == len(closing_prices.SYMBOLS)  # throttled for 12 hours
