"""Bounded keyless Bank of Canada exchange-rate observations; no simulated fallback."""
from datetime import date, timedelta
from functools import lru_cache
import math

import httpx

URL = "https://www.bankofcanada.ca/valet/observations/FXUSDCAD,FXEURCAD/json"


def normalize_observations(payload: dict) -> list[dict]:
    rows = {}
    for row in payload["observations"]:
        day = date.fromisoformat(row["d"]).isoformat()
        if not all(row.get(key, {}).get("v") not in (None, "") for key in ("FXUSDCAD", "FXEURCAD")):
            continue
        usd, eur = (float(row[key]["v"]) for key in ("FXUSDCAD", "FXEURCAD"))
        if day in rows or not all(math.isfinite(x) and x > 0 for x in (usd, eur)):
            raise ValueError("invalid exchange rate observation")
        rows[day] = {"date": day, "USD": usd, "EUR": eur}
    if not 30 <= len(rows) <= 400:
        raise ValueError("unexpected observation count")
    return [rows[day] for day in sorted(rows)]


@lru_cache(maxsize=2)
def fetch_public_fx(today: date) -> dict:
    response = httpx.get(URL, params={"start_date": (today-timedelta(days=365)).isoformat(),
                                     "end_date": today.isoformat()}, timeout=8)
    response.raise_for_status()
    return {"source": "Bank of Canada Valet", "observations": normalize_observations(response.json())}
