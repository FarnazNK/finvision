from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.equity_history import normalize_csv, present_equity, import_snapshot, market_day
from app.market_archive import MarketArchive
from app.market_data import MarketDataError


def fixture(day=None):
    day = day or market_day()
    sessions = [day-timedelta(days=i) for i in range(1, 10) if (day-timedelta(days=i)).weekday() < 5]
    old, new = sorted(sessions[:2])
    return (f"date,open,high,low,close,volume\n{old},100,110,95,105,1000\n"
            f"{new},105,120,100,115,2000\n").encode()


def test_normalized_prices_and_provenance():
    payload = normalize_csv("AAPL", fixture())
    result = present_equity(payload, "AAPL", 30)
    assert result["latest"]["close"] == 115
    assert result["latest"]["volume"] == 2000
    assert result["changeSincePreviousObservation"] == 10
    assert result["changePercentSincePreviousObservation"] == pytest.approx(100 * 10 / 105)
    assert result["marketCap"] is None and result["peRatio"] is None
    assert result["dataMode"] == "published_historical"
    assert "IEX exchange only" in result["coverage"]
    assert len(result["inputSha256"]) == 64


@pytest.mark.parametrize("replacement", [b"NaN", b"Infinity", b"0", b"-1", b"121"])
def test_reject_invalid_open(replacement):
    with pytest.raises(ValueError):
        normalize_csv("AAPL", fixture().replace(b",105,120,", b"," + replacement + b",120,"))


def test_future_duplicate_and_empty_rejected():
    with pytest.raises(ValueError):
        normalize_csv("AAPL", fixture() + fixture().splitlines()[1] + b"\n")
    with pytest.raises(ValueError):
        normalize_csv("AAPL", fixture(), now=date(2020,1,1))
    with pytest.raises(ValueError):
        normalize_csv("AAPL", b"date,open,high,low,close,volume\n")
    with pytest.raises(ValueError):
        normalize_csv("UNKNOWN", fixture())


def test_round_trip_and_idempotent_import(tmp_path):
    archive = MarketArchive("sqlite:///" + str(tmp_path / "history.db"))
    archive.initialize()
    first = import_snapshot(archive, "NVDA", fixture())
    second = import_snapshot(archive, "NVDA", fixture())
    assert first == second
    result = present_equity(archive.get("IEX_NVDA")["payload"], "NVDA", 90)
    assert result["count"] == 2
    assert result["observedHigh"] == 120
    assert result["observedLow"] == 95
    first["source"] = "synthetic"
    with pytest.raises(MarketDataError):
        present_equity(first, "NVDA", 90)


def test_equity_api_requires_real_snapshot(monkeypatch, tmp_path):
    from app import main
    client = TestClient(main.app)
    archive = MarketArchive("sqlite:///" + str(tmp_path / "api.db"))
    monkeypatch.setattr(main, "market_archive", archive)
    assert client.get("/api/markets/equity-history?symbol=AAPL").status_code == 503
    assert client.get("/api/markets/equity-history?symbol=NOPE").status_code == 400
    import_snapshot(archive, "AAPL", fixture())
    response = client.get("/api/markets/equity-history?symbol=AAPL")
    assert response.status_code == 200
    assert response.json()["latest"]["volume"] == 2000
    assert response.json()["source"] == "IEX Exchange HIST"


def test_readthrough_archive_initializes_and_reuses_current_day(monkeypatch, tmp_path):
    from app import main
    from app.market_catalog import today
    from app.market_archive import utc_now
    archive = MarketArchive("sqlite:///" + str(tmp_path / "readthrough.db"))
    monkeypatch.setattr(main, "market_archive", archive)
    calls = []
    payload = {"series": "FXUSDCAD", "frequency": "daily", "source": "Bank of Canada",
               "fetchedAt": utc_now(), "missing": 0,
               "observations": [{"date": today().isoformat(), "value": 1.4}]}
    def fetch(series):
        calls.append(series)
        return payload
    monkeypatch.setattr(main.catalog_provider, "fetch", fetch)
    first = main.public_dataset("FXUSDCAD", 30, None)
    second = main.public_dataset("FXUSDCAD", 30, None)
    assert first["origin"] == "provider" and first["lastStatus"] == "success"
    assert second["origin"] == "archive"
    assert len(calls) == 1


def test_archive_rejects_regressing_provider(monkeypatch, tmp_path):
    from app import main
    from app.market_catalog import today
    archive = MarketArchive("sqlite:///" + str(tmp_path / "regress.db"))
    archive.initialize()
    monkeypatch.setattr(main, "market_archive", archive)
    previous = {"frequency": "daily", "source": "Bank of Canada", "fetchedAt": "2020-01-01T12:00:00+00:00",
                "observations": [{"date": (today()-timedelta(days=2)).isoformat(), "value": 1.4}]}
    archive.record("FXUSDCAD", previous, "2020-01-01T12:00:00+00:00")
    older = {**previous, "observations": [{"date": (today()-timedelta(days=3)).isoformat(), "value": 1.3}]}
    monkeypatch.setattr(main.catalog_provider, "fetch", lambda series: older)
    result = main.public_dataset("FXUSDCAD", 30, None)
    assert result["origin"] == "archive_fallback" and result["lastStatus"] == "failed"
    assert archive.get("FXUSDCAD")["payload"] == previous

def test_daily_archive_does_not_hide_new_publication():
    from datetime import datetime
    from app.main import _archive_reusable

    payload = {"frequency": "daily", "fetchedAt": "2025-01-07T14:00:00+00:00",
               "observations": [{"date": "2025-01-06", "value": 1.4}]}
    assert _archive_reusable(payload, now=datetime.fromisoformat("2025-01-07T16:00:00+00:00"))
    assert not _archive_reusable(payload, now=datetime.fromisoformat("2025-01-07T22:01:00+00:00"))
    payload["fetchedAt"] = "2025-01-07T22:00:00+00:00"
    assert _archive_reusable(payload, now=datetime.fromisoformat("2025-01-07T22:01:00+00:00"))


def test_pipeline_reports_only_configured_optional_providers(monkeypatch, tmp_path):
    from app import main
    archive = MarketArchive("sqlite:///" + str(tmp_path / "pipeline.db"))
    monkeypatch.setattr(main, "market_archive", archive)
    monkeypatch.setattr(main.market_client, "api_key", "")
    monkeypatch.delenv("FINVISION_SEC_USER_AGENT", raising=False)
    status = main.public_pipeline_status()
    assert "finnhub" not in status
    assert "equities" not in status
    assert status["sec"]["configuration"] == "contact_required"
    monkeypatch.setattr(main.market_client, "api_key", "test-only")
    monkeypatch.setenv("FINVISION_SEC_USER_AGENT", "FinVision test@example.com")
    import_snapshot(archive, "AAPL", fixture())
    status = main.public_pipeline_status()
    assert status["finnhub"]["configuration"] == "configured"
    assert status["sec"]["configuration"] == "configured"
    assert status["equities"]["configuration"] == "configured"
    assert status["equities"]["symbols"] == ["AAPL"]
    assert "test-only" not in str(status)
    assert "test@example.com" not in str(status)
