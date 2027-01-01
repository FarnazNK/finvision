"""Fixes for the Calculator agent cases that failed on the live site (evals/calculator_cases.json).

Each test is the deterministic part of a live eval case: what the agent must be told so
the model can answer correctly. The live run itself is `python -m evals.calculator_live`.
"""
from app import way_out


def request(*steps, short="payroll", question="What if Northwind pays 14 days late?"):
    return way_out.WayOutRequest(short=short, question=question, open=list(way_out.ITEMS), steps=list(steps))


def scenario(late="northwind", days=14, short="payroll"):
    return {"tool": "test_scenario", "late_customer": late, "late_days": days, "rate_rise_percent": 0, "short": short}


def observed(req):
    return way_out.observe(req.steps[-1], req)


# northwind_late: the answer blamed Northwind for a shortfall that happens anyway.
def test_a_scenario_says_when_the_shortfall_happens_without_the_change():
    result = observed(request(scenario()))
    assert result["result"] == "short" and result["when_paying"] == "Payroll"
    assert result["short_without_change"] == "payroll"
    assert result["caused_by_change"] is False


def test_a_scenario_says_when_the_late_customer_pays_after_the_shortfall():
    assert observed(request(scenario("northwind")))["late_customer_pays_after_shortfall"] is True
    assert observed(request(scenario("maple")))["late_customer_pays_after_shortfall"] is False
    # From the items' days, not from a list of names: Calder pays on day 46, Payroll is due on day 16.
    assert observed(request(scenario("calder")))["late_customer_pays_after_shortfall"] is True
    assert observed(request(scenario("maple", short="brandt"), short="brandt"))["late_customer_pays_after_shortfall"] is False
    assert "late_customer_pays_after_shortfall" not in observed(request(scenario("all")))


def test_a_scenario_that_creates_a_shortfall_says_so():
    result = observed(request(scenario("northwind", short="brandt"), short=None))
    assert result["short_without_change"] is None and result["caused_by_change"] is True
    covered = observed(request(scenario("northwind", short=None), short=None))
    assert covered["result"] == "every bill is covered" and list(covered["placeholders"]) == ["{test1_lowest}", "{test1_lowest_date}"]


# all_late: the answer blamed Payroll and gave no amount, because a what-if came back without its own figures.
def test_each_what_if_offers_its_own_figures_and_names_the_bill():
    req = request(scenario("northwind"), scenario("all", 30, short="hengda"), question="What if everyone pays 30 days late?")
    assert "{test1_short_by}" in way_out.observe(req.steps[0], req)["placeholders"]
    last = observed(req)
    assert last["when_paying"] == "Hengda Components (Shenzhen)" and last["caused_by_change"] is True
    assert list(last["placeholders"])[:2] == ["{test2_short_by}", "{test2_short_date}"]


def test_an_accepted_plan_names_the_companies_still_to_check():
    plan = {"tool": "test_plan", "item": "northwind", "action": "early", "days": 10, "document": "northwind-terms", "outcome": "covered"}
    told = observed(request(plan, question="What should I do about the shortfall?"))
    assert "hengda" in told and "northwind" not in told


# osaka_cad: the model saw no currency, answered "general" while naming Osaka, and was rejected three times.
def test_items_list_their_currency_but_never_an_amount():
    rows = observed(request({"tool": "list_items"}, question="How much is the Osaka bill in CAD?"))
    osaka = next(row for row in rows if row["item"] == "osaka")
    assert osaka["currency"] == "JPY"
    for row, item in zip(rows, way_out.ITEMS.values()):
        assert item["amount"] not in str(row)
    assert osaka["amount"].startswith("{osaka_cad}")


def test_a_rejected_general_answer_after_checking_says_to_use_basis_company():
    req = request({"tool": "list_items"}, {"tool": "answer", "outcome": "nothing_checked"},
                  question="How much is the Osaka bill in CAD?")
    told = observed(req)
    assert '"company"' in told and "basis" in told
    assert "day-by-day" in told  # where the page shows each amount in Canadian dollars
