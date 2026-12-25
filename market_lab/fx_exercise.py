"""Download the published FX rates for the q exercise and print the answer key.

The key is calculated here with the standard library, independently of both q and
the FinVision risk engine, so your q results have something separate to agree with.
"""
import csv
import json
import math
from pathlib import Path
from statistics import stdev
import urllib.request

API = "https://finvision-api.vercel.app/api/markets/dataset?days=365&series="
SERIES = {"usd": "FXUSDCAD", "eur": "FXEURCAD", "gbp": "FXGBPCAD"}
OUT = Path(__file__).parent / "data" / "fx.csv"
AMOUNT = 5000


def fetch(series):
    with urllib.request.urlopen(API + series, timeout=60) as response:
        data = json.load(response)
    if data["series"] != series or data["source"] != "Bank of Canada":
        raise ValueError("Unexpected dataset")
    return {row["date"]: float(row["value"]) for row in data["observations"]}


def align(columns):
    """Keep only dates that every currency has; never fill a gap."""
    dates = sorted(set.intersection(*(set(c) for c in columns.values())))
    if len(dates) < 20:
        raise ValueError("Not enough shared dates")
    return dates, {name: [c[d] for d in dates] for name, c in columns.items()}


def answer(dates, prices):
    peak, worst, high, at = prices[0], 0.0, dates[0], (dates[0], dates[0])
    for day, price in zip(dates, prices):
        if price > peak:
            peak, high = price, day
        if 1 - price / peak > worst:
            worst, at = 1 - price / peak, (high, day)
    returns = [b / a - 1 for a, b in zip(prices, prices[1:])]
    return {"change": prices[-1] / prices[0] - 1, "maxDrop": worst, "peak": at[0], "trough": at[1],
            "annualVol": stdev(returns) * math.sqrt(252), "loss": AMOUNT * worst}


def download():
    """Fetch the shared daily rates and save them for q."""
    dates, columns = align({name: fetch(series) for name, series in SERIES.items()})
    OUT.parent.mkdir(exist_ok=True)
    with OUT.open("w", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["date", *columns])
        writer.writerows(zip(dates, *columns.values()))
    return dates, columns


def main():
    dates, columns = download()
    print(f"Saved {len(dates)} rows to {OUT}\n\nAnswer key ({dates[0]} to {dates[-1]}):")
    for name, prices in columns.items():
        a = answer(dates, prices)
        print(f"{name}  change {a['change']:+.4%}  maxDrop {a['maxDrop']:.4%}  annualVol {a['annualVol']:.4%}"
              f"  loss {a['loss']:.2f}  ({a['peak']} to {a['trough']})")


if __name__ == "__main__":
    main()
