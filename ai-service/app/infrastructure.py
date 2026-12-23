"""Public GitHub evidence with bounded origin caching and stale fallback."""
from __future__ import annotations

import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Lock

import httpx

BASE = "https://api.github.com/repos/FarnazNK/finvision"
WORKFLOWS = (("Frontend deployment", "pages.yml"), ("CI checks", "ci.yml"),
             ("Daily data job", "public-market-ingestion.yml"))
TTL = 600
MAX_STALE = 86400


def _timestamp(value):
    if not isinstance(value, str):
        raise ValueError("invalid timestamp")
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("missing timezone")
    return dt.astimezone(timezone.utc).isoformat()


def _sha(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{40}", value):
        raise ValueError("invalid sha")
    return value


def _run(value):
    if type(value["id"]) is not int or value["id"] <= 0:
        raise ValueError("invalid run")
    if not isinstance(value["status"], str) or (value["conclusion"] is not None
                                               and not isinstance(value["conclusion"], str)):
        raise ValueError("invalid status")
    return {"id": value["id"], "status": value["status"], "conclusion": value["conclusion"],
            "created_at": _timestamp(value["created_at"]), "updated_at": _timestamp(value["updated_at"]),
            "head_sha": _sha(value["head_sha"])}


def _get(path, params=None):
    response = httpx.get(BASE + path, params=params, timeout=httpx.Timeout(4, connect=2),
                         headers={"Accept": "application/vnd.github+json", "User-Agent": "FinVision"})
    response.raise_for_status()
    return response.json()


def _runs(file, params):
    return [_run(row) for row in _get("/actions/workflows/" + file + "/runs", params)["workflow_runs"]]


def summarize_probes(runs, now):
    cutoff = now - timedelta(days=7)
    unique = {run["id"]: run for run in runs}
    observed = [run for run in unique.values()
                if cutoff <= datetime.fromisoformat(run["created_at"].replace("Z", "+00:00")) <= now]
    completed = [run for run in observed if run["status"] == "completed"
                 and run["conclusion"] in ("success", "failure")]
    timestamps = sorted(_timestamp(run["created_at"]) for run in completed)
    return {"successful": sum(run["conclusion"] == "success" for run in completed),
            "failed": sum(run["conclusion"] == "failure" for run in completed),
            "other": len(observed) - len(completed),
            "first": timestamps[0] if timestamps else None,
            "latest": timestamps[-1] if timestamps else None}


def fetch_evidence():
    now = datetime.now(timezone.utc)
    failures = (httpx.HTTPError, ValueError, TypeError, KeyError, AttributeError)

    def workflow(item):
        name, file = item
        try:
            runs = _runs(file, {"branch": "main", "per_page": 1})
            return {"name": name, "file": file, "run": runs[0] if runs else None, "unavailable": False}
        except failures:
            return {"name": name, "file": file, "run": None, "unavailable": True}

    def probes():
        try:
            runs = _runs("api-availability.yml", {
                "branch": "main", "event": "schedule", "per_page": 100,
                "created": ">=" + (now - timedelta(days=7)).isoformat(),
            })
            return summarize_probes(runs, now), False
        except failures:
            return None, True

    def backend():
        try:
            status = _get("/commits/main/status")
            for item in status["statuses"]:
                if item["context"] == "Vercel":
                    if not isinstance(item["state"], str):
                        raise ValueError("invalid status")
                    return {"sha": _sha(status["sha"]), "state": item["state"],
                            "updatedAt": _timestamp(item["updated_at"])}, False
            return None, False
        except failures:
            return None, True

    with ThreadPoolExecutor(max_workers=5) as pool:
        workflow_tasks = [pool.submit(workflow, item) for item in WORKFLOWS]
        probe_task = pool.submit(probes)
        backend_task = pool.submit(backend)
        runs = [task.result() for task in workflow_tasks]
        probe, probe_failed = probe_task.result()
        vercel, backend_failed = backend_task.result()
    result = {"runs": runs, "probes": probe, "backend": vercel,
              "fetchedAt": now.isoformat(), "stale": False}
    complete = not (any(item["unavailable"] for item in runs) or probe_failed or backend_failed)
    return result, complete


class InfrastructureCache:
    def __init__(self, fetch=fetch_evidence, clock=time.monotonic):
        self.fetch = fetch
        self.clock = clock
        self.lock = Lock()
        self.cached = None
        self.good = None
        self.good_at = 0.0
        self.expires = 0.0

    def get(self):
        # Coalesce concurrent refreshes within a warm instance, cache failures
        # too, and never pretend older evidence is current.
        with self.lock:
            now = self.clock()
            if self.cached is not None and now < self.expires:
                return self.cached
            result, complete = self.fetch()
            now = self.clock()
            if complete:
                self.good, self.good_at = result, now
            elif self.good is not None and now - self.good_at < MAX_STALE:
                result = {**self.good, "stale": True}
            self.cached = result
            self.expires = now + TTL
            return result


infrastructure_cache = InfrastructureCache()
