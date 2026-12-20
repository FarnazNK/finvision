"""Small public-data archive. No account or portfolio data is stored here."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from threading import Lock

from sqlalchemy import JSON, Column, MetaData, String, Table, create_engine, delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

metadata = MetaData()
snapshots = Table(
    "public_market_snapshots", metadata,
    Column("series", String(32), primary_key=True),
    Column("payload", JSON, nullable=True),
    Column("last_attempt", String(40), nullable=False),
    Column("status", String(16), nullable=False),
)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class MarketArchive:
    def __init__(self, url: str):
        self.engine = create_engine(url, pool_pre_ping=True)
        self._init_lock = Lock()
        self._initialized = False

    def initialize(self):
        with self._init_lock:
            if not self._initialized:
                metadata.create_all(self.engine)
                self._initialized = True

    def record(self, series: str, payload: dict | None, attempted_at: str):
        """Upsert one bounded snapshot; failure preserves the last good payload."""
        statement = (pg_insert if self.engine.dialect.name == "postgresql" else sqlite_insert)(snapshots)
        values = {"series": series, "payload": payload, "last_attempt": attempted_at,
                  "status": "success" if payload is not None else "failed"}
        statement = statement.values(**values)
        updates = {"last_attempt": statement.excluded.last_attempt, "status": statement.excluded.status}
        if payload is not None:
            updates["payload"] = statement.excluded.payload
        statement = statement.on_conflict_do_update(
            index_elements=["series"], set_=updates,
            where=statement.excluded.last_attempt >= snapshots.c.last_attempt,
        )
        with self.engine.begin() as connection:
            connection.execute(statement)

    def delete_prefix(self, prefix: str) -> int:
        """Delete snapshots with a literal, non-empty series prefix."""
        if not prefix:
            raise ValueError("A non-empty series prefix is required")
        # SQLite LIKE is case-insensitive by default; the substring comparison
        # also prevents deleting a differently cased series ID.
        statement = delete(snapshots).where(
            snapshots.c.series.startswith(prefix, autoescape=True),
            func.substr(snapshots.c.series, 1, len(prefix)) == prefix,
        )
        with self.engine.begin() as connection:
            return connection.execute(statement).rowcount

    def get(self, series: str) -> dict | None:
        with self.engine.connect() as connection:
            row = connection.execute(select(snapshots).where(snapshots.c.series == series)).mappings().first()
            return dict(row) if row else None


def configured_archive() -> MarketArchive | None:
    url = os.getenv("FINVISION_MARKET_DATABASE_URL") or os.getenv("DATABASE_URL")
    return MarketArchive(url) if url else None
