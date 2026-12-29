"""Counters every server copy shares: AI use per day and requests per visitor.

Only totals are stored. No question, answer or amount reaches this module, and a
visitor is a keyed hash of their address. Request counts are deleted after two minutes
and agent step counts at the end of the UTC day.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from threading import Lock

from sqlalchemy import Column, Integer, MetaData, String, Table, create_engine, delete, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.exc import SQLAlchemyError

logger = logging.getLogger(__name__)
# Workers AI gives 10,000 free Neurons a day. A Risk Check question uses about 20 and
# at most about 35, so 280 calls stay inside that.
DEFAULT_AI_LIMIT = 280
metadata = MetaData()
ai_usage = Table(
    "ai_usage_daily", metadata,
    Column("day", String(10), primary_key=True),
    Column("calls", Integer, nullable=False),
    Column("prompt_tokens", Integer, nullable=False),
    Column("completion_tokens", Integer, nullable=False),
)
visits = Table(
    "rate_limit_minutes", metadata,
    Column("visitor", String(64), primary_key=True),
    Column("minute", Integer, primary_key=True),
    Column("hits", Integer, nullable=False),
)
agent_steps = Table(
    "agent_steps_daily", metadata,
    Column("who", String(64), primary_key=True),
    Column("day", String(10), primary_key=True),
    Column("steps", Integer, nullable=False),
)
EVERYONE = "all"


def ai_daily_limit() -> int:
    try:
        return max(0, int(os.getenv("FINVISION_AI_DAILY_LIMIT", str(DEFAULT_AI_LIMIT))))
    except ValueError:
        return DEFAULT_AI_LIMIT


def _day(now: float) -> str:
    """UTC, because that is when the free AI allowance resets."""
    return datetime.fromtimestamp(now, timezone.utc).date().isoformat()


class UsageStore:
    def __init__(self, engine: Engine, key: str):
        self.engine = engine
        self._key = key.encode()
        self._lock = Lock()
        self._initialized = False

    def _begin(self):
        with self._lock:
            if not self._initialized:
                metadata.create_all(self.engine)
                self._initialized = True
        return self.engine.begin()

    def _bound(self, conn):
        if self.engine.dialect.name == "postgresql":
            conn.execute(text("SET LOCAL statement_timeout = '1500ms'"))

    @contextmanager
    def transaction(self):
        with self._begin() as conn:
            self._bound(conn)
            yield conn

    def insert(self, table: Table):
        """An insert that supports on_conflict_do_update for this database."""
        return (pg_insert if self.engine.dialect.name == "postgresql" else sqlite_insert)(table)

    def _add_one(self, conn, table: Table, keys: dict, column: str, limit: int, zeros: dict) -> int | None:
        """Add one in a single statement, or return None when the limit is reached."""
        if limit < 1:
            return None
        count = table.c[column]
        return conn.scalar(
            self.insert(table).values(**keys, **zeros, **{column: 1})
            .on_conflict_do_update(index_elements=list(keys), set_={column: count + 1}, where=count < limit)
            .returning(count)
        )

    def reserve_ai_call(self, limit: int, *, now: float | None = None) -> bool:
        day = _day(time.time() if now is None else now)
        with self._begin() as conn:
            self._bound(conn)
            return self._add_one(conn, ai_usage, {"day": day}, "calls", limit,
                                 {"prompt_tokens": 0, "completion_tokens": 0}) is not None

    def add_tokens(self, prompt: int, completion: int, *, now: float | None = None) -> None:
        day = _day(time.time() if now is None else now)
        with self._begin() as conn:
            self._bound(conn)
            conn.execute(update(ai_usage).where(ai_usage.c.day == day).values(
                prompt_tokens=ai_usage.c.prompt_tokens + prompt,
                completion_tokens=ai_usage.c.completion_tokens + completion,
            ))

    def allow_request(self, address: str, limit: int, *, now: float | None = None) -> bool:
        """At most `limit` in about any 60 seconds: this minute plus a share of the last."""
        now = time.time() if now is None else now
        minute, seconds = divmod(now, 60)
        minute = int(minute)
        visitor = hmac.new(self._key, address.encode(), hashlib.sha256).hexdigest()
        with self._begin() as conn:
            self._bound(conn)
            conn.execute(delete(visits).where(visits.c.minute < minute - 1))
            previous = conn.scalar(select(visits.c.hits).where(
                visits.c.visitor == visitor, visits.c.minute == minute - 1)) or 0
            room = int(limit - previous * (1 - seconds / 60))
            return self._add_one(conn, visits, {"visitor": visitor, "minute": minute}, "hits", room, {}) is not None

    def reserve_agent_step(self, address: str, visitor_limit: int, daily_limit: int, *, now: float | None = None) -> bool:
        """Count one agent step for this visitor and for everyone, or neither."""
        day = _day(time.time() if now is None else now)
        visitor = hmac.new(self._key, f"agent:{address}".encode(), hashlib.sha256).hexdigest()
        with self._begin() as conn:
            self._bound(conn)
            conn.execute(delete(agent_steps).where(agent_steps.c.day < day))
            used = dict(conn.execute(select(agent_steps.c.who, agent_steps.c.steps).where(
                agent_steps.c.day == day, agent_steps.c.who.in_([visitor, EVERYONE]))).all())
            if used.get(visitor, 0) >= visitor_limit:
                return False
            if self._add_one(conn, agent_steps, {"who": EVERYONE, "day": day}, "steps", daily_limit, {}) is None:
                return False
            self._add_one(conn, agent_steps, {"who": visitor, "day": day}, "steps", visitor_limit, {})
            return True

    def summary(self, limit: int, *, now: float | None = None) -> dict:
        today = datetime.fromtimestamp(time.time() if now is None else now, timezone.utc).date()
        days = [(today - timedelta(days=i)).isoformat() for i in range(7)]
        with self._begin() as conn:
            self._bound(conn)
            rows = {row.day: row for row in conn.execute(select(ai_usage).where(ai_usage.c.day.in_(days)))}
        daily = [{"date": day, "calls": rows[day].calls if day in rows else 0,
                  "promptTokens": rows[day].prompt_tokens if day in rows else 0,
                  "completionTokens": rows[day].completion_tokens if day in rows else 0} for day in days]
        return {"state": "available", "dailyLimit": limit, "daily": daily}


def configured_usage() -> UsageStore | None:
    url = os.getenv("DATABASE_URL")
    if not url or make_url(url).get_backend_name() != "postgresql":
        return None
    return UsageStore(create_engine(
        url, pool_pre_ping=True, pool_size=1, max_overflow=2, pool_timeout=1,
        connect_args={"connect_timeout": 3},
    ), key=url)


usage_store = configured_usage()
_local_calls: dict[str, int] = {}
_local_steps: dict[tuple[str, str], int] = {}
_local_lock = Lock()


def reserve_ai_call() -> bool:
    """Call before every AI request. If the count cannot be checked, the answer is no."""
    limit = ai_daily_limit()
    if usage_store is None:
        day = _day(time.time())
        with _local_lock:
            used = _local_calls.get(day, 0)
            if used >= limit:
                return False
            _local_calls.clear()
            _local_calls[day] = used + 1
            return True
    try:
        return usage_store.reserve_ai_call(limit)
    except SQLAlchemyError:
        logger.warning("ai_usage_check_failed")
        return False


def reserve_agent_step(address: str, visitor_limit: int, daily_limit: int) -> bool:
    """Call before every agent step, as well as the shared AI count. If it cannot be checked, the answer is no."""
    if usage_store is None:
        day = _day(time.time())
        with _local_lock:
            for old in [key for key in _local_steps if key[1] != day]:
                del _local_steps[old]
            mine, everyone = (address, day), (EVERYONE, day)
            if _local_steps.get(mine, 0) >= visitor_limit or _local_steps.get(everyone, 0) >= daily_limit:
                return False
            for key in (mine, everyone):
                _local_steps[key] = _local_steps.get(key, 0) + 1
            return True
    try:
        return usage_store.reserve_agent_step(address, visitor_limit, daily_limit)
    except SQLAlchemyError:
        logger.warning("agent_step_check_failed")
        return False


def record_ai_tokens(prompt: int, completion: int) -> None:
    if usage_store is None:
        return
    try:
        usage_store.add_tokens(prompt, completion)
    except SQLAlchemyError:
        logger.warning("ai_usage_write_failed")


def allow_request(address: str, limit: int) -> bool:
    """The caller already applies a limit per server copy, so a database fault never blocks visitors."""
    if usage_store is None:
        return True
    try:
        return usage_store.allow_request(address, limit)
    except SQLAlchemyError:
        logger.warning("shared_rate_limit_unavailable")
        return True
