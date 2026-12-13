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


def _wds(vector, points):
    return [{"status": "SUCCESS", "object": {"vectorId": vector, "vectorDataPoint": [
        {"refPer": d, "value": v} for d, v in points]}}]


def test_yields_accept_negative_and_zero():
    raw = _wds(39055, [("2025-01-02", -0.1), ("2025-01-03", 0)])
    rows, missing = normalize_yields(raw, "V39055", date(2025, 1, 1), date(2025, 1, 3))
    assert [r["value"] for r in rows] == [-0.1, 0.0]
    assert missing == 0
    raw[0]["object"]["vectorDataPoint"][1]["value"] = "NaN"
    with pytest.raises(MarketDataError):
        normalize_yields(raw, "V39055", date(2025, 1, 1), date(2025, 1, 3))


def test_statcan_yields_skip_weekends_and_check_vector():
    # 2025-01-04/05 are a weekend; 2025-01-06 is a weekday gap (missing).
    raw = _wds(39051, [("2025-01-03", 2.9), ("2025-01-04", None), ("2025-01-05", None),
                       ("2025-01-06", None), ("2025-01-07", 2.95)])
    rows, missing = normalize_yields(raw, "V39051", date(2025, 1, 1), date(2025, 1, 7))
    assert [r["date"] for r in rows] == ["2025-01-03", "2025-01-07"]
    assert missing == 1
    with pytest.raises(MarketDataError):
        normalize_yields(raw, "V39055", date(2025, 1, 1), date(2025, 1, 7))
    with pytest.raises(MarketDataError):
        normalize_yields(_wds(39051, [("2025-01-08", 3.0)]), "V39051", date(2025, 1, 1), date(2025, 1, 7))


def test_treasury_csv_parses_selected_tenor():
    from app.market_catalog import normalize_treasury
    header = 'Date,"1 Mo","2 Yr","5 Yr","10 Yr"\n'
    older = header + "12/31/2024,4.4,4.25,4.38,4.57\n"
    newer = header + "01/03/2025,4.4,4.28,,4.60\n01/02/2025,4.4,4.25,4.38,4.57\n"
    rows, missing = normalize_treasury([older, newer], "UST10Y", date(2025, 1, 1), date(2025, 1, 3))
    assert rows == [{"date": "2025-01-02", "value": 4.57}, {"date": "2025-01-03", "value": 4.6}]
    assert missing == 0
    _, missing = normalize_treasury([newer], "UST5Y", date(2025, 1, 1), date(2025, 1, 3))
    assert missing == 1
    with pytest.raises(MarketDataError):
        normalize_treasury(['Date,"1 Mo"\n01/02/2025,4.4\n'], "UST2Y", date(2025, 1, 1), date(2025, 1, 3))
    with pytest.raises(MarketDataError):
        normalize_treasury([newer + "01/03/2025,1,1,1,1\n"], "UST2Y", date(2025, 1, 1), date(2025, 1, 3))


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
    payload = {"frequency": "daily", "source": "Statistics Canada",
               "observations": [{"date": (today()-timedelta(days=7)).isoformat(), "value": 3.0}]}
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
    assert len(calls) == 9
    assert archive.get("FXUSDCAD")["status"] == "success"
    assert archive.get("SEC_AAPL") is None

    class FailingProvider:
        def fetch(self, series):
            raise MarketDataError("synthetic outage")

    assert market_ingest.ingest(archive, FailingProvider(), include_sec=False) == 9
    saved = archive.get("FXUSDCAD")
    assert saved["status"] == "failed"
    assert saved["payload"]["observations"][0]["value"] == 1.5


def test_yield_fetches_use_open_licence_sources(monkeypatch):
    from app import market_catalog
    day = market_catalog.today()
    calls = []
    def fake_json(url, *, params=None, headers=None, max_bytes=2_000_000):
        calls.append((url, params["vectorIds"]))
        return _wds(39055, [(day.isoformat(), 3.59)])
    def fake_bytes(url, *, params=None, headers=None, max_bytes=2_000_000):
        calls.append((url, params["field_tdr_date_value"]))
        row = day.strftime("%m/%d/%Y") + ",4.7,4.7,4.9\n" if params["field_tdr_date_value"] == day.year else ""
        return ('\ufeffDate,"2 Yr","5 Yr","10 Yr"\n' + row).encode()
    monkeypatch.setattr(market_catalog, "bounded_json", fake_json)
    monkeypatch.setattr(market_catalog, "bounded_bytes", fake_bytes)
    canada = market_catalog.CatalogProvider()._fetch("V39055")
    assert calls[0] == (market_catalog.STATCAN_WDS, "39055")
    assert (canada["source"], canada["observations"][-1]["value"]) == ("Statistics Canada", 3.59)
    us = market_catalog.CatalogProvider()._fetch("UST10Y")
    assert (us["source"], us["unit"], us["observations"][-1]["value"]) == ("U.S. Treasury", "%", 4.9)
    assert all(url == market_catalog.TREASURY_CSV.format(year=year) for url, year in calls[1:]) and len(calls) >= 2


def test_archive_from_retired_provider_is_not_served(monkeypatch):
    from app import main
    from app.market_catalog import today
    day = today().isoformat()
    old = {"source": "Bank of Canada", "frequency": "daily", "fetchedAt": "2025-01-01T00:00:00+00:00",
           "observations": [{"date": day, "value": 9.9}]}
    new = {"series": "V39055", "label": "Canada 10-year bond yield", "source": "Statistics Canada",
           "sourceUrl": "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010013901", "unit": "%",
           "frequency": "daily", "fetchedAt": "2025-01-01T00:00:00+00:00", "missing": 0,
           "observations": [{"date": day, "value": 3.6}]}
    monkeypatch.setattr(main, "_archive_entry", lambda series: {
        "payload": old, "status": "success", "last_attempt": "2025-01-01T00:00:00+00:00"})
    monkeypatch.setattr(main.catalog_provider, "fetch", lambda series: new)
    monkeypatch.setattr(main, "_archive_record", lambda *args: True)
    body = main.public_dataset("V39055", 30, None)
    assert (body["source"], body["origin"], body["observations"][-1]["value"]) == ("Statistics Canada", "provider", 3.6)


def test_statcan_release_lag_freshness_is_source_specific(monkeypatch):
    from app import market_catalog as catalog
    monkeypatch.setattr(catalog, "today", lambda: date(2026, 12, 14))
    data = {"frequency": "daily", "source": "Statistics Canada",
            "observations": [{"date": "2026-12-09", "value": 3.0}]}
    assert catalog.presentation(data, 30, origin="provider")["freshness"] == "recent"
    for source in ("Bank of Canada", "U.S. Treasury"):
        assert catalog.presentation({**data, "source": source}, 30, origin="provider")["freshness"] == "older_than_expected"
    data["observations"] = [{"date": "2026-12-07", "value": 3.0}]
    assert catalog.presentation(data, 30, origin="provider")["freshness"] == "older_than_expected"
