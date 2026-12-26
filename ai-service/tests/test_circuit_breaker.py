import os
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from sqlalchemy import create_engine

from app import circuit_breaker as breaker
from app import cloudflare_ai, usage_limits
from app.usage_limits import UsageStore, metadata

CALL = dict(account_id="a" * 32, token="t", free_only=True, system="s", user="u")
M = cloudflare_ai.MODEL


@pytest.fixture
def clock(monkeypatch):
    now = [1_800_000_000]
    monkeypatch.setattr(breaker.time, "time", lambda: now[0])
    return now


@pytest.fixture(params=["shared", "local"])
def copy(request, monkeypatch, tmp_path):
    """switch() moves to another server copy: empty memory, same database if there is one."""
    url = os.getenv("USAGE_TEST_DATABASE_URL") or f"sqlite:///{tmp_path / 'b.db'}"
    stores = []

    def switch():
        if request.param == "local":
            monkeypatch.setattr(usage_limits, "usage_store", None)
            return
        stores.append(UsageStore(create_engine(url), key="k"))
        monkeypatch.setattr(usage_limits, "usage_store", stores[-1])
        monkeypatch.setattr(breaker, "_local", {})
    switch()
    yield switch
    if stores:
        metadata.drop_all(stores[0].engine)
        for store in stores:
            store.engine.dispose()


def fail(times):
    for _ in range(times):
        breaker.failed(M)


def test_opens_after_three_failures_and_other_copies_know(copy, clock):
    fail(2)
    assert breaker.allow(M) and not breaker.is_open(M)
    copy()
    fail(1)
    copy()
    assert not breaker.allow(M) and breaker.is_open(M)
    assert breaker.allow("another-model")


def test_one_trial_a_minute_then_closes_or_waits_again(copy, clock):
    fail(3)
    clock[0] += 60
    assert [breaker.allow(M) for _ in range(3)] == [True, False, False]
    fail(1)
    clock[0] += 59
    assert not breaker.allow(M)
    clock[0] += 1
    assert breaker.allow(M)
    breaker.succeeded(M)
    assert all(breaker.allow(M) for _ in range(3)) and not breaker.is_open(M)


def test_success_resets_the_count(copy, clock):
    fail(2)
    breaker.succeeded(M)
    fail(2)
    assert breaker.allow(M)


def test_only_one_of_many_visitors_gets_the_trial(copy, clock):
    fail(3)
    clock[0] += 60
    with ThreadPoolExecutor(8) as pool:
        assert sum(pool.map(lambda _: breaker.allow(M), range(24))) == 1


@pytest.fixture
def provider(monkeypatch):
    state = {"calls": 0, "reply": lambda: httpx.Response(503)}

    def handle(_):
        state["calls"] += 1
        return state["reply"]()
    original = httpx.Client
    monkeypatch.setattr(cloudflare_ai.httpx, "Client",
                        lambda **kw: original(transport=httpx.MockTransport(handle), **kw))
    return state


def ask(times=1):
    for _ in range(times):
        with pytest.raises(cloudflare_ai.WorkersAIUnavailable):
            cloudflare_ai.chat(**CALL)


def good(finish="stop"):
    return httpx.Response(200, json={"choices": [{"finish_reason": finish, "message": {"content": "ok"}}]})


def test_a_failing_provider_is_left_alone_then_recovers(copy, clock, provider):
    ask(6)
    assert provider["calls"] == 3
    clock[0] += 60
    provider["reply"] = good
    assert cloudflare_ai.chat(**CALL).text == "ok"
    assert cloudflare_ai.chat(**CALL).text == "ok"


def test_paused_calls_do_not_use_the_daily_limit(copy, clock, provider, monkeypatch):
    ask(3)
    monkeypatch.setattr(usage_limits, "reserve_ai_call", lambda: pytest.fail("reserved a call"))
    ask()


def test_an_unusable_reply_does_not_pause_the_model(copy, clock, provider):
    provider["reply"] = lambda: good("length")
    ask(5)
    assert provider["calls"] == 5
