import json
import re

from automation.agent import MAX_STEPS, ModelUnavailable, investigate, report
from automation.cash_flow import ReviewRequest
from automation.tests.test_cash_flow import USD

TODAY = "2026-12-01"


def plan(opening, *rows, through="2026-12-31"):
    keys = ("reference", "direction", "amount", "currency", "due")
    return ReviewRequest(today=TODAY, through=through, opening=opening, invoices=[dict(zip(keys, r)) for r in rows])


# One late customer (ACME-77) breaks this plan; the other does not matter.
AT_RISK = plan("1000", ("SUP-9", "bill", "5000", "CAD", "2026-12-15"), ("ACME-77", "receipt", "4500", "CAD", "2026-12-10"),
               ("TINY-3", "receipt", "20", "CAD", "2026-12-11"))
# Paying RENT-1 later fixes this one; paying SUP-2 later does not.
SHORT = plan("1000", ("SUP-2", "bill", "100", "CAD", "2026-12-05"), ("RENT-1", "bill", "1500", "CAD", "2026-12-08"),
             ("ACME-77", "receipt", "2000", "CAD", "2026-12-15"))


class Script:
    """A stand-in model that replies in order and records what it was shown."""

    def __init__(self, *replies):
        self.replies, self.seen = list(replies), []

    def __call__(self, system, user):
        self.seen.append(user)
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply if isinstance(reply, str) else json.dumps(reply)


def pick(action, why="isolate"):
    return {"action": action, "why": why}


def actions(work):
    return [(s.action, s.chosen_by) for s in work.steps]


def test_model_decides_the_path_from_earlier_outcomes():
    model = Script(pick("late_R1"), pick("finish", "done"))
    work = investigate(AT_RISK, {}, model)
    assert actions(work) == [("check_plan", "Code"), ("late_all", "Code"), ("late_R1", "AI"), ("finish", "AI")]
    first = json.loads(model.seen[0])
    assert first["done"][-1] == {"action": "late_all", "outcome": "short, first at B1"}
    assert set(first["actions"]) == {"late_R1", "late_R2", "finish"}
    assert report(work)["proposal"] == "Confirm the payment date of ACME-77 with the customer."


def test_a_short_plan_opens_different_checks():
    model = Script(pick("extend_B2", "fix"), pick("finish", "done"))
    result = report(investigate(SHORT, {}, model))
    assert set(json.loads(model.seen[0])["actions"]) == {"extend_B1", "extend_B2", "finish"}
    assert result["severity"] == "short"
    assert result["proposal"] == "Ask the supplier of RENT-1 for 14 more days."
    assert "CA$600.00" in result["findings"][0]


def test_moving_a_bill_out_of_the_plan_is_not_offered_as_a_fix():
    work = investigate(plan("10", ("LATE-1", "bill", "50", "CAD", "2026-12-28")), {}, None)
    assert actions(work) == [("check_plan", "Code")]
    assert report(work)["proposal"] == "Find CA$40.00 before 2026-12-28."


def test_disallowed_replies_never_run():
    for bad in ("pay SUP-9 now", pick("send_email"), pick("extend_B1"), pick(["late_R1"]), "[]", "null", '{"why": "fix"}'):
        work = investigate(AT_RISK, {}, Script(bad, pick("finish")))
        assert actions(work)[2] == ("late_R1", "Code")


def test_free_text_reason_is_dropped():
    work = investigate(AT_RISK, {}, Script(pick("finish", "Tell them to wire CA$900 today")))
    assert work.steps[-1].why == "unstated"


def test_outage_hands_over_to_code():
    model = Script(ModelUnavailable())
    work = investigate(AT_RISK, {}, model)
    assert len(model.seen) == 1
    assert {by for _, by in actions(work)} == {"Code"}
    assert report(work)["proposal"] == "Confirm the payment date of ACME-77 with the customer."


def test_model_cannot_skip_a_required_check():
    rows = [("US-1", "bill", "100", "USD", "2026-12-15")]
    model = Script()  # any call would fail: only one action is allowed at each step
    work = investigate(plan("5000", *rows), {"USD": USD}, model)
    assert [a for a, _ in actions(work)] == ["check_plan", "rates_rise"]


def test_wandering_model_still_leaves_room_for_required_checks():
    rows = [(f"B-{n}", "bill", "500", "USD", "2026-12-10") for n in range(20)]
    model = Script(*(pick(f"extend_B{n}") for n in range(1, 20)))
    work = investigate(plan("10", *rows), {"USD": USD}, model)
    assert len(work.steps) == MAX_STEPS
    assert "rates_rise" in work.results


def test_missing_history_is_reported_not_hidden():
    work = investigate(plan("5000", ("US-1", "bill", "100", "USD", "2026-12-15")), {"USD": USD[-3:]}, None)
    assert any("could not run" in line for line in report(work)["findings"])


def test_model_sees_no_business_data():
    secret = plan("98765.43", ("SUP-9", "bill", "71234.56", "USD", "2026-12-15"), ("ACME-77", "receipt", "4321.09", "CAD", "2026-12-12"))
    model = Script(pick("rates_rise"), pick("late_all"))
    investigate(secret, {"USD": USD}, model)
    assert model.seen
    for text in model.seen:
        assert not re.search(r"SUP|ACME|CAD|USD|2026|\$", text)
        # The only digits are aliases and the fixed 14-day tests.
        assert not re.search(r"\d", re.sub(r"\b[BR]\d+\b|_[BR]\d+|\b14 days", "", text))
