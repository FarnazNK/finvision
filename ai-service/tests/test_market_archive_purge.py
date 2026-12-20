import pytest

from app.market_archive import MarketArchive, utc_now


def test_delete_literal_prefix(tmp_path):
    archive = MarketArchive("sqlite:///" + str(tmp_path / "market.db"))
    archive.initialize()
    removed = ("EOD_AAPL", "EOD_MSFT")
    retained = ("EODXAAPL", "EOD", "eod_lower", "IEX_AAPL", "FXUSDCAD", "SEC_AAPL")
    for series in removed + retained:
        archive.record(series, {"series": series}, utc_now())
    with pytest.raises(ValueError):
        archive.delete_prefix("")
    assert archive.delete_prefix("EOD_") == 2
    assert all(archive.get(series) is None for series in removed)
    assert all(archive.get(series) is not None for series in retained)
    assert archive.delete_prefix("EOD_") == 0


def test_delete_escapes_percent_and_escape_character(tmp_path):
    archive = MarketArchive("sqlite:///" + str(tmp_path / "wildcards.db"))
    archive.initialize()
    for series in ("P%_A", "PXXA", "P/_A", "P/_B"):
        archive.record(series, None, utc_now())
    assert archive.delete_prefix("P%_") == 1
    assert archive.delete_prefix("P/_") == 2
    assert archive.get("PXXA") is not None
