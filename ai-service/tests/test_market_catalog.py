from datetime import date
import pytest

from app.market_archive import MarketArchive
from app.market_catalog import normalize_yields, normalize_assets
from app.market_data import MarketDataError


def test_archive_atomic_dedup_and_failure_retains_data(tmp_path):
    archive = MarketArchive("sqlite:///" + str(tmp_path / "archive.db"))
    archive.initialize()
    payload = {"observations": [{"date": "2025-01-02", "value": 3.0}]}
    archive.record("V39055", payload, "2025-01-02T20:00:00+00:00")
    archive.record("V39055", None, "2025-01-03T20:00:00+00:00")
    archive.record("V39055", {"observations": []}, "2025-01-01T20:00:00+00:00")
    record = archive.get("V39055")
    assert record["payload"] == payload
    assert record["status"] == "failed"
    archive.record("V39055", payload, "2025-01-04T20:00:00+00:00")
    assert archive.get("V39055")["status"] == "success"


def test_yields_accept_negative_and_zero():
    raw = {"observations": [{"d": "2025-01-02", "V39055": {"v": "-0.1"}},
                            {"d": "2025-01-03", "V39055": {"v": "0"}}]}
    rows, missing = normalize_yields(raw, "V39055", date(2025, 1, 1), date(2025, 1, 3))
    assert [r["value"] for r in rows] == [-0.1, 0.0]
    assert missing == 0
    raw["observations"][1]["V39055"]["v"] = "NaN"
    with pytest.raises(MarketDataError):
        normalize_yields(raw, "V39055", date(2025, 1, 1), date(2025, 1, 3))


def test_sec_preserves_filing_date_and_uses_latest_annual_fact():
    base = {"end": "2024-09-30", "form": "10-K", "fp": "FY", "accn": "0000320193-25-000001"}
    raw = {"cik": 320193, "tag": "Assets", "units": {"USD": [
        {**base, "filed": "2024-11-01", "val": 100},
        {**base, "filed": "2025-11-01", "val": 101},
        {**base, "form": "10-Q", "filed": "2025-12-01", "val": 200},
    ]}}
    rows = normalize_assets(raw, "AAPL", date(2025, 12, 2))
    assert rows == [{"date": "2024-09-30", "value": 101, "filed": "2025-11-01", "accession": base["accn"]}]
    with pytest.raises(MarketDataError):
        normalize_assets(raw, "MSFT", date(2025, 12, 2))


def test_presentation_keeps_annual_facts_and_provenance():
    from app.market_catalog import presentation
    data = {"frequency": "annual", "observations": [{"date": "2024-09-30", "value": 100}],
            "source": "SEC EDGAR", "fetchedAt": "2025-11-01T00:00:00+00:00"}
    result = presentation(data, 30, origin="archive_fallback", status="failed")
    assert result["observations"] == data["observations"]
    assert result["origin"] == "archive_fallback"
    assert result["lastStatus"] == "failed"


def test_public_dataset_fails_closed_and_preserves_archive(monkeypatch):
    from fastapi.testclient import TestClient
    from app import main
    from app.market_catalog import today
    from datetime import timedelta
    client = TestClient(main.app)
    monkeypatch.setattr(main, "_archive_entry", lambda series: None)
    def fail(series):
        raise MarketDataError("offline")
    monkeypatch.setattr(main.catalog_provider, "fetch", fail)
    assert client.get("/api/markets/dataset?series=UNKNOWN").status_code == 400
    assert client.get("/api/markets/dataset?series=V39055&days=999").status_code == 400
    assert client.get("/api/markets/dataset?series=V39055").status_code == 503
    payload = {"frequency": "daily", "observations": [{"date": (today()-timedelta(days=7)).isoformat(), "value": 3.0}]}
    monkeypatch.setattr(main, "_archive_entry", lambda series: {
        "payload": payload, "status": "failed", "last_attempt": "2025-01-01T00:00:00+00:00",
    })
    response = client.get("/api/markets/dataset?series=V39055")
    assert response.status_code == 200
    assert response.json()["origin"] == "archive_fallback"
    assert response.json()["freshness"] == "older_than_expected"


def test_scheduled_ingestion_round_trip_without_credentials(tmp_path, monkeypatch):
    """Exercise the same scheduled entry point against an isolated SQLite archive."""
    from app import market_ingest

    archive = MarketArchive("sqlite:///" + str(tmp_path / "scheduled.db"))
    archive.initialize()
    monkeypatch.setattr(market_ingest.time, "sleep", lambda seconds: None)
    calls = []

    class Provider:
        def fetch(self, series):
            calls.append(series)
            return {"series": series, "observations": [{"date": "2025-01-02", "value": 1.5}]}

    assert market_ingest.ingest(archive, Provider(), include_sec=False) == 0
    assert len(calls) == 6
    assert archive.get("FXUSDCAD")["status"] == "success"
    assert archive.get("SEC_AAPL") is None

    class FailingProvider:
        def fetch(self, series):
            raise MarketDataError("synthetic outage")

    assert market_ingest.ingest(archive, FailingProvider(), include_sec=False) == 6
    saved = archive.get("FXUSDCAD")
    assert saved["status"] == "failed"
    assert saved["payload"]["observations"][0]["value"] == 1.5


def test_yields_fetch_current_valet_series(monkeypatch):
    from app import market_catalog
    calls = []
    def fake(url, *, params=None, headers=None, max_bytes=2_000_000):
        calls.append(url)
        day = market_catalog.today().isoformat()
        return {"observations": [{"d": day, "BD.CDN.10YR.DQ.YLD": {"v": "3.59"}}]}
    monkeypatch.setattr(market_catalog, "bounded_json", fake)
    data = market_catalog.CatalogProvider()._fetch("V39055")
    assert calls == ["https://www.bankofcanada.ca/valet/observations/BD.CDN.10YR.DQ.YLD/json"]
    assert data["series"] == "V39055"
    assert data["observations"][0]["value"] == 3.59
    assert set(market_catalog.YIELD_SOURCE_SERIES) == set(market_catalog.YIELDS)
