"""Optional LangSmith record of each AI call. Off unless LANGSMITH_API_KEY is set.

Records the model, time taken, token counts and any error type. The question, the
prompt and the answer are never passed to this module, so they cannot be sent.
"""
from __future__ import annotations

import logging
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

import httpx

logger = logging.getLogger(__name__)
DEFAULT_ENDPOINT = "https://api.smith.langchain.com"
# The key may only go to LangSmith's own regional addresses.
_ENDPOINT = re.compile(r"https://([a-z0-9-]+\.)?api\.smith\.langchain\.com")
TIMEOUT_SECONDS = 1.0


def record_ai_call(
    *, model: str, latency_ms: float, prompt_tokens: int = 0, completion_tokens: int = 0,
    error: str | None = None,
) -> None:
    """Best effort: a tracing problem never changes or fails the visitor's answer."""
    key = os.getenv("LANGSMITH_API_KEY", "").strip()
    if not key:
        return
    endpoint = os.getenv("LANGSMITH_ENDPOINT", DEFAULT_ENDPOINT).strip().rstrip("/")
    if not _ENDPOINT.fullmatch(endpoint) or not re.fullmatch(r"[A-Za-z0-9_-]+", key):
        logger.warning("LangSmith skipped: invalid settings")
        return
    end = datetime.now(timezone.utc)
    run = {
        "id": str(uuid.uuid4()),
        "name": "explain-result",
        "run_type": "llm",
        "session_name": os.getenv("LANGSMITH_PROJECT", "").strip() or "finvision",
        "start_time": (end - timedelta(milliseconds=latency_ms)).isoformat(),
        "end_time": end.isoformat(),
        "inputs": {"note": "Question text is not recorded."},
        "outputs": {"usage_metadata": {
            "input_tokens": prompt_tokens,
            "output_tokens": completion_tokens,
            "total_tokens": prompt_tokens + completion_tokens,
        }},
        "extra": {"metadata": {"ls_provider": "cloudflare", "ls_model_name": model}},
    }
    if error:
        run["error"] = error
    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS, follow_redirects=False, trust_env=False) as client:
            client.post(f"{endpoint}/runs", headers={"x-api-key": key}, json=run).raise_for_status()
    except httpx.HTTPError as exc:
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
        logger.warning("LangSmith unavailable: type=%s status=%s", type(exc).__name__, status)
