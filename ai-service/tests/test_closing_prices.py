from datetime import date

import pytest

from app import closing_prices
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


@pytest.mark.parametrize("key_present", [False, True])
def test_public_endpoint_disabled_even_with_key_or_old_archive(monkeypatch, key_present):
    from fastapi.testclient import TestClient
    from app import main

    if key_present:
        monkeypatch.setenv("TIINGO_API_KEY", "synthetic-test-key")
    else:
        monkeypatch.delenv("TIINGO_API_KEY", raising=False)

    def forbidden(*args, **kwargs):
        pytest.fail("Disabled route must not read archive or contact provider")

    monkeypatch.setattr(main, "_archive_entry", forbidden)
    monkeypatch.setattr(main, "_archive_record", forbidden)
    monkeypatch.setattr(closing_prices, "fetch", forbidden)
    response = TestClient(main.app).get("/api/markets/closing-prices")
    assert response.status_code == 503
    assert response.json() == {"detail": "Public equity closing prices unavailable"}


def test_scheduled_ingestion_ignores_tiingo_key(tmp_path, monkeypatch):
    from app import market_ingest

    monkeypatch.setenv("TIINGO_API_KEY", "synthetic-test-key")
    monkeypatch.setenv("FINVISION_MARKET_DATABASE_URL", "sqlite:///" + str(tmp_path / "official.db"))
    monkeypatch.setattr(market_ingest, "ingest", lambda *args, **kwargs: 0)

    def forbidden(*args, **kwargs):
        pytest.fail("Scheduled ingestion must not contact Tiingo")

    monkeypatch.setattr(closing_prices, "fetch", forbidden)
    with pytest.raises(SystemExit) as exc:
        market_ingest.main()
    assert exc.value.code == 0
