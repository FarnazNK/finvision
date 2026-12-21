"""Anonymous, retained request measurements in the existing PostgreSQL database."""
from __future__ import annotations

import os
import time
from datetime import datetime, timezone
from threading import Lock

from sqlalchemy import (Column, Float, Integer, MetaData, String, Table, case,
                        cast, create_engine, delete, func, insert, select, text)
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.exc import SQLAlchemyError

DAY = 86400
WINDOW = 7 * DAY
MAX_ROWS = 50_000
metadata = MetaData()
requests = Table(
    "api_request_observations", metadata,
    Column("id", Integer, primary_key=True),
    Column("observed_at", Float, nullable=False, index=True),
    Column("route", String(160), nullable=False),
    Column("status", Integer, nullable=False),
    Column("duration_ms", Float, nullable=False),
)


def iso(value: float | None) -> str | None:
    return datetime.fromtimestamp(value, timezone.utc).isoformat() if value is not None else None


class RequestTelemetry:
    def __init__(self, engine: Engine):
        self.engine = engine
        self._lock = Lock()
        self._initialized = False
        self._next_prune = 0.0

    def initialize(self):
        with self._lock:
            if not self._initialized:
                metadata.create_all(self.engine)
                self._initialized = True

    def record(self, route: str, status: int, duration_ms: float, *, now: float | None = None):
        self.initialize()
        now = time.time() if now is None else now
        with self.engine.begin() as conn:
            if self.engine.dialect.name == "postgresql":
                conn.execute(text("SET LOCAL statement_timeout = '1500ms'"))
            conn.execute(insert(requests).values(
                route=route[:160], status=status, duration_ms=duration_ms, observed_at=now,
            ))
            conn.execute(delete(requests).where(requests.c.observed_at < now - WINDOW))
            with self._lock:
                if time.monotonic() >= self._next_prune:
                    oldest = select(requests.c.id).order_by(
                        requests.c.observed_at.desc(), requests.c.id.desc()
                    ).offset(MAX_ROWS)
                    conn.execute(delete(requests).where(requests.c.id.in_(oldest)))
                    self._next_prune = time.monotonic() + 300

    def summary(self, *, now: float | None = None) -> dict:
        self.initialize()
        now = time.time() if now is None else now
        start = now - WINDOW
        within = requests.c.observed_at.between(start, now)
        errors = func.sum(case((requests.c.status >= 500, 1), else_=0))
        clients = func.sum(case((requests.c.status.between(400, 499), 1), else_=0))
        # PostgreSQL casts float to int by rounding, so floor explicitly.
        bucket = cast(func.floor((requests.c.observed_at - start) / DAY), Integer)
        with self.engine.begin() as conn:
            if self.engine.dialect.name == "postgresql":
                conn.execute(text("SET LOCAL statement_timeout = '1500ms'"))
            count, avg, failed, client_errors, first = conn.execute(
                select(func.count(), func.avg(requests.c.duration_ms), errors, clients,
                       func.min(requests.c.observed_at)).where(within)
            ).one()
            p95 = None
            if count:
                offset = (95 * count + 99) // 100 - 1
                p95 = conn.scalar(select(requests.c.duration_ms).where(within)
                                  .order_by(requests.c.duration_ms).offset(offset).limit(1))
            grouped = conn.execute(select(bucket, func.count(), func.avg(requests.c.duration_ms), errors)
                                   .where(within).group_by(bucket)).all()
            stored, latest = conn.execute(select(func.count(), func.max(requests.c.observed_at))
                                          .select_from(requests)).one()
        storage = None
        if self.engine.dialect.name == "postgresql":
            try:
                with self.engine.begin() as conn:
                    conn.execute(text("SET LOCAL statement_timeout = '1500ms'"))
                    storage = conn.scalar(text("SELECT pg_database_size(current_database())"))
            except SQLAlchemyError:
                pass
        by_day = {}
        for i, n, mean, failures in grouped:
            i = min(i, 6)
            old_n, old_total, old_failed = by_day.get(i, (0, 0.0, 0))
            by_day[i] = (old_n + n, old_total + float(mean) * n, old_failed + int(failures or 0))
        daily = []
        for i in range(7):
            n, total, failures = by_day.get(i, (0, 0.0, 0))
            daily.append({"start": iso(start + i * DAY), "end": iso(start + (i + 1) * DAY),
                          "requests": n, "averageMs": round(total / n, 2) if n else None,
                          "serverErrors": failures})
        return {
            "state": "available", "windowStart": iso(start), "windowEnd": iso(now),
            "firstObservation": iso(first), "requests": count,
            "averageMs": round(float(avg), 2) if avg is not None else None,
            "p95Ms": round(float(p95), 2) if p95 is not None else None,
            "serverErrors": int(failed or 0), "clientErrors": int(client_errors or 0),
            "errorRatePct": round(100 * int(failed or 0) / count, 2) if count else None,
            "daily": daily,
            "database": {"telemetryRows": stored, "storageBytes": storage,
                         "lastTelemetryWrite": iso(latest)},
        }


def configured_telemetry() -> RequestTelemetry | None:
    url = os.getenv("DATABASE_URL")
    if not url or make_url(url).get_backend_name() != "postgresql":
        return None
    return RequestTelemetry(create_engine(
        url, pool_pre_ping=True, pool_size=1, max_overflow=0, pool_timeout=1,
        connect_args={"connect_timeout": 3},
    ))


telemetry_store = configured_telemetry()
