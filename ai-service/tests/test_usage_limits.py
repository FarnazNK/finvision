import os
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.exc import OperationalError

from app import cloudflare_ai, main, usage_limits
from app.usage_limits import UsageStore, metadata, visits

NOW = 1_800_000_000  # 20 seconds into a minute
CREDENTIALS = dict(account_id="a" * 32, token="test-token", free_only=True, system="s", user="secret question 5000")


@pytest.fixture
def url(tmp_path):
    """SQLite by default; set USAGE_TEST_DATABASE_URL to an empty PostgreSQL database to test there."""
    return os.getenv("USAGE_TEST_DATABASE_URL") or f"sqlite:///{tmp_path / 'usage.db'}"


@pytest.fixture
def copies(url):
    """Two server copies: separate connections, one database."""
    stores = [UsageStore(create_engine(url), key="k") for _ in range(2)]
    yield stores
    metadata.drop_all(stores[0].engine)
    for store in stores:
        store.engine.dispose()


class Broken:
    def __getattr__(self, _):
        def fail(*args, **kwargs):
            raise OperationalError("x", {}, Exception("down"))
        return fail


def respond(monkeypatch, handler):
    original = httpx.Client
    monkeypatch.setattr(cloudflare_ai.httpx, "Client",
                        lambda **kw: original(transport=httpx.MockTransport(handler), **kw))


def test_copies_share_one_daily_ai_limit_that_resets(copies):
    a, b = copies
    assert [s.reserve_ai_call(3, now=NOW) for s in (a, b, a, b)] == [True, True, True, False]
    assert b.reserve_ai_call(3, now=NOW + 86400)
    assert not a.reserve_ai_call(0, now=NOW)


def test_parallel_calls_never_pass_the_limit(copies):
    copies[0].reserve_ai_call(10, now=NOW)
    copies[1].reserve_ai_call(10, now=NOW)
    with ThreadPoolExecutor(8) as pool:
        allowed = list(pool.map(lambda i: copies[i % 2].reserve_ai_call(10, now=NOW), range(40)))
    assert sum(allowed) == 8


def test_summary_has_seven_days_of_totals(copies):
    a, b = copies
    a.reserve_ai_call(5, now=NOW)
    a.add_tokens(100, 20, now=NOW)
    b.add_tokens(1, 2, now=NOW)
    result = b.summary(5, now=NOW)
    assert len(result["daily"]) == 7
    assert result["daily"][0] == {"date": "2027-01-15", "calls": 1, "promptTokens": 101, "completionTokens": 22}
    assert result["daily"][1]["calls"] == 0


def test_copies_share_the_visitor_limit(copies):
    a, b = copies
    assert [s.allow_request("1.2.3.4", 3, now=NOW) for s in (a, b, a, b)] == [True, True, True, False]
    assert b.allow_request("5.6.7.8", 3, now=NOW)
    assert not a.allow_request("1.2.3.4", 3, now=NOW + 41)  # one second into the next minute
    assert a.allow_request("1.2.3.4", 3, now=NOW + 120)


def test_addresses_are_hashed_and_deleted(copies):
    store = copies[0]
    store.allow_request("1.2.3.4", 3, now=NOW)
    with store.engine.connect() as conn:
        assert "1.2.3.4" not in str(conn.execute(select(visits)).all())
    store.allow_request("5.6.7.8", 3, now=NOW + 180)
    with store.engine.connect() as conn:
        assert len(conn.execute(select(visits)).all()) == 1


def test_only_totals_have_a_column(copies):
    copies[0].reserve_ai_call(1, now=NOW)
    columns = {c["name"] for c in inspect(copies[0].engine).get_columns("ai_usage_daily")}
    assert columns == {"day", "calls", "prompt_tokens", "completion_tokens"}


def test_chat_counts_tokens_then_stops_at_the_limit(copies, monkeypatch):
    monkeypatch.setattr(usage_limits, "usage_store", copies[0])
    monkeypatch.setenv("FINVISION_AI_DAILY_LIMIT", "2")
    sent = []

    def handle(request):
        sent.append(request)
        finish = "stop" if len(sent) == 1 else "length"  # the second answer is cut off
        return httpx.Response(200, json={"choices": [{"finish_reason": finish, "message": {"content": "ok"}}],
                                         "usage": {"prompt_tokens": 7, "completion_tokens": 3}})

    respond(monkeypatch, handle)
    assert cloudflare_ai.chat(**CREDENTIALS).text == "ok"
    for _ in range(2):
        with pytest.raises(cloudflare_ai.WorkersAIUnavailable):
            cloudflare_ai.chat(**CREDENTIALS)
    assert len(sent) == 2
    today = copies[1].summary(2)["daily"][0]
    assert (today["calls"], today["promptTokens"], today["completionTokens"]) == (2, 14, 6)


def test_no_ai_call_when_the_count_cannot_be_checked(monkeypatch):
    monkeypatch.setattr(usage_limits, "usage_store", Broken())
    respond(monkeypatch, lambda _: pytest.fail("Unexpected HTTP request"))
    with pytest.raises(cloudflare_ai.WorkersAIUnavailable):
        cloudflare_ai.chat(**CREDENTIALS)


def test_limit_also_works_without_a_shared_database(monkeypatch):
    monkeypatch.setattr(usage_limits, "usage_store", None)
    monkeypatch.setattr(usage_limits, "_local_calls", {})
    monkeypatch.setenv("FINVISION_AI_DAILY_LIMIT", "1")
    assert [usage_limits.reserve_ai_call() for _ in range(2)] == [True, False]


@pytest.fixture
def client(monkeypatch):
    main._requests.clear()
    monkeypatch.setenv("FINVISION_RATE_LIMIT", "2")
    yield TestClient(main.app)
    main._requests.clear()


def get(client, ip="9.9.9.9"):
    return client.get("/api/system/ai-usage", headers={"x-forwarded-for": ip})


def test_a_second_server_copy_still_refuses(client, copies, monkeypatch):
    monkeypatch.setattr(usage_limits, "usage_store", copies[0])
    monkeypatch.setattr(usage_limits.time, "time", lambda: NOW)
    monkeypatch.setenv("VERCEL", "1")
    assert [get(client).status_code for _ in range(2)] == [200, 200]
    main._requests.clear()  # a new copy has an empty memory
    assert get(client).status_code == 429
    assert get(client, "8.8.8.8").json()["state"] == "available"


def test_address_header_is_ignored_outside_vercel(client, monkeypatch):
    monkeypatch.delenv("VERCEL", raising=False)
    assert [get(client, f"9.9.9.{i}").status_code for i in range(3)] == [200, 200, 429]


def test_database_fault_keeps_the_site_and_the_local_limit(client, monkeypatch):
    monkeypatch.setattr(usage_limits, "usage_store", Broken())
    assert get(client).json() == {"state": "unavailable"}
    assert [get(client).status_code for _ in range(2)] == [200, 429]
