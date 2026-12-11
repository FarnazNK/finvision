"""Validated trade records and independent Python reference calculations."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
import math
import re
import random

MAX_TRADES = 10000


@dataclass(frozen=True)
class Trade:
    symbol: str
    timestamp: datetime
    price: float
    size: float

    def __post_init__(self):
        if not re.fullmatch(r"[A-Z][A-Z0-9.]{0,9}", self.symbol):
            raise ValueError("Invalid equity symbol")
        if self.timestamp.tzinfo is None or self.timestamp.utcoffset() is None:
            raise ValueError("Timestamp must be timezone-aware")
        if not all(math.isfinite(v) and 0 < v <= 1e12 for v in (self.price, self.size)):
            raise ValueError("Invalid price or size")


def synthetic(symbol="SPY", count=120):
    if not 1 <= count <= MAX_TRADES:
        raise ValueError("Invalid trade count")
    rng = random.Random(42)
    return [Trade(symbol, datetime.fromtimestamp(1735830000+i, timezone.utc),
                  round(100+rng.random(), 4), rng.randint(1, 100)) for i in range(count)]


def aggregate(trades):
    if not 1 <= len(trades) <= MAX_TRADES:
        raise ValueError("Invalid trade count")
    buckets = defaultdict(list)
    for trade in sorted(trades, key=lambda t: t.timestamp):
        minute = trade.timestamp.astimezone(timezone.utc).replace(second=0, microsecond=0)
        buckets[(trade.symbol, minute)].append(trade)
    result = []
    for (symbol, minute), rows in sorted(buckets.items()):
        prices = [t.price for t in rows]
        volume = math.fsum(t.size for t in rows)
        result.append({"symbol": symbol, "minute": minute.isoformat(), "open": prices[0],
                       "high": max(prices), "low": min(prices), "close": prices[-1],
                       "volume": volume, "vwap": math.fsum(t.price*t.size for t in rows)/volume,
                       "trades": len(rows)})
    return result
