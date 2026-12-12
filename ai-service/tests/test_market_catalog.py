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
