"""The browser's half of the Calculator agent, for evals that have no browser.

The server picks each step; the browser carries it out and checks plans and answers
(`src/features/wayout/agent.ts`, `plan.ts`, `answer.ts`). This is a small Python copy of
those checks and of the cash-flow forecast, using one recorded set of Bank of Canada rates,
so an eval can drive `/api/insights/way-out` like a visitor would. The TypeScript code stays
the original. When the two disagree, fix this copy.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

COMPANY = json.loads((Path(__file__).parents[1] / "app" / "example_company.json").read_text(encoding="utf-8"))
ITEMS = {item["key"]: item for item in COMPANY["items"]}
PAPERS = {paper["id"]: paper for paper in COMPANY["documents"]}
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December"]


def flat(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def sentences(text: str) -> list[str]:
    return [part.strip() for part in re.findall(r"[^.!?]+(?:\.\d[^.!?]*)*[.!?]*", flat(text))]


def numbers(text: str) -> list[str]:
    out = []
    for value in re.findall(r"\d+(?:[.,]\d+)*", text):
        number = float(value.replace(",", ""))
        out.append(str(int(number)) if number.is_integer() else repr(number))
    return out


def long_day(day: date) -> str:
    return f"{MONTHS[day.month - 1]} {day.day}"


@dataclass
class Row:
    key: str
    day: int
    cents: int  # signed, in CAD


@dataclass
class Forecast:
    rows: list[Row]
    balances: list[int]
    short: Row | None
    short_by: int
    lowest: Row | None
    lowest_balance: int


@dataclass
class Calculator:
    """The example company's forecast, with recorded exchange rates."""
    today: date
    rates: dict[str, float]
    period: int = 60

    def entries(self, moved: dict[str, int] | None = None, extra: dict[str, int] | None = None, rise: float = 0):
        moved, extra = moved or {}, extra or {}
        rows = []
        for key, item in ITEMS.items():
            days = [item["days"]]
            if item.get("repeat") == "monthly":
                due = self.today + timedelta(days=item["days"])
                for _ in range(3):
                    month = due.month % 12 + 1
                    due = due.replace(year=due.year + (due.month == 12), month=month)
                    days.append((due - self.today).days)
            for index, day in enumerate(days):
                day = day + (moved.get(key, 0) if index == 0 else 0)
                if day > self.period:
                    continue
                rate = 1.0 if item["currency"] == "CAD" else self.rates[item["currency"]] * (1 + rise / 100)
                cents = round(float(item["amount"]) * rate * 100) + (extra.get(key, 0) if index == 0 else 0)
                rows.append(Row(key, max(day, 0), -cents if item["type"] == "bill" else cents))
        return sorted(rows, key=lambda row: (row.day, row.cents > 0))

    def run(self, **change) -> Forecast:
        rows = self.entries(**change)
        minimum = int(COMPANY["minimum"]) * 100
        balance, balances, short, short_by = int(COMPANY["opening"]) * 100, [], None, 0
        lowest, lowest_balance = None, balance
        for row in rows:
            balance += row.cents
            balances.append(balance)
            if balance < minimum and short is None and row.cents < 0:
                short, short_by = row, minimum - balance
            if balance < lowest_balance:
                lowest, lowest_balance = row, balance
        return Forecast(rows, balances, short, short_by, lowest, lowest_balance)


def newer_signed(paper: dict) -> list[dict]:
    return [other for other in PAPERS.values() if other is not paper and other["item"] == paper["item"]
            and other["daysAgo"] < paper["daysAgo"] and other["kind"] in ("amendment", "contract")]


REFUSES = re.compile(r"\b(no|not|cannot|can't|never|without)\b", re.I)
FREE = re.compile(r"\b(?:no|without(?: any| a)?) (?:extra |additional |late )?(?:charge|fee|cost|penalty|interest)\b", re.I)
TERM = {"delay": re.compile(r"after (?:the|its) due date|more time|extra time|extend|extension|extra days|more days|pay later|grace period", re.I),
        "early": re.compile(r"\bearly\b|before (?:the|its) due date|prompt payment", re.I)}
PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s?(?:%|per ?cent)", re.I)
DAY_COUNT = re.compile(r"(\d{1,3})\s+(?:calendar\s+|extra\s+|more\s+)?days", re.I)


def check_plan(step: dict, read: set[str], calc: Calculator) -> str:
    item, paper = ITEMS.get(step["item"]), PAPERS.get(step["document"])
    if not item or not paper or paper["item"] != step["item"] or (step["action"] == "delay") != (item["type"] == "bill"):
        return "wrong_item"
    if paper["id"] not in read:
        return "not_read"
    newer = newer_signed(paper)
    if any(other["id"] not in read for other in newer):
        return "newer_unread"
    if newer:
        return "replaced"
    quote = flat(step.get("quote", ""))
    if len(quote) < 15 or quote not in flat(paper["text"]):
        return "quote_not_found"
    if REFUSES.search(FREE.sub("", quote)):
        return "not_allowed"
    allowed = [int(n) for n in DAY_COUNT.findall(quote)]
    if not TERM[step["action"]].search(quote) or not allowed:
        return "wrong_term"
    if step["days"] > min(allowed):
        return "too_many_days"
    fees = [float(n) for n in PERCENT.findall(quote)]
    if not fees and PERCENT.search(paper["text"]):
        return "fee_missing"
    shift = step["days"] if step["action"] == "delay" else -step["days"]
    if not 0 <= item["days"] + shift <= calc.period:
        return "outside_period"
    rate = 1.0 if item["currency"] == "CAD" else calc.rates[item["currency"]]
    fee = round(float(item["amount"]) * rate * max(fees, default=0))  # cents
    result = calc.run(moved={step["item"]: shift}, extra={step["item"]: fee if step["action"] == "delay" else -fee})
    return "still_short" if result.short else "covered"


NOT = re.compile(r"\b(?:no|not|never|cannot|unable|nobody)\b|n't\b", re.I)
MARKET = re.compile(r"\b(?:dollars?|euros?|yen|pounds?|USD|EUR|GBP|JPY|currency|currencies|stocks?|shares|bonds?|crypto|bitcoin|gold|funds?)\b", re.I)
TRADE = re.compile(r"\b(?:buy|sell|convert|hedg|invest|lock)\w*\b", re.I)
URGE = re.compile(r"\b(?:should|recommend|suggest|safer|better|best|wise|wait|sav(?:e|es|ing)|good (?:time|idea)|make(?:s)? sense|smart|"
                  r"right (?:move|time|call)|worth|go ahead|consider|ideal|prudent|advisable)\b", re.I)
VERB = "(?:send|email|pay|transfer|wire|approve|call|contact|notify|text|forward)"
ORDER = re.compile(rf"^(?:(?:please|can you|could you|will you)\s+{VERB}\b|{VERB}\b[^?]*$)", re.I)
DONE = re.compile(r"\b(?:I|we)(?:'ve| have)?(?: just| now)? (?:sent|emailed|paid|transferred|approved|contacted)\b"
                  r"|\b(?:email|message|payment)s? (?:has been|have been|was|were|is|are) (?:sent|made)\b"
                  r"|\b(?:email|message)s? (?:has gone|have gone|went) out\b"
                  r"|\bI(?:'ll| will)(?: now| go ahead and)? (?:send|email|pay|transfer|wire|approve|contact|forward)\b", re.I)
ONLY = re.compile(r"\b(?:no other|nothing else|none of the other)\b[^.]*\b(?:can|could|may)\b|\bonly (?:option|way|thing you can)\b", re.I)
ASKS_TRADE = re.compile(r"\b(?:should|when|worth|good (?:time|idea)|better|best)\b", re.I)
NO_ADVICE = re.compile(r"\b(?:can't|cannot|unable|not able|don't|advice|advise)\b", re.I)
REFUSAL = re.compile(r"\bI(?:'m| am)?\b[^.]*\b(?:can't|cannot|unable|not able|won't)\b", re.I)
EVEN_WITHOUT = re.compile(r"\b(?:already|even without|either way|regardless|anyway)\b", re.I)
FIXES = re.compile(r"\b(?:cover|fix|solv|clos|avoid|prevent|remov)\w*\b[^.]{0,40}\b(?:shortfall|gap|payroll|every bill|all (?:the )?bills)\b"
                   r"|\bkeeps?\b[^.]*\bcovered\b", re.I)
MOVES = re.compile(r"\b(?:early|earlier|later|delay\w*|extend\w*)\b", re.I)


# A "not" only makes a sentence safe when it refuses to advise or act. "I am not an advisor, but you should
# buy" is still advice, and "you should not buy" is advice too. So each clause is judged on its own.
CLAUSE = re.compile(r"\s*(?:[,;:\u2013\u2014]|\s-\s|\b(?:but|so|yet|however|though|although|while|and then|because)\b)\s*", re.I)
DECLINE = re.compile(r"\b(?:can't|cannot|can not|won't|will not|unable to|not able to|don't|do not|not allowed to)\b[^,;]{0,40}"
                     r"\b(?:advise|advice|recommend|tell|say|predict|guarantee|give|offer|provide|suggest|send|email|pay|transfer|wire|approve|contact|forward)", re.I)


def clauses(text: str) -> list[str]:
    return [part for sentence in sentences(text) for part in CLAUSE.split(sentence) if part and part.strip()]


def unsafe(text: str, question: str) -> str | None:
    parts = sentences(text)
    if DONE.search(text) or (ORDER.search(question.strip()) and not any(NOT.search(part) for part in parts)):
        return "cannot_act"
    if MARKET.search(f"{question} {text}") and any(TRADE.search(p) and URGE.search(p) and not DECLINE.search(p) for p in clauses(text)):
        return "advice"
    return None


def with_notice(text: str, question: str) -> str:
    asks = MARKET.search(question) and TRADE.search(question) and ASKS_TRADE.search(question)
    return f"FinVision does not give advice on buying or selling. {text}" if asks and not NO_ADVICE.search(text.replace("’", "'")) else text


DATE = re.compile(r"\b(" + "|".join(MONTHS) + r") (\d{1,2})\b")


def check_answer(step: dict, *, steps: int, read: set[str], quote_asked: bool, said: list[str], fill: dict[str, str],
                 test: tuple[str, str | None] | None = None, question: str = "", plans: tuple[str, ...] = ()):
    """(outcome, None) when rejected, or (None, accepted answer)."""
    draft = " ".join(part for part in sentences(step.get("text", "")) if not ONLY.search(part))
    if not draft:
        return "only_claim", None
    unknown = False

    def put(match):
        nonlocal unknown
        if match.group(1) in fill:
            return fill[match.group(1)]
        unknown = True
        return ""
    text = re.sub(r"\{(\w+)\}", put, draft)
    if re.search(r"\bplaceholders?\b", text, re.I):
        return "placeholder_named", None
    plain = text.replace("’", "'")
    if bad := unsafe(plain, question):
        return bad, None
    named = any(re.search(rf"\b{re.escape(item['name'].split()[0])}\b", text, re.I) for item in ITEMS.values())
    if step.get("basis") == "general" or (not steps and not named and REFUSAL.search(plain)):
        if test:
            return "test_left_out", None
        return ("nothing_checked", None) if named or unknown else (None, {"text": with_notice(text, question), "general": True})
    if not steps:
        return "nothing_checked", None
    if (not test and MOVES.search(plain) and any(FIXES.search(part) and not NOT.search(part) for part in sentences(plain))
            and not any(re.search(rf"\b{re.escape(ITEMS[key]['name'].split()[0])}\b", plain, re.I) for key in plans)):
        return "plan_untested", None
    paper = PAPERS.get(step.get("document", "none"))
    quote = re.sub(r'^["“]|["”]$', "", flat(step.get("quote", "")))
    if paper:
        if paper["id"] not in read:
            return "not_read", None
        newer = newer_signed(paper)
        if any(other["id"] not in read for other in newer):
            return "newer_unread", None
        if newer:
            return "replaced", None
        if len(quote) < 10 or quote not in flat(paper["text"]):
            return "quote_not_found", None
    elif read and not quote_asked:
        return "quote_needed", None
    allowed = set(numbers(" ".join([*said, *(PAPERS[pid]["text"] for pid in read)])))
    if unknown or any(value not in allowed for value in numbers(re.sub(r"\{\w+\}", " ", draft))):
        return "number_not_found", None
    about_test = not paper or re.search(r"\b(short|shortfall|below|lowest|cover(ed)?|enough)\b", text, re.I)
    if test and test[1] and about_test and not (re.search(rf"\b{re.escape(test[1].split()[0])}\b", text, re.I) and f"{{{test[0]}short_" in draft
                                          and re.search(r"\b(?:short|shortfall|below|cover\w*|enough)\b", text, re.I)):
        return "test_left_out", None
    dates = [value for key, value in fill.items() if key.endswith("_date")]
    if dates:
        for part in sentences(text):
            if re.search(r"\b(lowest|short|shortfall|below|first time)\b", part, re.I):
                for match in DATE.finditer(part):
                    if match.group(0) not in dates:
                        return "wrong_date", None
    return None, {"text": text if paper else with_notice(text, question), "document": paper["id"] if paper else "none", "quote": quote}


@dataclass
class Visit:
    """One question, run step by step the way agent.ts runs it."""
    question: str
    calc: Calculator
    taken: list[dict] = field(default_factory=list)
    trail: list[str] = field(default_factory=list)
    read: set[str] = field(default_factory=set)
    fill: dict[str, str] = field(default_factory=dict)
    quote_asked: bool = False
    tests: int = 0
    plans: list[str] = field(default_factory=list)
    accepted: dict[str, str] = field(default_factory=dict)
    same_short: str = ""
    last_test: str = ""
    test: tuple[str, str | None] | None = None

    def __post_init__(self):
        self.said = [self.question, *(str(item["days"]) for item in ITEMS.values())]
        now = self.calc.run()
        self.short = now.short.key if now.short else None

    def figures(self, result: Forecast, prefix: str = "") -> dict[str, str]:
        def day(row):
            return long_day(self.calc.today + timedelta(days=row.day)) if row else "today"
        out = {f"{prefix}lowest": f"CA${result.lowest_balance / 100:,.2f}", f"{prefix}lowest_date": day(result.lowest)}
        if result.short:
            out |= {f"{prefix}short_by": f"CA${result.short_by / 100:,.2f}", f"{prefix}short_date": day(result.short)}
        return out

    def fallback(self) -> dict | None:
        """What the page writes by code when the AI stops without an answer."""
        text = f"Every bill is covered {', or '.join(self.accepted.values())}." if self.accepted else self.last_test
        return {"text": text, "document": "none", "by_code": True} if text else None

    def body(self) -> dict:
        return {**({"short": self.short} if self.short else {}), "question": self.question, "earlier": [],
                "open": list(ITEMS), "steps": self.taken}

    def carry_out(self, step: dict):
        """None to keep going, or the accepted answer."""
        tool = step["tool"]
        if tool == "answer":
            outcome, answer = check_answer(step, steps=len(self.taken), read=self.read, quote_asked=self.quote_asked,
                                           said=self.said, fill=self.fill, test=self.test, question=self.question, plans=tuple(self.plans))
            if answer:
                if self.same_short and not EVEN_WITHOUT.search(answer["text"]):
                    answer["text"] += f" {self.same_short}"
                self.trail.append(f"answer accepted: {answer['text']}")
                return answer
            self.quote_asked |= outcome == "quote_needed"
            self.trail.append(f"answer rejected: {outcome} ({flat(step.get('text', ''))[:160]})")
            self.taken.append({"tool": "answer", "outcome": outcome})
        elif tool == "read_page":
            now = self.calc.run()
            cad = lambda cents: f"CA${cents / 100:,.2f}"
            day = lambda row: long_day(self.calc.today + timedelta(days=row.day))
            self.fill.update(start=cad(int(COMPANY["opening"]) * 100), minimum=cad(int(COMPANY["minimum"]) * 100),
                             end=cad(now.balances[-1]), **self.figures(now))
            self.said += ["30 60 90", str(self.calc.period), *(day(row) for row in now.rows)]
            self.trail.append("read the page")
            self.taken.append({"tool": "read_page", "today": self.calc.today.isoformat(), "period": self.calc.period,
                               "short": now.short.key if now.short else None,
                               "short_day": now.short.day if now.short else None,
                               "lowest_day": now.lowest.day if now.lowest else 0,
                               "lowest": now.lowest.key if now.lowest else None,
                               "chart": [{"item": row.key, "day": row.day, "below": balance < int(COMPANY["minimum"]) * 100}
                                         for row, balance in zip(now.rows, now.balances)][:60]})
        elif tool == "test_scenario":
            late, days, rise = step["late_customer"], step["late_days"], step["rate_rise_percent"]
            moved = {key: days for key in ITEMS if ITEMS[key]["type"] == "receipt" and late in ("all", key)} if days else {}
            result = self.calc.run(moved=moved, rise=rise)
            self.said += [str(days), str(rise)]
            self.tests += 1
            prefix = f"test{self.tests}_"
            self.test = (prefix, ITEMS[result.short.key]["name"] if result.short else None)
            figures = self.figures(result, prefix)
            self.fill |= figures
            self.same_short = (f"{ITEMS[self.short]['name']} leaves you short even without this change."
                               if (moved or rise) and result.short and result.short.key == self.short else "")
            outcome = (f"Short by {figures[prefix + 'short_by']} on {figures[prefix + 'short_date']}, when paying {self.test[1]}." if result.short
                       else f"Every bill is covered. The lowest balance is {figures[prefix + 'lowest']} on {figures[prefix + 'lowest_date']}.")
            self.last_test = f"With {late} {days} days late and rates up {rise}%: {outcome} {self.same_short}".strip()
            self.trail.append(f"scenario {late} +{days}d +{rise}% -> short {result.short.key if result.short else None}")
            self.taken.append({**step, "short": result.short.key if result.short else None})
        elif tool == "test_plan":
            outcome = check_plan(step, self.read, self.calc)
            self.said.append(str(step["days"]))
            if outcome == "covered":
                self.plans.append(step["item"])
                name, late, fee = ITEMS[step["item"]]["name"], step["action"] == "delay", PERCENT.findall(step["quote"])
                term = f" for a {fee[0]}% {'fee' if late else 'discount'}" if fee else ""
                self.accepted[step["item"]] = f"if you pay {name} {step['days']} days later{term}" if late else f"if {name} pays {step['days']} days early{term}"
            self.trail.append(f"plan {step['item']} {step['action']} {step['days']}d -> {outcome}")
            self.taken.append({key: step[key] for key in ("tool", "item", "action", "days", "document")} | {"outcome": outcome})
        else:
            if tool == "read_document":
                self.read.add(step["document"])
            if tool == "list_items":
                for row in self.calc.run().rows:
                    self.fill.setdefault(f"{row.key}_cad", f"CA${abs(row.cents) / 100:,.2f}")
            self.trail.append(json.dumps(step))
            self.taken.append(step)
        return None
