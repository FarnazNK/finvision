"""The eval's copy of the browser must agree with the page on the example company."""
from datetime import date

from evals.calculator_browser import Calculator, Visit, check_answer

RATES = {"USD": 1.4394, "EUR": 1.5327, "GBP": 1.8361, "JPY": 0.00885}  # Bank of Canada, 2026-12-29


def test_forecast_matches_the_live_page_on_december_29():
    now = Calculator(date(2026, 12, 29), RATES).run()
    assert now.short.key == "payroll" and now.short.day == 16 and now.short_by == 282890  # CA$2,828.90 on January 14
    assert Calculator(date(2026, 12, 29), RATES).run(moved={"northwind": 14}).short.key == "payroll"


def test_answer_checks_follow_the_page():
    common = {"read": set(), "quote_asked": False, "said": ["How much is the Osaka bill?"], "fill": {}}
    assert check_answer({"text": "Osaka is unknown.", "basis": "general"}, steps=1, **common)[0] == "nothing_checked"
    assert check_answer({"text": "It is 12832 dollars.", "basis": "company"}, steps=1, **common)[0] == "number_not_found"
    assert check_answer({"text": "It is billed in yen.", "basis": "company"}, steps=1, **common)[1]["text"] == "It is billed in yen."


def test_a_visit_records_steps_like_the_browser():
    visit = Visit("What if Northwind pays 14 days late?", Calculator(date(2026, 12, 29), RATES))
    visit.carry_out({"tool": "test_scenario", "late_customer": "northwind", "late_days": 14, "rate_rise_percent": 0})
    assert visit.taken[-1]["short"] == "payroll" and visit.body()["short"] == "payroll"
    old = {"tool": "answer", "text": "You are short when paying Payroll.", "basis": "company"}
    assert visit.carry_out(old) is None and visit.taken[-1]["outcome"] == "test_left_out"
    new = {**old, "text": "You are {test1_short_by} short on {test1_short_date}, when paying Payroll."}
    assert visit.carry_out(new)["text"] == "You are CA$2,828.90 short on January 14, when paying Payroll."
