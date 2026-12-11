"""Read-only, explicit IEX feed; no brokerage or order endpoint."""
import json
import os
import re
from datetime import datetime, timezone
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler
from market_lab.trades import Trade, MAX_TRADES


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_trades(symbol, start, end, limit=1000):
    if not re.fullmatch(r"[A-Z][A-Z0-9.]{0,9}", symbol):
        raise ValueError("Invalid equity symbol")
    if not 1 <= limit <= MAX_TRADES:
        raise ValueError("Invalid trade limit")
    if any(t.tzinfo is None or t.utcoffset() is None for t in (start, end)):
        raise ValueError("Use timezone-aware dates")
    if not 0 < (end-start).total_seconds() <= 86400 or end > datetime.now(timezone.utc):
        raise ValueError("Use a historical window of at most 24 hours")
    key = os.getenv("APCA_API_KEY_ID")
    secret = os.getenv("APCA_API_SECRET_KEY")
    if not key or not secret:
        raise ValueError("Configure free Alpaca credentials locally")
    query = urlencode({"symbols": symbol, "start": start.isoformat(), "end": end.isoformat(),
                       "feed": "iex", "limit": limit, "sort": "asc"})
    request = Request("https://data.alpaca.markets/v2/stocks/trades?" + query,
                      headers={"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret,
                               "Accept": "application/json"})
    opener = build_opener(ProxyHandler({}), NoRedirect())
    with opener.open(request, timeout=10) as response:
        raw = response.read(4_000_001)
    if len(raw) > 4_000_000:
        raise ValueError("Market response exceeds limit")
    payload = json.loads(raw)
    rows = (payload.get("trades") or {}).get(symbol) or []
    if len(rows) > limit:
        raise ValueError("Unexpected provider response size")
    trades = [Trade(symbol, datetime.fromisoformat(row["t"].replace("Z", "+00:00")),
                    float(row["p"]), float(row["s"])) for row in rows]
    if any(not start <= t.timestamp <= end for t in trades):
        raise ValueError("Provider returned trades outside requested interval")
    # A single bounded page, not a complete historical download.
    return trades, bool(payload.get("next_page_token"))
