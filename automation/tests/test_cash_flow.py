import json
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from pydantic import ValidationError

from automation.cash_flow import Moves, RatesUnavailable, ReviewRequest, cash_flow

SHARED = json.loads((Path(__file__).parents[2] / "fixtures" / "cash_flow_cases.json").read_text())
USD = [(date.fromisoformat(r["date"]), r["value"]) for r in SHARED["usd"]]


def make(case):
    return ReviewRequest(today=SHARED["today"], through=SHARED["through"], opening=Decimal(case["opening"]) / 100,
                         invoices=case["invoices"])


@pytest.mark.parametrize("case", SHARED["cases"], ids=lambda c: c["name"])
def test_matches_the_browser(case):
    request = make(case)
    late = {r.reference: SHARED["delayDays"] for r in request.invoices if r.direction == "receipt"}
    moves = {"coverage": Moves(), "late": Moves(late), "fx": Moves(rates_rise=True)}[case["check"]]
    result = cash_flow(request, {"USD": USD}, moves)
    assert {"balance": result.balance, "buffer": result.buffer, "firstGap": result.first_gap} == case["expected"]


def test_missing_rates_stop_the_check():
    with pytest.raises(RatesUnavailable):
        cash_flow(make(SHARED["cases"][0]), {})


def test_bad_input_is_refused():
    case = SHARED["cases"][0]
    row = case["invoices"][0]
    for change in ({"amount": "-1"}, {"amount": "1.234"}, {"currency": "JPY"}, {"due": "soon"}, {"direction": "pay"},
                   {"reference": "<!channel>"}):
        with pytest.raises(ValidationError):
            make({**case, "invoices": [{**row, **change}]})
    with pytest.raises(ValidationError):
        make({**case, "invoices": [row, {**row, "reference": row["reference"].lower()}]})
