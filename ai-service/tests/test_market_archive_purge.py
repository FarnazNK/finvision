from app.market_archive import MarketArchive


def test_delete_prefix_removes_only_matching_series(tmp_path):
    archive = MarketArchive("sqlite:///" + str(tmp_path / "purge.db"))
    archive.initialize()
    for series in ("EOD_AAPL", "EOD_BRK_B", "FXUSDCAD", "SEC_AAPL"):
        archive.record(series, {"series": series}, "2026-12-14T00:00:00+00:00")
    assert archive.delete_prefix("EOD_") == 2
    assert archive.get("EOD_AAPL") is None and archive.get("EOD_BRK_B") is None
    assert archive.get("FXUSDCAD") and archive.get("SEC_AAPL")
    assert archive.delete_prefix("EOD_") == 0
