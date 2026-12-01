"""Multi-currency valuation checks."""
import numpy as np
import pytest

from app.fx_valuation import FxRates, rates_from_quotes, to_base_prices, value_portfolio
from app.risk_engine import RiskInputError
from app.schemas import Holding, PortfolioSnapshot

FX = FxRates.create("USD", {"CAD": 0.73, "EUR": 1.08, "GBP": 1.27})


def holding(symbol, qty, price, ccy):
    return Holding(id=symbol, symbol=symbol, name=symbol, assetClass="equity", quantity=qty,
                   costBasis=price, price=price, dayChangePct=0.0, currency=ccy)


def test_convert_and_cross_rates():
    assert FX.convert(100, "CAD") == pytest.approx(73.0)
    assert FX.convert(100, "USD", "CAD") == pytest.approx(100 / 0.73)
    assert FX.cross("EUR", "CAD") == pytest.approx(1.08 / 0.73)
    # Triangular consistency holds by construction.
    assert FX.cross("EUR", "GBP") * FX.cross("GBP", "CAD") == pytest.approx(FX.cross("EUR", "CAD"))


@pytest.mark.parametrize("rates", [{"CAD": 0}, {"CAD": -1}, {"CAD": float("nan")},
                                   {"US": 1}, {"USD": 1.1}])
def test_rejects_invalid_rates(rates):
    with pytest.raises(RiskInputError):
        FxRates.create("USD", rates)


def test_missing_currency_is_an_error_not_a_silent_one_to_one():
    with pytest.raises(RiskInputError):
        FX.convert(100, "JPY")


def test_rates_from_consistent_quotes():
    fx = rates_from_quotes("USD", {"EUR/USD": 1.08, "USD/CAD": 1 / 0.73, "EUR/CAD": 1.08 / 0.73})
    assert fx.rate("EUR") == pytest.approx(1.08)
    assert fx.rate("CAD") == pytest.approx(0.73)


def test_rejects_triangular_inconsistency():
    with pytest.raises(RiskInputError, match="inconsistent"):
        rates_from_quotes("USD", {"EUR/USD": 1.08, "USD/CAD": 1 / 0.73, "EUR/CAD": 1.60})


def test_rejects_unreachable_currency():
    with pytest.raises(RiskInputError):
        rates_from_quotes("USD", {"EUR/USD": 1.08, "JPY/CHF": 0.006})


def test_value_portfolio_in_base_currency():
    snap = PortfolioSnapshot(baseCurrency="USD", holdings=[
        holding("SPY", 10, 500.0, "USD"),
        holding("RY", 20, 150.0, "CAD"),
        holding("SAP", 5, 200.0, "EUR"),
    ])
    out = value_portfolio(snap, FX)
    expected = {"SPY": 5000.0, "RY": 3000 * 0.73, "SAP": 1000 * 1.08}
    for row in out["holdings"]:
        assert row["baseValue"] == pytest.approx(expected[row["symbol"]])
    assert out["totalValue"] == pytest.approx(sum(expected.values()))
    assert sum(r["weight"] for r in out["holdings"]) == pytest.approx(1)
    assert out["currencyExposure"]["CAD"]["baseValue"] == pytest.approx(2190.0)
    assert all(out["checks"].values())


def test_value_portfolio_rejects_base_mismatch():
    snap = PortfolioSnapshot(baseCurrency="CAD", holdings=[holding("SPY", 1, 1.0, "USD")])
    with pytest.raises(RiskInputError):
        value_portfolio(snap, FX)


def test_base_currency_returns_compound_asset_and_fx_returns():
    local = [100.0, 110.0, 99.0]
    fx = [0.70, 0.77, 0.70]  # CAD strengthens 10%, then weakens back
    out = to_base_prices({"RY": local}, {"RY": "CAD"}, {"CAD": fx}, "USD")
    p = np.array(out["RY"])
    r_base = p[1:] / p[:-1] - 1
    r_local = np.array([0.10, -0.10])
    r_fx = np.array([0.10, 0.70 / 0.77 - 1])
    assert r_base == pytest.approx((1 + r_local) * (1 + r_fx) - 1)


def test_base_prices_need_matching_fx_history():
    with pytest.raises(RiskInputError):
        to_base_prices({"RY": [1.0, 2.0]}, {"RY": "CAD"}, {}, "USD")
    with pytest.raises(RiskInputError):
        to_base_prices({"RY": [1.0, 2.0]}, {"RY": "CAD"}, {"CAD": [0.7]}, "USD")
