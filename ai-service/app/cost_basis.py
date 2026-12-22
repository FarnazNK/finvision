"""Answers about saved holdings when verified market prices are unavailable.

Only what the user paid is known here, so nothing is described as a market
value, gain or daily move, and no model is called.
"""
from __future__ import annotations

from typing import Sequence

from . import analytics, guardrails
from .persistence import HoldingRecord
from .schemas import Citation, InsightsResponse, PortfolioSnapshot

TOOL = "get_cost_basis"
GUARDRAIL = "unavailable:market_prices"
NOTICE = (
    "Verified market prices are unavailable right now, so I can't give current value, "
    "gains or today's moves."
)


def cost_basis_answer(question: str, records: Sequence[HoldingRecord]) -> InsightsResponse:
    """``records`` must be non-empty and in USD."""
    # Screening reads names and symbols only; the price is never reported.
    snapshot = PortfolioSnapshot(holdings=[
        {"id": str(r.id), "symbol": r.symbol, "name": r.name, "assetClass": r.asset_class,
         "quantity": r.quantity, "costBasis": r.cost_basis, "price": r.cost_basis,
         "dayChangePct": 0.0, "currency": r.currency}
        for r in records
    ])
    reason = guardrails.screen_question(question, snapshot).reason
    if reason is not None and reason != "advice":
        return InsightsResponse(answer=guardrails.REFUSALS[reason], model="guardrail",
                                guardrail=f"refused:{reason}")
    summary = analytics.cost_basis_by_position(snapshot)
    largest = "; ".join(
        f"{row['symbol']} {row['cost']:,.2f} USD ({row['share'] * 100:.1f}%)"
        for row in summary["largest"]
    )
    body = (f"Based on what you paid, your saved holdings cost {summary['totalCost']:,.2f} USD "
            f"in total. Largest by cost: {largest}.")
    check = guardrails.verify_numbers(body, [(TOOL, summary)], snapshot)
    if not check.ok:  # e.g. an all-digit ticker; never show an unverified figure
        body, check = "", guardrails.Verification()
    prefix = guardrails.REFUSALS["advice"] + " " if reason == "advice" else ""
    return InsightsResponse(
        answer=f"{prefix}{NOTICE} {body}".strip(),
        citations=[Citation(kind="metric", ref=TOOL), *check.citations],
        model="deterministic",
        guardrail="refused:advice" if reason == "advice" else GUARDRAIL,
    )
