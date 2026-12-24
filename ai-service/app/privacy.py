"""Privacy firewall: the model never sees the customer's figures.

The problem this solves
-----------------------
Sending a customer's holdings, balances and transactions to a third-party model
provider is what stops most financial AI projects in legal, compliance and
vendor-risk review. FinVision's design makes it avoidable: the model never
calculates (analytics are deterministic Python), so it never needs the numbers.

How it works
------------
1. **Mask.** Before anything reaches the model, every customer-derived value
   (amounts, weights, percentages, dates) is swapped for a placeholder such as
   ``{{F3}}``. The model gets only non-sensitive structure: public ticker
   symbols, asset classes, ranks, gain/loss direction and coarse size words.
2. **Write.** The model writes its answer using the placeholders.
3. **Validate.** The draft is rejected if it contains any figure of its own
   (it has none to copy, so any number would be invented) or an unknown
   placeholder. The model gets one retry, then the service answers
   deterministically, as before.
4. **Render.** The server replaces each placeholder with the real, formatted
   value. Citations come from the placeholder map, so each number is tied to the
   exact tool and field it came from.

Signed values are rendered as magnitudes ("1,200.00 USD") with a separate
``direction`` field ("gain"/"loss"), so the prose and the number never disagree
about the sign.

The user's question is masked the same way (``mask_question``): amounts,
percentages, dates and long digit runs such as account numbers typed into the
question become ``{{Q1}}``-style placeholders before it is sent.

Personal identifiers typed into the question (emails, phone numbers, SSN/SIN,
card, IBAN and account numbers) are removed by ``redact_pii`` in both data modes.

What still reaches the model
----------------------------
Masking covers figures, not everything. The model still receives public ticker
symbols, asset classes, ranks and size words, and the words of the question
(for example "my brokerage account at Example Bank"). Free-text names or
descriptions a user types are not detected. Claims about this mode should say
"customer figures", not "customer data".

``FINVISION_MODEL_DATA=full`` restores the previous behaviour (raw figures sent
to the model) for comparison. The default is ``masked``.
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import Any, Literal

from .schemas import Citation, PortfolioSnapshot

DataPolicy = Literal["masked", "full"]

_TOKEN = re.compile(r"\{\{([FDQ]\d{1,4})\}\}")

# Personal identifiers a user might type into a question. None of them helps answer a
# portfolio question, so they are removed (not placeholdered) in every data mode.
# Order matters: more specific formats first, so a card number is not half-eaten as a phone.
_PII_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("EMAIL", re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")),
    ("IBAN", re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b")),
    ("CARD", re.compile(r"(?<![\w.])\d{4}(?:[ -]?\d{4}){2}[ -]?\d{1,7}(?![\w.])")),
    ("SSN", re.compile(r"(?<![\w.])\d{3}-\d{2}-\d{4}(?![\w.])")),
    ("PHONE", re.compile(
        r"(?<![\w.])(?:\+?\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w.])")),
    ("SIN", re.compile(r"(?<![\w.])\d{3}[ -]\d{3}[ -]\d{3}(?![\w.])")),
    ("ACCOUNT", re.compile(
        r"(?i)\b(?:account|acct|a/c|routing|transit|member|client)\s*"
        r"(?:number|no\.?|num|id|#)?\s*[:#]?\s*"
        r"(?:\d[\d -]{2,}\d|[A-Z]{0,4}\d[A-Z0-9-]{3,})\b")),
)


def redact_pii(text: str) -> str:
    """Remove emails, phone numbers, SSN/SIN, card, IBAN and account numbers."""
    for kind, pattern in _PII_PATTERNS:
        text = pattern.sub(f"[REDACTED_{kind}]", text)
    return text


def data_policy() -> DataPolicy:
    value = os.getenv("FINVISION_MODEL_DATA", "masked").strip().lower()
    return "full" if value == "full" else "masked"


@dataclass
class _Value:
    tool: str
    path: str
    raw: Any
    display: str


@dataclass
class MaskingSession:
    """Placeholder registry for one request. Never leaves the server."""

    currency: str
    values: dict[str, _Value] = field(default_factory=dict)

    def _add(self, prefix: str, tool: str, path: str, raw: Any, display: str) -> str:
        token = f"{prefix}{len(self.values) + 1}"
        self.values[token] = _Value(tool, path, raw, display)
        return "{{" + token + "}}"

    def money(self, tool: str, path: str, value: float) -> str:
        return self._add("F", tool, path, value, f"{abs(value):,.2f} {self.currency}")

    def percent(self, tool: str, path: str, fraction: float, decimals: int = 1) -> str:
        return self._add("F", tool, path, fraction, f"{abs(fraction) * 100:.{decimals}f}%")

    def date(self, tool: str, path: str, value: str) -> str:
        return self._add("D", tool, path, value, value)

    def asked(self, written: str) -> str:
        """A figure the user typed into the question; rendered back as written."""
        return self._add("Q", "question", "question", written, written)


def mask_question(question: str, snapshot: PortfolioSnapshot, session: MaskingSession) -> str:
    """Replace figures the user typed (amounts, percentages, dates, account-like
    digit runs) with ``{{Qn}}`` placeholders. Small bare counts ("top 3") and
    ticker symbols that contain digits ("3988.HK") are left as written."""
    from .guardrails import _DATE, _MAX_BARE_COUNT, _NUMBER  # avoid import cycle

    out = _DATE.sub(lambda m: session.asked(m.group()), question)
    keep = [m.span() for h in snapshot.holdings
            for m in re.finditer(rf"(?<![\w.]){re.escape(h.symbol)}(?![\w])", out, re.I)]

    def overlaps_symbol(span: tuple[int, int]) -> bool:
        return any(span[0] < end and start < span[1] for start, end in keep)

    def number(m: re.Match) -> str:
        if overlaps_symbol(m.span()):
            return m.group()
        bare = not (m.group("cur") or m.group("dec") or m.group("suf") or "," in m.group("int"))
        if bare and int(m.group("int")) <= _MAX_BARE_COUNT:
            return m.group()
        written = m.group().strip()
        token = session.asked(written)
        return m.group().replace(written, token, 1)

    return _NUMBER.sub(number, out)


def _direction(value: float, up: str, down: str) -> str:
    if value > 0:
        return up
    if value < 0:
        return down
    return "flat"


def _size(weight: float) -> str:
    # Coarse words only, so the model can judge concentration without a figure.
    if weight >= 0.5:
        return "majority"
    if weight >= 0.2:
        return "large"
    if weight >= 0.05:
        return "moderate"
    return "small"


def mask_tool_output(tool: str, out: Any, session: MaskingSession) -> Any:
    """Whitelisted, placeholder-only view of a tool result for the model."""
    s = session
    if tool == "get_portfolio_summary":
        return {
            "marketValue": s.money(tool, "marketValue", out["marketValue"]),
            "costBasis": s.money(tool, "costBasis", out["costBasis"]),
            "unrealized": s.money(tool, "unrealized", out["unrealized"]),
            "unrealizedPct": s.percent(tool, "unrealizedPct", out["unrealizedPct"], 2),
            "direction": _direction(out["unrealized"], "gain", "loss"),
        }
    if tool == "get_allocation":
        ranked = sorted(out.items(), key=lambda kv: kv[1], reverse=True)
        return {"allocation": [
            {"rank": i + 1, "assetClass": cls,
             "weight": s.percent(tool, cls, weight), "size": _size(weight)}
            for i, (cls, weight) in enumerate(ranked)
        ]}
    if tool == "get_concentration":
        return {"positions": [
            {"rank": i + 1, "symbol": row["symbol"],
             "weight": s.percent(tool, f"[{row['symbol']}].weight", row["weight"]),
             "marketValue": s.money(tool, f"[{row['symbol']}].marketValue", row["marketValue"]),
             "size": _size(row["weight"])}
            for i, row in enumerate(out)
        ]}
    if tool == "get_top_movers":
        def side(name: str) -> list[dict]:
            return [
                {"rank": i + 1, "symbol": row["symbol"],
                 "dayChange": s.percent(
                     tool, f"{name}[{row['symbol']}].dayChangePct", row["dayChangePct"], 2),
                 "direction": _direction(row["dayChangePct"], "up", "down")}
                for i, row in enumerate(out[name])
            ]
        return {"gainers": side("gainers"), "losers": side("losers")}
    if tool == "get_recent_activity":
        return {"transactions": [
            {"recency": i + 1, "date": s.date(tool, f"[{i}].date", row["date"]),
             "type": row["type"], "symbol": row["symbol"],
             "amount": s.money(tool, f"[{i}].amount", row["amount"]),
             "direction": _direction(row["amount"], "inflow", "outflow"),
             "status": row["status"]}
            for i, row in enumerate(out)
        ]}
    if tool == "fx_loss_check":
        return {
            "amount": s.money(tool, "amount", out["amount"]),
            "limit": s.money(tool, "limit", out["limit"]),
            "currencies": [
                {"rank": i + 1, "currency": row["name"],
                 "biggestDrop": s.percent(tool, f"[{row['symbol']}].biggestDrop", row["biggestDrop"], 2),
                 "loss": s.money(tool, f"[{row['symbol']}].loss", row["loss"]),
                 "result": "above your limit" if row["aboveLimit"] else "within your limit"}
                for i, row in enumerate(out["currencies"])
            ],
        }
    raise ValueError(f"No masked view for tool: {tool}")


def masked_snapshot(snapshot: PortfolioSnapshot) -> dict:
    """What the model is told about the portfolio up front: structure, no figures."""
    return {
        "baseCurrency": snapshot.baseCurrency,
        "holdings": [{"symbol": h.symbol, "assetClass": h.assetClass} for h in snapshot.holdings],
        "note": "All figures are hidden. Call tools; they return placeholders like {{F1}}.",
    }


@dataclass
class Rendered:
    text: str
    citations: list[Citation]
    problems: list[str]

    @property
    def ok(self) -> bool:
        return not self.problems


def render_answer(
    draft: str,
    session: MaskingSession,
    snapshot: PortfolioSnapshot,
    question: str = "",
) -> Rendered:
    """Check a placeholder draft, then substitute the real values."""
    from .guardrails import _MAX_BARE_COUNT, extract_figures  # avoid import cycle

    problems: list[str] = []
    unknown = sorted({t for t in _TOKEN.findall(draft) if t not in session.values})
    problems += [f"unknown placeholder {{{{{t}}}}}" for t in unknown]

    # The model has no figures to copy, so any number it wrote is invented.
    residue = _TOKEN.sub(" ", draft)
    for h in snapshot.holdings:  # tickers such as "3988.HK" are names, not figures
        residue = re.sub(rf"(?<![\w.]){re.escape(h.symbol)}(?![\w])", " ", residue)
    asked = {f.value for f in extract_figures(question)}
    for fig in extract_figures(residue):
        if fig.bare_int and fig.value <= _MAX_BARE_COUNT:
            continue
        if fig.value in asked:
            continue
        problems.append(fig.text)

    citations: list[Citation] = []
    seen: set[str] = set()

    def substitute(match: re.Match) -> str:
        token = match.group(1)
        value = session.values.get(token)
        if value is None:
            return match.group(0)
        if token not in seen and token.startswith("F"):
            seen.add(token)
            citations.append(Citation(
                kind="figure", ref=value.tool, path=value.path,
                value=value.raw, text=value.display,
            ))
        return value.display

    return Rendered(text=_TOKEN.sub(substitute, draft), citations=citations, problems=problems)
