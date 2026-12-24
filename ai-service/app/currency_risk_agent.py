"""Plain-language explanation of the currency drop check.

Workflow: published rates -> deterministic risk engine -> ``fx_loss_check`` ->
masked view -> one Workers AI call -> checks below -> real values inserted.

The number verifier proves each figure exists, not that it is attached to the
right currency. So a draft is also rejected if it pairs a figure with another
currency, reverses an above/within-limit result, omits a currency that is above
the limit, or predicts or recommends anything. Rejected drafts are replaced by
the deterministic answer.
"""
from __future__ import annotations

import json
import logging
import os
import re

from . import cloudflare_ai, guardrails, privacy
from .llm import FALLBACK_NOTE, MASKED_PROMPT, _drop_repeated_percent
from .schemas import Citation, InsightsResponse, PortfolioSnapshot

logger = logging.getLogger("finvision.currency_risk")
TOOL = "fx_loss_check"
_NO_HOLDINGS = PortfolioSnapshot(baseCurrency="CAD")

PROMPT = """You explain a currency risk check to someone with no finance background.
Code has already done every calculation. "biggestDrop" is the largest past fall of that
currency against the Canadian dollar, "loss" is what that fall would have cost on the
person's amount, and "result" compares the loss with the limit they chose.
Rules:
- Write one short sentence per currency, in the order given, then stop.
- In each sentence name the currency first, then its loss, then its result.
- Copy each result exactly: "above your limit" or "within your limit".
- Use only that currency's own placeholders in its sentence.
- Describe the past only. Never predict, recommend, or say what the person should do.
"""

_NAMES = re.compile(r"\b(US dollar|U\.S\. dollar|USD|euro|EUR|British pound|pound|sterling|GBP)\b", re.I)
_CODES = {"us dollar": "USD", "u.s. dollar": "USD", "usd": "USD", "euro": "EUR", "eur": "EUR",
          "british pound": "GBP", "pound": "GBP", "sterling": "GBP", "gbp": "GBP"}
_JOINED = re.compile(r"[\s,]*(?:and|&)?\s*(?:the\s+)?", re.I)
_TOKEN = re.compile(r"\{\{(F\d{1,4})\}\}")
_LIMIT_CLAIM = re.compile(
    r"\b(?P<neg>not\s+|never\s+|\w+n't\s+)?(?:\w+\s+)?"
    r"(?:(?P<above>above|over|exceed\w*|beyond|past|surpass\w*|more\s+than|higher\s+than|greater\s+than)"
    r"|(?P<within>within|below|under|inside|less\s+than|lower\s+than))"
    r"\s+(?:\S+\s+){0,3}?limit\b", re.I)
_BEYOND_THE_DATA = re.compile(
    r"\b(will|going\s+to|expect\w*|forecast\w*|predict\w*|likely|should|recommend\w*|suggest\w*|"
    r"advis\w*|avoid|consider|safe|safer|safest)\b", re.I)


def _problem(draft: str, check: dict, session: privacy.MaskingSession) -> str | None:
    """Why a masked draft misstates the check, or None if it does not."""
    if _BEYOND_THE_DATA.search(draft):
        return "beyond_the_data"
    above = {row["symbol"]: row["aboveLimit"] for row in check["currencies"]}
    names = list(_NAMES.finditer(draft))
    if {code for code, is_above in above.items() if is_above} - {_CODES[m[0].lower()] for m in names}:
        return "missing_currency"
    if names and any(session.values[t[1]].path.startswith("[")
                     for t in _TOKEN.finditer(draft[:names[0].start()]) if t[1] in session.values):
        return "figure_mismatch"
    group: list[str] = []
    for i, name in enumerate(names):
        group.append(_CODES[name[0].lower()])
        end = names[i + 1].start() if i + 1 < len(names) else len(draft)
        text = draft[name.end():end]
        if i + 1 < len(names) and _JOINED.fullmatch(text):
            continue  # "the US dollar and the British pound ..." share what follows
        for token in _TOKEN.finditer(text):
            value = session.values.get(token[1])
            if value and value.path.startswith("[") and (len(set(group)) > 1 or value.path[1:4] != group[-1]):
                return "figure_mismatch"
        for claim in _LIMIT_CLAIM.finditer(text):
            says_above = bool(claim["above"]) != bool(claim["neg"])
            if any(above[code] != says_above for code in group):
                return "limit_mismatch"
        group = []
    return None


def _deterministic(check: dict, reason: str) -> InsightsResponse:
    parts = [
        f"The {row['name']}'s biggest drop ({row['biggestDrop'] * 100:.2f}%) would have cost "
        f"{row['loss']:,.2f} CAD, {'above' if row['aboveLimit'] else 'within'} your limit."
        for row in check["currencies"]
    ]
    body = f"On {check['amount']:,.2f} CAD, with a limit of {check['limit']:,.2f} CAD: " + " ".join(parts)
    verified = guardrails.verify_numbers(body, [(TOOL, check)], _NO_HOLDINGS)
    assert verified.ok, "deterministic currency answer must verify"
    return InsightsResponse(
        answer=f"{body} ({FALLBACK_NOTE[reason]})",
        citations=[Citation(kind="metric", ref=TOOL), *verified.citations],
        model="offline-fallback" if reason == "offline" else "deterministic",
        guardrail=f"fallback:{reason}",
    )


def explain_currency_risk(check: dict) -> InsightsResponse:
    """Always answers: a checked model explanation, or the same facts written by code."""
    if os.getenv("FINVISION_LLM_PROVIDER", "deterministic").strip().lower() != "cloudflare":
        return _deterministic(check, "offline")
    session = privacy.MaskingSession(currency="CAD")
    view = privacy.mask_tool_output(TOOL, check, session)
    try:
        result = cloudflare_ai.chat(
            account_id=os.getenv("CLOUDFLARE_ACCOUNT_ID", ""),
            token=os.getenv("CLOUDFLARE_API_TOKEN", ""),
            free_only=os.getenv("CLOUDFLARE_FREE_ONLY", "").strip().lower() == "true",
            system=PROMPT + MASKED_PROMPT,
            user=json.dumps(view),
        )
    except cloudflare_ai.WorkersAIUnavailable:
        return _deterministic(check, "api_error")
    draft = _drop_repeated_percent(result.text, session)
    rendered = privacy.render_answer(draft, session, _NO_HOLDINGS)
    problem = "unverified_numbers" if not rendered.ok or not rendered.citations else _problem(draft, check, session)
    if problem is None and guardrails.contains_advice(rendered.text):
        problem = "beyond_the_data"
    if problem is None and not guardrails.verify_numbers(rendered.text, [(TOOL, check)], _NO_HOLDINGS).ok:
        problem = "unverified_numbers"
    if problem:
        logger.warning("currency explanation rejected: reason=%s", problem)
        return _deterministic(check, "advice_in_output" if problem == "beyond_the_data" else "unverified_numbers")
    return InsightsResponse(
        answer=rendered.text,
        citations=[Citation(kind="metric", ref=TOOL), *rendered.citations],
        model="cloudflare:" + cloudflare_ai.MODEL,
    )
