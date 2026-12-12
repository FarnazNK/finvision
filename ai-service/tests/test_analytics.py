from app.analytics import (allocation_by_class, concentration, market_value,
                           unrealized_gain)
from app.schemas import Holding, PortfolioSnapshot

SNAP = PortfolioSnapshot(holdings=[
    Holding(id="h1", symbol="AAA", name="A", assetClass="equity",
            quantity=10, costBasis=100, price=150, dayChangePct=0.01),
    Holding(id="h2", symbol="BBB", name="B", assetClass="cash",
            quantity=500, costBasis=1, price=1, dayChangePct=0.0),
])


def test_market_value():
    assert market_value(SNAP) == 10 * 150 + 500


def test_unrealized_gain():
    g = unrealized_gain(SNAP)
    assert g["marketValue"] == 2000
    assert g["costBasis"] == 1500
    assert g["unrealized"] == 500


def test_allocation_sums_to_one():
    alloc = allocation_by_class(SNAP)
    assert abs(sum(alloc.values()) - 1.0) < 1e-6


def test_concentration_sorted():
    rows = concentration(SNAP)
    assert rows[0]["weight"] >= rows[-1]["weight"]


def test_movers_signs_ties_and_empty_sides():
    from app.analytics import top_movers
    rows = [SNAP.holdings[0].model_copy(update={"symbol": symbol, "dayChangePct": change})
            for symbol, change in [("ZZZ", .02), ("AAA", .02), ("BBB", -.01),
                                   ("CCC", 0), ("DDD", .000001)]]
    snap = PortfolioSnapshot(holdings=rows)
    assert top_movers(snap) == {
        "gainers": [{"symbol": "AAA", "dayChangePct": .02},
                    {"symbol": "ZZZ", "dayChangePct": .02}],
        "losers": [{"symbol": "BBB", "dayChangePct": -.01}],
    }
    assert top_movers(PortfolioSnapshot(holdings=rows[:2]))["losers"] == []
    assert top_movers(PortfolioSnapshot(holdings=rows[2:]))["gainers"] == []
    assert top_movers(snap, n=0) == {"gainers": [], "losers": []}
    assert top_movers(snap, n=1)["gainers"][0]["symbol"] == "AAA"
    assert top_movers(PortfolioSnapshot(holdings=list(reversed(rows)))) == top_movers(snap)
