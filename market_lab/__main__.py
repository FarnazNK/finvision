"""Local-only market analytics CLI. Synthetic data is the default."""
import argparse
from datetime import datetime
import json
from market_lab.trades import aggregate, synthetic
from market_lab.alpaca import fetch_trades


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=["synthetic", "alpaca"], default="synthetic")
    parser.add_argument("--engine", choices=["python", "kx"], default="python")
    parser.add_argument("--symbol", default="SPY")
    parser.add_argument("--start")
    parser.add_argument("--end")
    parser.add_argument("--limit", type=int, default=120)
    args = parser.parse_args()
    try:
        if args.source == "alpaca":
            if not args.start or not args.end:
                raise ValueError("Historical start and end required")
            trades, partial = fetch_trades(args.symbol, datetime.fromisoformat(args.start),
                                           datetime.fromisoformat(args.end), args.limit)
        else:
            trades, partial = synthetic(args.symbol, args.limit), False
        if args.engine == "kx":
            from market_lab.kx_engine import compare_kx
            bars = compare_kx(trades)
        else:
            bars = aggregate(trades)
    except Exception as exc:
        # Avoid printing HTTP request headers or proprietary license details.
        parser.exit(1, f"Market lab failed ({type(exc).__name__}); check local setup, input and provider access.\n")
    print(json.dumps({"source": args.source, "feed": "iex" if args.source == "alpaca" else "synthetic",
                      "engine": args.engine, "single_page": args.source == "alpaca",
                      "more_pages_available": partial, "bars": bars}, allow_nan=False, indent=2))


if __name__ == "__main__":
    main()
