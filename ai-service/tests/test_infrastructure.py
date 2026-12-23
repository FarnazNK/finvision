from datetime import datetime, timezone

from app.infrastructure import InfrastructureCache, summarize_probes, TTL, MAX_STALE


def test_cache_coalesces_and_backs_off_failures():
    clock = [0]
    calls = []
    healthy = {"runs": [], "probes": {}, "backend": None, "fetchedAt": "old", "stale": False}
    partial = {"runs": [], "probes": None, "backend": None, "fetchedAt": "new", "stale": False}

    def fetch():
        calls.append(1)
        return (healthy, True) if len(calls) == 1 else (partial, False)

    cache = InfrastructureCache(fetch=fetch, clock=lambda: clock[0])
    assert cache.get() == healthy
    clock[0] = TTL - 1
    assert cache.get() == healthy and len(calls) == 1
    clock[0] = TTL
    assert cache.get() == {**healthy, "stale": True}
    assert cache.get()["stale"] and len(calls) == 2
    clock[0] = MAX_STALE + TTL
    assert cache.get() == partial and len(calls) == 3


def test_probes_only_count_observed_completed_runs():
    now = datetime(2026, 12, 20, tzinfo=timezone.utc)

    def run(id, conclusion, date="2026-12-19T12:00:00Z", status="completed"):
        return {"id": id, "conclusion": conclusion, "created_at": date, "status": status}

    result = summarize_probes([run(1, "success"), run(2, "failure"), run(3, "cancelled"),
                               run(4, None, status="queued"), run(1, "success"),
                               run(5, "success", "2026-12-01T00:00:00Z")], now)
    assert result["successful"] == 1 and result["failed"] == 1 and result["other"] == 2
    assert summarize_probes([], now)["successful"] == 0
