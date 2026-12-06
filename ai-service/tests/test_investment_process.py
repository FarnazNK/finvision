from datetime import date, timedelta
import pytest
from app.investment_process import InvestmentRequest, PerformanceRequest, investment_report, performance_report


def request(**overrides):
    dates = [date(2025, 1, 1) + timedelta(days=i) for i in range(40)]
    payload = dict(dates=dates, asOf=dates[-1], dataSource="synthetic",
        prices={"A": [100 + i + i % 3 for i in range(40)], "B": [100 + i / 2 for i in range(40)]},
        weights={"A": .6, "B": .4}, scenarios=[{"name": "A down", "shocks": {"A": -.2}}])
    payload.update(overrides)
    return InvestmentRequest(**payload)


def test_process_reconciles_scenario_and_policy():
    report = investment_report(request())
    assert report["quality"]["passed"]
    assert report["status"] == "policy_exception"
    assert report["scenarios"][0]["portfolioReturn"] == pytest.approx(-.12)
    assert sum(report["scenarios"][0]["contributions"].values()) == pytest.approx(-.12)
    assert report["approval"] == "human_review_required"
    assert report["inputHash"] == investment_report(request())["inputHash"]


def test_stale_and_invalid_price_blocks_computation():
    report = investment_report(request(asOf=date(2025, 3, 1)))
    assert report["status"] == "blocked" and report["risk"] is None
    report = investment_report(request(prices={"A": [0.] * 40, "B": [1.] * 40}))
    assert report["status"] == "blocked"


def test_weights_must_reconcile():
    with pytest.raises(ValueError):
        request(weights={"A": .5, "B": .4})


def test_twr_removes_deposits_and_xirr_annualizes():
    report = performance_report(PerformanceRequest(
        dates=["2025-01-01", "2026-01-01"], values=[100, 160], flows=[0, 50],
        benchmarkReturns=[.05]))
    assert report["timeWeightedReturn"] == pytest.approx(.1)
    assert report["moneyWeightedAnnualReturn"] == pytest.approx(.1)
    assert report["activeReturn"] == pytest.approx(.05)


def test_multiperiod_twr():
    report = performance_report(PerformanceRequest(
        dates=["2025-01-01", "2025-07-01", "2026-01-01"],
        values=[100, 160, 176], flows=[0, 50, 0]))
    assert report["timeWeightedReturn"] == pytest.approx(.21)
