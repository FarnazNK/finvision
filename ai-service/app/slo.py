"""Service goals (SLOs): what "working well" means, measured from data FinVision already records.

The System Health page and the hourly alert job both read this, so they cannot disagree.
"""
from __future__ import annotations

from datetime import date

SUCCESS_TARGET_PCT = 99.0
SPEED_TARGET_MS = 3000
# Rates are not published on weekends or holidays, so four quiet days in a row can be normal.
DATA_AGE_TARGET_DAYS = 5
MIN_REQUESTS = 100  # below this, one error would swing the result


def _goal(key: str, name: str, target: str, now: str | None, met: bool | None) -> dict:
    return {"key": key, "name": name, "target": target, "now": now,
            "status": "no_data" if met is None else "met" if met else "missed"}


def evaluate(requests: dict | None, rates_as_of: list[str | None], today: date) -> dict:
    """Each goal as met, missed or no_data. Missing data is never reported as met."""
    enough = bool(requests) and requests["requests"] >= MIN_REQUESTS
    # Exact counts, not the rounded rate, and shown rounded down: 98.996% must not pass as 99%.
    good = requests["requests"] - requests["serverErrors"] if enough else None
    success = None if good is None else 10_000 * good // requests["requests"] / 100
    speed = requests["p95Ms"] if enough else None
    # The oldest of the three exchange rates decides; one that was never saved means no data.
    age = (today - date.fromisoformat(min(rates_as_of))).days if rates_as_of and all(rates_as_of) else None
    return {"windowDays": 7, "goals": [
        _goal("success", "Requests answered without a server error", f"{SUCCESS_TARGET_PCT:g}% or more",
              None if success is None else f"{success:.2f}%", None if success is None else success >= SUCCESS_TARGET_PCT),
        _goal("speed", "95% of requests answered within", f"{SPEED_TARGET_MS / 1000:g} seconds or less",
              None if speed is None else f"{speed / 1000:.1f} seconds", None if speed is None else speed <= SPEED_TARGET_MS),
        _goal("data_age", "Age of the newest exchange rates", f"{DATA_AGE_TARGET_DAYS} days or less",
              None if age is None else f"{age} day{'' if age == 1 else 's'}", None if age is None else age <= DATA_AGE_TARGET_DAYS),
    ]}
