"""Multi-currency valuation: normalize holdings and price histories into one base currency.

Rates are stored as **units of the base currency per one unit of a currency**
(base USD: ``{"CAD": 0.73}`` means 1 CAD = 0.73 USD). Any conversion goes
through the base, so ``convert(x, A, B) = x * rate[A] / rate[B]`` and cross rates
are always mutually consistent.

When rates arrive as market quotes between pairs (``"EUR/CAD": 1.48`` meaning
1 EUR = 1.48 CAD), ``rates_from_quotes`` derives each currency's base rate and
rejects quote sets that contradict each other by more than a tolerance (a
triangular inconsistency such as EUR/USD x USD/CAD != EUR/CAD).

``value_portfolio`` returns per-holding local and base values and checks that
the base values add up to the total and that every conversion round-trips.
"""
from __future__ import annotations

import math
import re
from collections import defaultdict, deque
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np

from .risk_engine import RiskInputError
from .schemas import PortfolioSnapshot

_CODE = re.compile(r"^[A-Z]{3}$")


def _code(value: str) -> str:
    code = value.strip().upper()
    if not _CODE.match(code):
        raise RiskInputError(f"invalid currency code {value!r}")
    return code


@dataclass(frozen=True)
class FxRates:
    base: str
    rates: Mapping[str, float]  # base units per 1 unit of each currency

    @classmethod
    def create(cls, base: str, rates: Mapping[str, float]) -> FxRates:
        base = _code(base)
        clean: dict[str, float] = {}
        for ccy, rate in rates.items():
            code = _code(ccy)
            rate = float(rate)
            if not math.isfinite(rate) or rate <= 0:
                raise RiskInputError(f"rate for {code} must be finite and positive")
            if code in clean and not math.isclose(clean[code], rate, rel_tol=1e-12):
                raise RiskInputError(f"conflicting rates for {code}")
            clean[code] = rate
        if base in clean and not math.isclose(clean[base], 1.0, rel_tol=1e-12):
            raise RiskInputError(f"the base currency {base} must have a rate of 1")
        clean[base] = 1.0
        return cls(base, clean)

    def rate(self, currency: str) -> float:
        code = _code(currency)
        if code not in self.rates:
            raise RiskInputError(f"no exchange rate for {code} into {self.base}")
        return self.rates[code]

    def cross(self, from_ccy: str, to_ccy: str) -> float:
        """Units of ``to_ccy`` per one unit of ``from_ccy``."""
        return self.rate(from_ccy) / self.rate(to_ccy)

    def convert(self, amount: float, from_ccy: str, to_ccy: str | None = None) -> float:
        return float(amount) * self.cross(from_ccy, to_ccy or self.base)


def rates_from_quotes(base: str, quotes: Mapping[str, float], tolerance: float = 5e-4) -> FxRates:
    """Base rates from pair quotes ``"AAA/BBB": x`` (1 AAA = x BBB), checked for consistency.

    Rates are found by walking the quote graph outward from the base. Every quote is
    then re-derived from those rates; a relative gap above ``tolerance`` (5 bps by
    default) means the quotes disagree and is rejected.
    """
    base = _code(base)
    graph: dict[str, list[tuple[str, float]]] = defaultdict(list)
    parsed = []
    for pair, value in quotes.items():
        parts = pair.replace("-", "/").split("/")
        if len(parts) != 2:
            raise RiskInputError(f"quote {pair!r} must look like 'EUR/USD'")
        a, b = _code(parts[0]), _code(parts[1])
        x = float(value)
        if a == b or not math.isfinite(x) or x <= 0:
            raise RiskInputError(f"quote {pair!r} must be a positive rate between two currencies")
        parsed.append((a, b, x))
        graph[a].append((b, x))        # 1 a = x b
        graph[b].append((a, 1.0 / x))  # 1 b = 1/x a

    rates = {base: 1.0}
    queue = deque([base])
    while queue:
        ccy = queue.popleft()
        for other, units_other_per_ccy in graph[ccy]:
            if other not in rates:
                # rate[other] (base per other) = rate[ccy] / (other per ccy)
                rates[other] = rates[ccy] / units_other_per_ccy
                queue.append(other)
    unreachable = set(graph) - set(rates)
    if unreachable:
        raise RiskInputError(f"no quote path from {base} to {sorted(unreachable)}")
    for a, b, x in parsed:
        implied = rates[a] / rates[b]
        if abs(implied / x - 1) > tolerance:
            raise RiskInputError(
                f"inconsistent quotes: {a}/{b} is {x} but other quotes imply {implied:.6g}")
    return FxRates.create(base, rates)


def value_portfolio(snapshot: PortfolioSnapshot, fx: FxRates) -> dict:
    """Holdings valued in their own currency and in the base currency, with checks."""
    if _code(snapshot.baseCurrency) != fx.base:
        raise RiskInputError(f"portfolio base {snapshot.baseCurrency} differs from FX base {fx.base}")
    rows, by_currency = [], defaultdict(float)
    for h in snapshot.holdings:
        local = h.quantity * h.price
        base_value = fx.convert(local, h.currency)
        # Round trip back to the holding currency must reproduce the local value.
        if not math.isclose(fx.convert(base_value, fx.base, h.currency), local,
                            rel_tol=1e-12, abs_tol=1e-9):
            raise RiskInputError(f"currency conversion for {h.symbol} does not round-trip")
        by_currency[_code(h.currency)] += base_value
        rows.append({"symbol": h.symbol, "currency": _code(h.currency), "localValue": local,
                     "rate": fx.rate(h.currency), "baseValue": base_value})
    total = math.fsum(r["baseValue"] for r in rows)
    for r in rows:
        r["weight"] = r["baseValue"] / total if total else 0.0
    checks = {
        "componentsSumToTotal": math.isclose(math.fsum(by_currency.values()), total,
                                             rel_tol=1e-12, abs_tol=1e-9),
        "weightsSumToOne": (math.isclose(math.fsum(r["weight"] for r in rows), 1.0, rel_tol=1e-12)
                            if total else True),
        "roundTrip": True,
    }
    return {
        "baseCurrency": fx.base,
        "totalValue": total,
        "holdings": rows,
        "currencyExposure": {c: {"baseValue": v, "weight": v / total if total else 0.0}
                             for c, v in sorted(by_currency.items())},
        "ratesUsed": {c: fx.rates[c] for c in sorted(by_currency)},
        "checks": checks,
    }


def to_base_prices(prices: Mapping[str, Sequence[float]], currencies: Mapping[str, str],
                   fx_history: Mapping[str, Sequence[float]], base: str) -> dict[str, list[float]]:
    """Convert local-currency price histories into the base currency, period by period.

    ``fx_history[ccy][t]`` is base units per one ``ccy`` at period ``t``. The base
    return then compounds the asset and currency returns:
    ``(1 + r_base) = (1 + r_local) * (1 + r_fx)``.
    """
    base = _code(base)
    out: dict[str, list[float]] = {}
    for symbol, series in prices.items():
        ccy = _code(currencies.get(symbol, base))
        p = np.asarray(series, dtype=float)
        if ccy == base:
            out[symbol] = p.tolist()
            continue
        if ccy not in {_code(c) for c in fx_history}:
            raise RiskInputError(f"no FX history for {ccy} (needed by {symbol})")
        rate = np.asarray(next(v for k, v in fx_history.items() if _code(k) == ccy), dtype=float)
        if rate.shape != p.shape:
            raise RiskInputError(f"FX history for {ccy} must match the length of {symbol}'s prices")
        if not np.all(np.isfinite(rate)) or np.any(rate <= 0):
            raise RiskInputError(f"FX history for {ccy} must be finite and positive")
        out[symbol] = (p * rate).tolist()
    return out
