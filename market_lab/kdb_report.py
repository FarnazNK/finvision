"""Run the q check on fresh Bank of Canada rates and save it for Quant Lab.

Needs a working `q` command. Nothing is saved unless q and Python agree.
Only results, dates and the kdb+ version are written; no licence details.
"""
import datetime as dt
import json
from pathlib import Path
import subprocess

from . import fx_exercise

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "market_lab" / "q" / "fx_check.q"
OUT = ROOT / "src" / "data" / "kdbCheck.json"
TOLERANCE = 1e-6


def run_q():
    done = subprocess.run(["q", str(SCRIPT), "-q"], cwd=ROOT, stdin=subprocess.DEVNULL,
                          capture_output=True, text=True, timeout=60)
    lines = [line for line in done.stdout.splitlines() if line.startswith("{")]
    if done.returncode or len(lines) != 1:
        raise SystemExit("The q script did not finish. Run: q market_lab/q/fx_check.q")
    return json.loads(lines[0])


def build(q, dates, columns, today):
    python = {name: {c: fx_exercise.answer(dates, prices)[name] for c, prices in columns.items()}
              for name in ("maxDrop", "annualVol")}
    start, end = (str(q[k]).replace(".", "-") for k in ("start", "end"))
    if (q["rows"], start, end) != (len(dates), dates[0], dates[-1]):
        raise SystemExit("q read different rows from Python. Nothing was saved.")
    for name, values in python.items():
        for c, value in values.items():
            if abs(q[name][c] - value) > TOLERANCE:
                raise SystemExit(f"q and Python disagree on {name} for {c}. Nothing was saved.")
    return {"ranOn": today, "version": f"{float(q['version']):.1f}", "rows": len(dates), "start": start, "end": end,
            "q": {name: q[name] for name in python}, "python": python}


def main():
    dates, columns = fx_exercise.download()
    report = build(run_q(), dates, columns, dt.date.today().isoformat())
    OUT.write_text(json.dumps(report, indent=2) + "\n")
    print(f"q and Python agree on all 6 results. Saved to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
