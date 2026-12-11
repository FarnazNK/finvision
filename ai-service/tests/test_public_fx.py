from datetime import date, timedelta
import pytest
from app.public_fx import normalize_observations


def fixture():
    return {"observations": [
        {"d": (date(2024, 1, 1) + timedelta(days=i)).isoformat(),
         "FXUSDCAD": {"v": "1.35"}, "FXEURCAD": {"v": "1.48"}}
        for i in range(31)
    ]}


def test_public_fx_alignment_and_order():
    data = fixture()
    data["observations"][0].pop("FXEURCAD")
    data["observations"].reverse()
    rows = normalize_observations(data)
    assert len(rows) == 30
    assert rows[0] == {"date": "2024-01-02", "USD": 1.35, "EUR": 1.48}


@pytest.mark.parametrize("bad", ["nan", "inf", "-1", "0"])
def test_reject_invalid_rate(bad):
    data = fixture()
    data["observations"][0]["FXUSDCAD"]["v"] = bad
    with pytest.raises(ValueError):
        normalize_observations(data)


def test_reject_duplicate_dates():
    data = fixture()
    data["observations"].append(data["observations"][0])
    with pytest.raises(ValueError):
        normalize_observations(data)
