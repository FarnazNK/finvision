"""LangSmith tests use mocked HTTP only: nothing is sent."""
import json

import httpx
import pytest

from app import cloudflare_ai, tracing

SECRETS = ("my private question 5000", "system words", "the model answer")
CALL = dict(account_id="a" * 32, token="cf-token", free_only=True, system=SECRETS[1], user=SECRETS[0])


@pytest.fixture
def web(monkeypatch):
    """Capture requests by host; each host's reply can be changed by a test."""
    sent = {"cloudflare": [], "langsmith": []}
    replies = {
        "cloudflare": lambda: httpx.Response(200, json={
            "choices": [{"finish_reason": "stop", "message": {"content": SECRETS[2]}}],
            "usage": {"prompt_tokens": 7, "completion_tokens": 3}}),
        "langsmith": lambda: httpx.Response(202, json={}),
    }

    def handle(request):
        host = "cloudflare" if request.url.host == "api.cloudflare.com" else "langsmith"
        sent[host].append(request)
        return replies[host]()

    original = httpx.Client
    monkeypatch.setattr(httpx, "Client", lambda **kw: original(transport=httpx.MockTransport(handle), **kw))
    for name in ("LANGSMITH_API_KEY", "LANGSMITH_ENDPOINT", "LANGSMITH_PROJECT"):
        monkeypatch.delenv(name, raising=False)
    return sent, replies


def test_off_without_a_key(web):
    sent, _ = web
    cloudflare_ai.chat(**CALL)
    assert sent["langsmith"] == []


def test_records_totals_but_no_text_or_credentials(web, monkeypatch):
    sent, _ = web
    monkeypatch.setenv("LANGSMITH_API_KEY", "ls-key")
    assert cloudflare_ai.chat(**CALL).text == SECRETS[2]
    [request] = sent["langsmith"]
    assert str(request.url) == "https://api.smith.langchain.com/runs"
    assert request.headers["x-api-key"] == "ls-key"
    body = request.content.decode()
    assert not any(secret in body for secret in (*SECRETS, "cf-token", "a" * 32, "ls-key"))
    run = json.loads(body)
    assert run["outputs"]["usage_metadata"] == {"input_tokens": 7, "output_tokens": 3, "total_tokens": 10}
    assert run["extra"]["metadata"]["ls_model_name"] == cloudflare_ai.MODEL
    assert run["session_name"] == "finvision" and "error" not in run


def test_a_failed_ai_call_is_recorded_as_an_error(web, monkeypatch):
    sent, replies = web
    monkeypatch.setenv("LANGSMITH_API_KEY", "ls-key")
    replies["cloudflare"] = lambda: httpx.Response(429, text="provider detail")
    with pytest.raises(cloudflare_ai.WorkersAIUnavailable):
        cloudflare_ai.chat(**CALL)
    body = sent["langsmith"][0].content.decode()
    assert json.loads(body)["error"] == "HTTPStatusError 429"
    assert "provider detail" not in body


@pytest.mark.parametrize("status", [401, 429, 500])
def test_langsmith_problems_never_break_the_answer(web, monkeypatch, status):
    _, replies = web
    monkeypatch.setenv("LANGSMITH_API_KEY", "ls-key")
    replies["langsmith"] = lambda: httpx.Response(status)
    assert cloudflare_ai.chat(**CALL).text == SECRETS[2]


@pytest.mark.parametrize("endpoint,allowed", [
    ("https://eu.api.smith.langchain.com", True),
    ("https://evil.example", False),
    ("https://api.smith.langchain.com.evil.example", False),
    ("http://api.smith.langchain.com", False),
])
def test_key_only_goes_to_langsmith(web, monkeypatch, endpoint, allowed):
    sent, _ = web
    monkeypatch.setenv("LANGSMITH_API_KEY", "ls-key")
    monkeypatch.setenv("LANGSMITH_ENDPOINT", endpoint)
    tracing.record_ai_call(model="m", latency_ms=1)
    assert bool(sent["langsmith"]) is allowed
