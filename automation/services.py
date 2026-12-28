"""Outside services: published exchange rates and the optional model."""
from __future__ import annotations

import math
import os
import sys
from datetime import date
from pathlib import Path

import httpx

from .agent import Choose, ModelUnavailable
from .cash_flow import RatesUnavailable, ReviewRequest

DEFAULT_API = "https://finvision-api.vercel.app"


def load_rates(request: ReviewRequest) -> dict[str, list[tuple[date, float]]]:
    """A year of Bank of Canada rates. Only currency codes leave this service."""
    base = os.getenv("FINVISION_API_URL", DEFAULT_API).rstrip("/")
    return {code: _series(base, code) for code in sorted({r.currency for r in request.invoices} - {"CAD"})}


def _series(base: str, code: str) -> list[tuple[date, float]]:
    series = f"FX{code}CAD"
    try:
        response = httpx.get(f"{base}/api/markets/dataset", params={"series": series, "days": 365}, timeout=20)
        response.raise_for_status()
        data = response.json()
        rows = [(date.fromisoformat(r["date"]), float(r["value"])) for r in data["observations"]]
        usable = (data["source"] == "Bank of Canada" and data["series"] == series and data["frequency"] == "daily"
                  and data["freshness"] == "recent" and rows and rows == sorted(rows)
                  and all(math.isfinite(v) and 0 < v <= 100 for _, v in rows))
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        raise RatesUnavailable(f"Recent {code} rates are unavailable") from exc
    if not usable:
        raise RatesUnavailable(f"Recent {code} rates are unavailable")
    return rows


def configured_model() -> Choose | None:
    """None means code chooses every step. A model runs only when AUTOMATION_MODEL_PROVIDER asks for it."""
    provider = os.getenv("AUTOMATION_MODEL_PROVIDER", "none").strip().lower()
    if provider in ("", "none"):
        return None
    if provider == "cloudflare":
        return _cloudflare
    if provider == "anthropic":
        return _anthropic
    raise RuntimeError("AUTOMATION_MODEL_PROVIDER must be none, cloudflare or anthropic")


def _cloudflare(system: str, user: str) -> str:
    """The free model the site uses, through the same client, limits and circuit breaker."""
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "ai-service"))
    try:
        from app import cloudflare_ai
    finally:
        sys.path.pop(0)
    try:
        return cloudflare_ai.chat(
            account_id=os.getenv("CLOUDFLARE_ACCOUNT_ID", ""), token=os.getenv("CLOUDFLARE_API_TOKEN", ""),
            free_only=os.getenv("CLOUDFLARE_FREE_ONLY", "").strip().lower() == "true",
            system=system, user=user, model=cloudflare_ai.CHOOSER_MODEL,
        ).text
    except cloudflare_ai.WorkersAIUnavailable as exc:
        raise ModelUnavailable from exc


def _anthropic(system: str, user: str) -> str:
    """Claude. This is a paid API, so it is never the default."""
    import anthropic

    try:
        client = anthropic.Anthropic(timeout=20, max_retries=1)
        reply = client.messages.create(
            model=os.getenv("AUTOMATION_CLAUDE_MODEL", "").strip() or "claude-haiku-5-5",
            max_tokens=200, system=system, messages=[{"role": "user", "content": user}])
    except (anthropic.AnthropicError, TypeError) as exc:  # TypeError: no key configured
        raise ModelUnavailable from exc
    return "".join(block.text for block in reply.content if block.type == "text")
