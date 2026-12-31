# First q exercise: the biggest drop in real exchange rates

Calculate in q what [Currency risk](https://farnaznk.github.io/finvision/currency-risk) shows, using the same Bank of Canada rates. The site and a separate Python answer key let you check your work. The site does not run q. It shows a saved, dated q result, and lets you paste the output of [`crosscheck.q`](../market_lab/q/crosscheck.q) to compare all 18 currencies.

## 1. Install KDB-X (free Community Edition)

1. Register at the [KX Developer Center](https://developer.kx.com/products/kdb-x/install). It gives you an install command that already contains your personal license key.
2. Open a terminal:
   - **Windows:** install WSL first (`wsl --install` in PowerShell as administrator, then restart), open Ubuntu and run `sudo apt install curl unzip`.
   - **Linux:** install `curl` and `unzip`.
   - **Mac:** use Terminal; both are already installed.
3. Paste the install command, then type `q`. Test with `1+1` and leave with `\\`.

Never commit or share the license key. See the [official guide](https://code.kx.com/kdb-x/get_started/kdb-x-install.html) if a step fails.

## 2. Get the data and the answer key

From the repository root (inside WSL on Windows):

```bash
python3 -m market_lab.fx_exercise
```

This saves `market_lab/data/fx.csv` (not committed) and prints the answers.

## 3. Write it in q

Start `q` in the repository root and work through these. In q, `%` divides and expressions run right to left.

| Task | Useful q |
| --- | --- |
| Load the CSV into a table called `fx` | `0:`, types `"DFFF"` |
| Total change for the euro | `first`, `last` |
| Highest rate seen so far, for every day | `maxs` |
| Biggest drop: one minus price divided by that running high | `max` |
| Daily returns | `prev`, `1_` |
| Annualized volatility | `sdev`, `sqrt` |
| Loss on 5,000 CAD for all three currencies | `each` |
| Dates when the drop started and ended | `?` (find) |

Compare with the answer key, then with [the solution](../market_lab/q/fx_solution.q).

## 4. Show it on the site

`python3 -m market_lab.kdb_report` downloads fresh rates, runs `market_lab/q/fx_check.q`, and saves the result for Currency risk and Quant Lab only if q and Python agree. Commit `src/data/kdbCheck.json` on a branch to publish it.

## 5. Explain it out loud

Interviewers ask why, not just how:

- Why use `maxs` instead of `max`?
- Why `sdev` and not `dev`?
- Why is a missing date dropped instead of filled?
- This table has about 250 rows. When would kdb+ beat Python?

Next: the one-minute OHLCV and VWAP query in the [market data lab](market-data-lab.md).
