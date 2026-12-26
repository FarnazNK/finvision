"""Bounded direct Workers AI inference; no gateway, retries or paid fallback."""
from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass

import httpx

from . import circuit_breaker, usage_limits

MAX_OUTPUT_TOKENS = 384
MODEL = "@cf/ibm-granite/granite-4.0-h-micro"
# Better at judging a question, and still inside the free allowance. It reasons before
# it answers, so it needs more output tokens for a short reply.
CHOOSER_MODEL = "@cf/openai/gpt-oss-20b"
_EXTRA = {MODEL: {"max_tokens": MAX_OUTPUT_TOKENS}, CHOOSER_MODEL: {"max_tokens": 700, "reasoning_effort": "low"}}
MAX_INPUT_CHARS = 12000
logger = logging.getLogger(__name__)
# httpx logs full request URLs at INFO, and this URL contains the account ID.
logging.getLogger("httpx").setLevel(logging.WARNING)


class WorkersAIUnavailable(Exception):
    """A missing free-plan opt-in, invalid response or unavailable service."""


@dataclass(frozen=True)
class ChatResult:
    text: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: float


def chat(
    *,
    account_id: str,
    token: str,
    free_only: bool,
    system: str,
    user: str,
    timeout: float = 15.0,
    model: str = MODEL,
) -> ChatResult:
    """Make at most one request to a listed model; never send credentials to another host."""
    token = token.strip()
    # Accept the Authorization value copied from a REST example.
    if token.lower() == "bearer":
        token = ""
    elif token.lower().startswith("bearer "):
        token = token[7:].strip()
    account_id = account_id.strip()
    reason = None
    if not free_only:
        reason = "free_only_disabled"
    elif not re.fullmatch(r"[a-fA-F0-9]{32}", account_id):
        reason = "invalid_account_id"
    elif not re.fullmatch(r"[A-Za-z0-9_-]+", token):
        reason = "invalid_token_format"
    elif len(system) + len(user) > MAX_INPUT_CHARS:
        reason = "input_budget_exceeded"
    if reason is not None:
        logger.warning("Workers AI skipped: reason=%s", reason)
        raise WorkersAIUnavailable("Workers AI is disabled or input exceeds the budget.")
    if not circuit_breaker.allow(model):
        logger.warning("Workers AI skipped: reason=circuit_open")
        raise WorkersAIUnavailable("The AI model is paused after repeated errors.")
    if not usage_limits.reserve_ai_call():
        logger.warning("Workers AI skipped: reason=daily_limit_or_count_unavailable")
        raise WorkersAIUnavailable("The daily AI limit is reached or could not be checked.")
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1/chat/completions"
    start = time.perf_counter()
    try:
        with httpx.Client(
            timeout=min(15.0, timeout), follow_redirects=False, trust_env=False
        ) as client:
            response = client.post(
                url,
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                    **_EXTRA[model],
                    "temperature": 0,
                    "stream": False,
                },
            )
            response.raise_for_status()
            payload = response.json()
        # Count tokens first: an answer rejected below still used them.
        usage = payload.get("usage") or {}
        prompt_tokens = max(0, int(usage.get("prompt_tokens", 0)))
        completion_tokens = max(0, int(usage.get("completion_tokens", 0)))
        usage_limits.record_ai_tokens(prompt_tokens, completion_tokens)
        choice = payload["choices"][0]
        text = choice["message"]["content"]
        if choice.get("finish_reason") != "stop" or not isinstance(text, str):
            raise ValueError("Incomplete model response")
        text = text.strip()
        if not text or len(text) > 8000:
            raise ValueError("Invalid model response")
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
        logger.warning("Workers AI unavailable: type=%s status=%s", type(exc).__name__, status)
        # An unusable reply still means the service is up, so only failed requests count.
        (circuit_breaker.failed if isinstance(exc, httpx.HTTPError) else circuit_breaker.succeeded)(model)
        # Do not log provider response bodies, headers, prompts or account IDs.
        raise WorkersAIUnavailable("Workers AI request unavailable.") from exc
    circuit_breaker.succeeded(model)
    logger.info("Workers AI success: model=%s status=200", model)
    return ChatResult(
        text, prompt_tokens, completion_tokens, (time.perf_counter() - start) * 1000
    )
