"""Optional licensed in-process PyKX adapter; no IPC listener or arbitrary q input."""
from datetime import timezone
import math
from market_lab.trades import aggregate, MAX_TRADES

# Fixed q expression. User values are typed arguments, never q source.
Q_AGGREGATE = """{[s;t;p;v]
  x:([]sym:s;ts:t;price:p;size:v);
  x:`ts xasc x;
  0!select open:first price,high:max price,low:min price,close:last price,
    volume:sum size,vwap:size wavg price,trades:count i by sym,minute:0D00:01 xbar ts from x
}"""


def compare_kx(trades):
    if not 1 <= len(trades) <= MAX_TRADES:
        raise ValueError("Invalid trade count")
    import pykx as kx
    import numpy as np
    expected = aggregate(trades)
    timestamps = np.array([t.timestamp.astimezone(timezone.utc).replace(tzinfo=None)
                           for t in trades], dtype="datetime64[ns]")
    result = kx.q(Q_AGGREGATE, kx.SymbolVector([t.symbol for t in trades]),
                  kx.TimestampVector(timestamps), kx.FloatVector([t.price for t in trades]),
                  kx.FloatVector([t.size for t in trades])).pd()
    rows = result.to_dict("records")
    if len(rows) != len(expected):
        raise RuntimeError("q/Python bucket count differs")
    from datetime import datetime
    actual = []
    for row in rows:
        symbol = row["sym"]
        if isinstance(symbol, bytes):
            symbol = symbol.decode("ascii")
        minute = row["minute"].to_pydatetime()
        minute = minute.replace(tzinfo=timezone.utc) if minute.tzinfo is None else minute.astimezone(timezone.utc)
        actual.append({"symbol": str(symbol), "minute": minute.isoformat(),
                       **{k: float(row[k]) for k in ("open","high","low","close","volume","vwap")},
                       "trades": int(row["trades"])})
    actual.sort(key=lambda r: (r["symbol"], r["minute"]))
    for a, b in zip(actual, expected):
        if (a["symbol"], a["minute"], a["trades"]) != (b["symbol"], b["minute"], b["trades"]):
            raise RuntimeError("q/Python bucket identity differs")
        if any(not math.isclose(a[k], b[k], rel_tol=1e-10, abs_tol=1e-10)
               for k in ("open","high","low","close","volume","vwap")):
            raise RuntimeError("q/Python numerical comparison failed")
    return actual
