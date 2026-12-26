from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

import app.main as main
from app.slo import evaluate

TODAY = date(2026, 12, 26)
RATES = ["2026-12-24"] * 3


def statuses(requests, rates=RATES):
    return [goal["status"] for goal in evaluate(requests, rates, TODAY)["goals"]]


def observed(count=500, errors=0.0, p95=1000.0):
    return {"requests": count, "serverErrors": round(count * errors / 100), "p95Ms": p95}


@pytest.mark.parametrize("requests,rates,expected", [
    (observed(), RATES, ["met", "met", "met"]),
    (observed(errors=1.0, p95=3000), ["2026-12-21"] * 3, ["met", "met", "met"]),      # exactly on target
    (observed(errors=1.4, p95=3001), ["2026-12-24", "2026-12-20", "2026-12-24"], ["missed"] * 3),
    (observed(count=99, errors=50), RATES, ["no_data", "no_data", "met"]),
    (None, ["2026-12-24", None, "2026-12-24"], ["no_data"] * 3),
])
def test_goals(requests, rates, expected):
    assert statuses(requests, rates) == expected


def test_a_near_miss_is_not_rounded_up():
    goal = evaluate({"requests": 100_000, "serverErrors": 1_004, "p95Ms": 1.0}, RATES, TODAY)["goals"][0]
    assert (goal["status"], goal["now"]) == ("missed", "98.99%")


def test_endpoint_without_a_database_claims_nothing(monkeypatch):
    monkeypatch.setattr(main, "telemetry_store", None)
    monkeypatch.setattr(main, "_archive_entry", lambda key: None)
    goals = TestClient(main.app).get("/api/system/slo").json()["goals"]
    assert {goal["status"] for goal in goals} == {"no_data"} and all(goal["now"] is None for goal in goals)


def test_endpoint_survives_a_database_fault(monkeypatch):
    class Broken:
        def summary(self):
            raise OperationalError("x", {}, Exception("down"))
        def record(self, *args, **kwargs):
            pass
    monkeypatch.setattr(main, "telemetry_store", Broken())
    monkeypatch.setattr(main, "_archive_entry", lambda key: {"payload": {"observations": [{"date": "2026-01-02"}]}})
    goals = TestClient(main.app).get("/api/system/slo").json()["goals"]
    assert [goal["status"] for goal in goals][:2] == ["no_data"] * 2 and goals[2]["now"]
