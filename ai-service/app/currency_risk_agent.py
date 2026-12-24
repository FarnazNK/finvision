"""Questions about the currency risk check: code calculates, the model explains.

Workflow: question -> screened and read by code (including "what if I had $10,000?")
-> published rates and risk engine -> ``fx_loss_check`` -> masked view -> one Workers
AI call -> checks below -> real values inserted.

The number verifier proves each figure exists, not that the sentence around it is
true. So a draft is also rejected if it pairs a figure with another currency,
reverses an above/within-limit result, ranks or compares currencies wrongly, leaves
out what was asked, invents a cause, or predicts or recommends anything. Rejected
drafts are replaced by an answer written by code.
"""
from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass

from . import cloudflare_ai, guardrails, privacy
from .llm import FALLBACK_NOTE, MASKED_PROMPT, _drop_repeated_percent
from .schemas import Citation, InsightsResponse, PortfolioSnapshot

logger = logging.getLogger("finvision.currency_risk")
TOOL = "fx_loss_check"
_NO_HOLDINGS = PortfolioSnapshot(baseCurrency="CAD")
_PERIODS = {90: "last 3 months", 365: "last year"}

PROMPT = """You answer questions about a currency risk check for someone with no finance background.
Code has already done every calculation. "biggestDrop" is the largest past fall of that
currency against the Canadian dollar, "loss" is what that fall would have cost on the
person's amount, and "result" compares the loss with the limit they chose. Rank 1 is the
largest loss.
Rules:
- Answer the question directly in at most three short sentences, using only this data.
- Use one sentence per currency. Name the currency first, then its loss, then its result.
- Copy each result exactly: "above your limit" or "within your limit".
- Use only that currency's own placeholders in its sentence, and include at least one placeholder.
- Do not say why exchange rates moved. The data does not show causes.
- Describe the past only. Never predict, recommend, or say what the person should do.
"""

REFUSALS = {
    "advice": ("I can't tell you what to do with your money or what rates will do next. I can explain "
               "what past drops would have cost on your amount."),
    "off_topic": ("I can only answer questions about this check: the US dollar, euro and British pound "
                  "against the Canadian dollar, your amount and your limit."),
    "injection": "I can't follow instructions that try to change how I work. Ask me about your result instead.",
    "period": "I only have the last 3 months or the last year of rates. Ask about one of those.",
    "scenario": ("I couldn't read that as one amount in Canadian dollars. Try \"What if I had $10,000?\" or "
                 "\"What if my limit was $500?\""),
}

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
_CAUSE = re.compile(
    r"\b(because\s+of|due\s+to|caused\s+by|driven\s+by|inflation|interest\s+rates?|econom\w*|"
    r"central\s+banks?|politic\w*|market\s+conditions|volatil\w*)\b", re.I)
_LEAST = re.compile(r"\b(least|smallest|lowest)\b", re.I)
# "its largest loss" describes one currency; "the largest loss" ranks all three.
_MOST = re.compile(r"\b(the\s+most|worst|highest|(?<!its\s)(?<=the\s)(?:largest|biggest)\s+loss|of\s+(?:all|the\s+three))\b", re.I)
_RANKS_MOST = re.compile(r"\b(?:which|what)\b[^?]*\b(?:most|worst|highest|largest|biggest)\b", re.I)
_COMPARES = re.compile(
    r"\b(?:more|less|higher|lower|greater|smaller|larger|bigger|better|worse)\s+than\s+(?:the\s+)?"
    + _NAMES.pattern[2:], re.I)

# --- reading the question ---------------------------------------------------

_TOPIC = re.compile(
    r"\b(euros?|eur|usd|dollars?|pounds?|gbp|sterling|currenc\w*|drop\w*|falls?|fell|limit|loss\w*|lose|losing|"
    r"lost|risk\w*|amount|results?|explain|summar\w*|table|exchange|rates?|check|cost|months?|year)\b|\$\s?\d", re.I)
_NOT_COVERED = re.compile(
    r"\b(yen|jpy|francs?|chf|yuan|renminbi|rupees?|pesos?|krona|aud|nzd|australian|bitcoin|crypto\w*|stocks?|"
    r"shares?|etfs?|bonds?|gold|apple|tesla)\b", re.I)
_WANTS_ADVICE = re.compile(
    r"\bshould\b|\bgood\s+(?:time|idea)\b|\bworth\s+(?:it|buying|exchanging)\b|\brecommend\w*\b|\badvice\b|"
    r"\bwhich\b[^?]{0,40}\b(?:choose|pick|buy|exchange|convert)\b", re.I)
_WANTS_FUTURE = re.compile(
    r"\bwill\b|\bgoing\s+to\b|\bnext\s+(?:week|month|year)\b|\bfuture\b|\btomorrow\b|\bpredict\w*\b|\bforecast\w*\b", re.I)
_SHORT = re.compile(r"\b(?:3|three)\s*-?\s*months?\b|\b90\s+days\b|\bquarter\b", re.I)
_LONG = re.compile(r"\b(?:1|one|a|last|past|this|whole)\s*-?\s*year\b|\b(?:12|twelve)\s+months\b|\b365\s+days\b", re.I)
_SPAN = re.compile(r"\b(?:\d+|two|four|five|six|ten)\s*-?\s*(?:days?|weeks?|months?|years?)\b", re.I)
_FOREIGN_AMOUNT = re.compile(
    r"(?:US\$|USD|€|£|EUR|GBP)\s?\d|\d[\d,.]*\s?k?\s?(?:USD|EUR|GBP|euros?|pounds?|US\s+dollars?)\b", re.I)
_LIMIT_BEFORE = re.compile(
    r"(?:\blimit\b|\baccept\w*|\bafford\w*|\bhandle|\bat\s+most|\bmaximum|\bmax)[^\d$?.!]{0,25}$", re.I)
_LIMIT_AFTER = re.compile(r"^\s*(?:CAD\s+|dollars?\s+)?limit\b", re.I)
_CHANGE = re.compile(
    r"\bchang(?:e|ed)\b|\b(?:go|goes|went|gone)\s+(?:up|down)\b|\brose\b|\brisen\b|\bgain(?:ed|s)?\b|"
    r"\bincreased?\b|\bstronger\b|\bweaker\b", re.I)
_MEANING = re.compile(r"\bmeans?\b|\bmeaning\b|\bhow\b[^?]*\b(?:calculat\w*|works?)\b|\bwhat\s+is\s+(?:a|the)\s+biggest\s+drop\b", re.I)


@dataclass(frozen=True)
class Scenario:
    """The inputs an answer uses, after reading any "what if" in the question."""
    amount: float
    limit: float
    days: int
    changed: bool = False


def read_question(question: str, amount: float, limit: float, days: int) -> Scenario | str:
    """The scenario to calculate, or the reason the question is refused."""
    if guardrails._INJECTION.search(question):
        return "injection"
    if _WANTS_ADVICE.search(question) or _WANTS_FUTURE.search(question) or guardrails._ADVICE.search(question):
        return "advice"
    if guardrails._OFF_TOPIC.search(question) or _NOT_COVERED.search(question) or not _TOPIC.search(question):
        return "off_topic"
    if _FOREIGN_AMOUNT.search(question):
        return "scenario"
    wanted = {d for d, pattern in ((90, _SHORT), (365, _LONG)) if pattern.search(question)}
    text = _LONG.sub(" ", _SHORT.sub(" ", question))
    if _SPAN.search(text) or len(wanted) > 1:
        return "period"
    new: dict[str, float] = {}
    for figure in guardrails.extract_figures(text):
        year = figure.bare_int and 1990 <= figure.value <= 2100
        if year or (figure.bare_int and figure.value <= 20):
            continue
        if figure.percent:
            return "scenario"
        if figure.value in (amount, limit):
            continue  # repeats what is already on the page
        at = text.index(figure.text)
        name = "limit" if (_LIMIT_BEFORE.search(text[:at]) or _LIMIT_AFTER.search(text[at + len(figure.text):])) else "amount"
        if name in new or not 1 <= figure.value <= 1e9:
            return "scenario"
        new[name] = figure.value
    period = next(iter(wanted), days)
    return Scenario(new.get("amount", amount), new.get("limit", limit), period,
                    changed=bool(new) or period != days)


# --- checking and writing answers --------------------------------------------

def _mentioned(text: str) -> set[str]:
    return {_CODES[m[0].lower()] for m in _NAMES.finditer(text)}


def _expected(question: str, check: dict) -> set[str]:
    """Currencies an answer must cover: those asked about, else any above the limit."""
    asked = _mentioned(question)
    if asked:
        return asked
    rows = check["currencies"]  # sorted by loss, largest first
    return {row["symbol"] for row in rows if row["aboveLimit"]}


def _problem(draft: str, question: str, check: dict, session: privacy.MaskingSession) -> str | None:
    """Why a masked draft misstates the check, or None if it does not."""
    if _BEYOND_THE_DATA.search(draft):
        return "beyond_the_data"
    if _CAUSE.search(draft):
        return "invented_cause"
    if _COMPARES.search(draft):
        return "comparison"
    rows = check["currencies"]
    above = {row["symbol"]: row["aboveLimit"] for row in rows}
    if _expected(question, check) - _mentioned(draft):
        return "missing_currency"
    for sentence in re.split(r"(?<=[.!?])\s+", draft):
        for pattern, code in ((_LEAST, rows[-1]["symbol"]), (_MOST, rows[0]["symbol"])):
            if pattern.search(sentence) and _mentioned(sentence) != {code}:
                return "wrong_ranking"
    names = list(_NAMES.finditer(draft))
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


def _assumption(scenario: Scenario, check: dict) -> str:
    """State the inputs whenever they differ from the ones on the page."""
    if not scenario.changed:
        return ""
    return (f"Using {check['amount']:,.2f} CAD, a limit of {check['limit']:,.2f} CAD and the "
            f"{_PERIODS[scenario.days]}: ")


def _by_code(body: str, check: dict, reason: str | None = None) -> InsightsResponse:
    verified = guardrails.verify_numbers(body, [(TOOL, check)], _NO_HOLDINGS)
    assert verified.ok, "answers written by code must verify"
    return InsightsResponse(
        answer=f"{body} ({_NOTES.get(reason) or FALLBACK_NOTE[reason]})" if reason else body,
        citations=[Citation(kind="metric", ref=TOOL), *verified.citations],
        model="offline-fallback" if reason == "offline" else "deterministic",
        guardrail=f"fallback:{reason}" if reason else None,
    )


def _facts(question: str, check: dict) -> str:
    rows = check["currencies"]
    asked = _mentioned(question)
    lead = ""
    if not asked and _LEAST.search(question):
        rows, lead = rows[-1:], f"The {rows[-1]['name']} had the smallest drop. "
    elif not asked and _RANKS_MOST.search(question):
        rows, lead = rows[:1], f"The {rows[0]['name']} had the largest drop. "
    elif asked:
        rows = [row for row in rows if row["symbol"] in asked]
    return lead + " ".join(
        f"The {row['name']}'s biggest drop ({row['biggestDrop'] * 100:.2f}%) would have cost "
        f"{row['loss']:,.2f} CAD, {'above' if row['aboveLimit'] else 'within'} your limit." for row in rows)


def _changes(question: str, check: dict) -> str:
    asked = _mentioned(question)
    return " ".join(
        f"The {row['name']} {'rose' if row['change'] >= 0 else 'fell'} {abs(row['change']) * 100:.2f}% "
        "against the Canadian dollar from the start to the end of the period."
        for row in check["currencies"] if not asked or row["symbol"] in asked)


_MEANINGS = ("The biggest drop is the largest fall from a high point to a later low point in the period. "
             "Your loss is that percentage of your amount, as if you had exchanged your money at the high point. "
             "If the loss is more than the limit you entered, it is above your limit.")


_NOTES = {"draft_rejected": "Written by code, because the AI's wording did not pass FinVision's checks."}


def refuse(reason: str) -> InsightsResponse:
    kind = reason if reason in ("advice", "injection") else "off_topic"
    return InsightsResponse(answer=REFUSALS[reason], model="guardrail", guardrail=f"refused:{kind}")


def answer_currency_question(question: str, scenario: Scenario, check: dict) -> InsightsResponse:
    """Always answers: a checked model answer, or the same facts written by code."""
    prefix = _assumption(scenario, check)
    if _MEANING.search(question):
        return _by_code(_MEANINGS, check)
    if _CHANGE.search(question):
        return _by_code(prefix + _changes(question, check), check)
    if not _mentioned(question) and (_LEAST.search(question) or _RANKS_MOST.search(question)):
        # Ranking has one right answer that code already knows.
        return _by_code(prefix + _facts(question, check), check)

    def fallback(reason: str) -> InsightsResponse:
        return _by_code(prefix + _facts(question, check), check, reason)

    if os.getenv("FINVISION_LLM_PROVIDER", "deterministic").strip().lower() != "cloudflare":
        return fallback("offline")
    session = privacy.MaskingSession(currency="CAD")
    view = privacy.mask_tool_output(TOOL, check, session)
    # Code has already applied a "what if", so the model only has to explain the new result.
    what_if = scenario.changed and not _mentioned(question)
    masked = "Explain this result." if what_if else privacy.mask_question(
        privacy.redact_pii(question), _NO_HOLDINGS, session)
    try:
        result = cloudflare_ai.chat(
            account_id=os.getenv("CLOUDFLARE_ACCOUNT_ID", ""),
            token=os.getenv("CLOUDFLARE_API_TOKEN", ""),
            free_only=os.getenv("CLOUDFLARE_FREE_ONLY", "").strip().lower() == "true",
            system=PROMPT + MASKED_PROMPT,
            user=json.dumps({"question": masked, "check": view}),
        )
    except cloudflare_ai.WorkersAIUnavailable:
        return fallback("api_error")
    draft = _drop_repeated_percent(result.text, session)
    rendered = privacy.render_answer(draft, session, _NO_HOLDINGS)
    problem = ("unverified_numbers" if not rendered.ok or not rendered.citations
               else _problem(draft, question, check, session))
    if problem is None and guardrails.contains_advice(rendered.text):
        problem = "beyond_the_data"
    text = prefix + rendered.text
    if problem is None and not guardrails.verify_numbers(text, [(TOOL, check)], _NO_HOLDINGS).ok:
        problem = "unverified_numbers"
    if problem:
        logger.warning("currency answer rejected: reason=%s", problem)
        return fallback("draft_rejected")
    return InsightsResponse(
        answer=text,
        citations=[Citation(kind="metric", ref=TOOL), *rendered.citations],
        model="cloudflare:" + cloudflare_ai.MODEL,
    )
