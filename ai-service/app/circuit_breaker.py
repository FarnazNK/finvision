"""Stop calling an AI model that keeps failing, and try it again after a pause.

Closed: calls go through. After three failures in a row it opens, and code answers at
once instead of each visitor waiting for a timeout. After a minute one call is let
through as a trial: success closes it, failure starts another minute.

The count is shared by every server copy through PostgreSQL. Without PostgreSQL, or
if it cannot be read, each copy keeps its own.
"""
from __future__ import annotations

import logging
import time
from threading import Lock

from sqlalchemy import Column, Integer, String, Table, delete, select, update
from sqlalchemy.exc import SQLAlchemyError

from . import usage_limits

logger = logging.getLogger(__name__)
MAX_FAILURES = 3
PAUSE_SECONDS = 60
breakers = Table(
    "ai_circuit_breaker", usage_limits.metadata,
    Column("model", String(100), primary_key=True),
    Column("failures", Integer, nullable=False),
    Column("retry_at", Integer, nullable=False),
)
_local: dict[str, tuple[int, int]] = {}
_lock = Lock()


def allow(model: str) -> bool:
    """Whether to call the model now. While open, only one caller a minute gets True."""
    now = int(time.time())
    store = usage_limits.usage_store
    if store is not None:
        try:
            with store.transaction() as conn:
                row = conn.execute(select(breakers).where(breakers.c.model == model)).first()
                if row is None or row.failures < MAX_FAILURES:
                    return True
                if now < row.retry_at:
                    return False
                # Matching the old time means only one of several copies wins the trial.
                return conn.execute(update(breakers).where(
                    breakers.c.model == model, breakers.c.retry_at == row.retry_at,
                ).values(retry_at=now + PAUSE_SECONDS)).rowcount == 1
        except SQLAlchemyError:
            logger.warning("circuit_breaker_read_failed")
    with _lock:
        failures, retry_at = _local.get(model, (0, 0))
        if failures < MAX_FAILURES:
            return True
        if now < retry_at:
            return False
        _local[model] = failures, now + PAUSE_SECONDS
        return True


def failed(model: str) -> None:
    retry_at = int(time.time()) + PAUSE_SECONDS
    with _lock:
        count = _local.get(model, (0, 0))[0] + 1
        _local[model] = count, retry_at
    store = usage_limits.usage_store
    if store is not None:
        try:
            with store.transaction() as conn:
                count = conn.scalar(store.insert(breakers).values(model=model, failures=1, retry_at=retry_at)
                                    .on_conflict_do_update(index_elements=["model"],
                                                           set_={"failures": breakers.c.failures + 1, "retry_at": retry_at})
                                    .returning(breakers.c.failures))
        except SQLAlchemyError:
            logger.warning("circuit_breaker_write_failed")
    if count == MAX_FAILURES:
        logger.warning("circuit_breaker_opened model=%s", model)


def succeeded(model: str) -> None:
    with _lock:
        _local.pop(model, None)
    store = usage_limits.usage_store
    if store is not None:
        try:
            with store.transaction() as conn:
                conn.execute(delete(breakers).where(breakers.c.model == model))
        except SQLAlchemyError:
            logger.warning("circuit_breaker_write_failed")


def is_open(model: str) -> bool:
    """For the status page. Never claims the trial call."""
    store = usage_limits.usage_store
    if store is None:
        return _local.get(model, (0, 0))[0] >= MAX_FAILURES
    with store.transaction() as conn:
        return (conn.scalar(select(breakers.c.failures).where(breakers.c.model == model)) or 0) >= MAX_FAILURES
