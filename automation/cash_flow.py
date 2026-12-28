"""The browser's cash-flow check, for runs that have no browser.

`src/features/invoices/cashFlow.ts` is the original. Both must return the same cents for
`fixtures/cash_flow_cases.json`; tests on each side read that file.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Currency = Literal["CAD", "USD", "EUR", "GBP"]


class Invoice(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reference: str = Field(min_length=1, max_length=60, pattern=r"^[\w./# -]+$")
    direction: Literal["bill", "receipt"]
    amount: Decimal = Field(gt=0, le=Decimal("1e9"), decimal_places=2)
    currency: Currency
    due: date


class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    today: date
    through: date
    opening: Decimal = Field(ge=0, le=Decimal("1e9"), decimal_places=2, description="Available cash in CAD")
    invoices: list[Invoice] = Field(min_length=1, max_length=50)

    @field_validator("invoices")
    @classmethod
    def unique_references(cls, rows: list[Invoice]) -> list[Invoice]:
        keys = [row.reference.strip().lower() for row in rows]
        if len(set(keys)) != len(keys) or "" in keys:
            raise ValueError("Each invoice needs its own reference; check for a repeated invoice")
        return rows

    @model_validator(mode="after")
    def dates_in_order(self):
        if not self.today <= self.through <= self.today + timedelta(days=366):
            raise ValueError("'through' must be within a year after 'today'")
        return self


class RatesUnavailable(Exception):
    """Recent published rates are missing, so the check must stop."""


def cents(amount: Decimal, rate: float = 1.0) -> int:
    """Rounds halves up on floats, exactly as JavaScript's Math.round does in the browser."""
    return math.floor(float(amount) * rate * 100 + 0.5)


def worst_rise(rates: list[tuple[date, float]], amount: Decimal, days: int) -> int | None:
    """Largest rise in cost over `days` in the published history, or None without enough of it."""
    worst, end = None, 0
    for start, value in rates:
        due = start + timedelta(days=days)
        if due > rates[-1][0]:
            break
        while end + 1 < len(rates) and rates[end + 1][0] <= due:
            end += 1
        if (due - rates[end][0]).days > 4:
            continue
        rise = cents(amount, rates[end][1]) - cents(amount, value)
        worst = rise if worst is None else max(worst, rise)
    return worst


@dataclass(frozen=True)
class Moves:
    """What a scenario changes: days added to an invoice's date, and whether rates rise."""
    delays: dict[str, int] = field(default_factory=dict)
    rates_rise: bool = False


@dataclass(frozen=True)
class Result:
    balance: int
    buffer: int  # extra cash needed to stay at or above zero
    first_gap: str | None  # the bill that first takes the balance below zero
    gap_date: date | None


def cash_flow(request: ReviewRequest, rates: dict[str, list[tuple[date, float]]], moves: Moves = Moves()) -> Result:
    events = []
    for row in request.invoices:
        when = row.due + timedelta(days=moves.delays.get(row.reference, 0))
        if when <= request.through:
            events.append((when, row.direction == "receipt", row))
    # Bills settle before incoming payments on the same day; the sort keeps input order for ties.
    events.sort(key=lambda event: event[:2])
    balance = lowest = cents(request.opening)
    gap = None
    for when, receipt, row in events:
        value = _price(row, rates, request.today, moves.rates_rise)
        balance += value if receipt else -value
        lowest = min(lowest, balance)
        if balance < 0 and gap is None:
            gap = (row.reference, when)
    return Result(balance, max(0, -lowest), *(gap or (None, None)))


def _price(row: Invoice, rates: dict, today: date, rise: bool) -> int:
    if row.currency == "CAD":
        return cents(row.amount)
    history = rates.get(row.currency)
    if not history:
        raise RatesUnavailable(f"Recent {row.currency} rates are unavailable")
    price = cents(row.amount, history[-1][1])
    days = (row.due - today).days
    if not rise or row.direction == "receipt" or days <= 0:
        return price
    extra = worst_rise(history, row.amount, days)
    if extra is None:
        raise RatesUnavailable(f"Not enough {row.currency} history for {row.reference}")
    return price + max(0, extra)
