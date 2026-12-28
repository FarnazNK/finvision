"""Where each review stands, so a repeated or restarted run cannot act twice.

pending -> approved -> delivered
        -> rejected
no_action: nothing to approve
"""
from __future__ import annotations

import json
import sqlite3
from contextlib import closing
from datetime import datetime, timezone


class ReviewStore:
    def __init__(self, path: str):
        self.path = path
        with closing(self._connect()) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, status TEXT NOT NULL, report TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS events (review TEXT NOT NULL, at TEXT NOT NULL, "
                       "event TEXT NOT NULL, detail TEXT NOT NULL)")

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=5)

    @staticmethod
    def _log(db, review: str, event: str, detail: str = "") -> None:
        db.execute("INSERT INTO events VALUES (?, ?, ?, ?)",
                   (review, datetime.now(timezone.utc).isoformat(timespec="seconds"), event, detail))

    def get(self, review: str) -> dict | None:
        with closing(self._connect()) as db:
            row = db.execute("SELECT status, report FROM reviews WHERE id = ?", (review,)).fetchone()
        return {"reviewId": review, "status": row[0], **json.loads(row[1])} if row else None

    def add(self, review: str, status: str, report: dict) -> dict:
        """Saves a review, or returns the saved one if the same input arrived first."""
        with closing(self._connect()) as db, db:
            added = db.execute("INSERT OR IGNORE INTO reviews VALUES (?, ?, ?)", (review, status, json.dumps(report))).rowcount
            if added:
                self._log(db, review, "created", status)
        return self.get(review)

    def move(self, review: str, start: str, end: str, detail: str) -> bool:
        """One atomic step. False if the review was not in `start`, so only one caller can win."""
        with closing(self._connect()) as db, db:
            moved = db.execute("UPDATE reviews SET status = ? WHERE id = ? AND status = ?", (end, review, start)).rowcount
            if moved:
                self._log(db, review, end, detail)
        return bool(moved)

    def history(self, review: str) -> list[dict]:
        with closing(self._connect()) as db:
            rows = db.execute("SELECT at, event, detail FROM events WHERE review = ? ORDER BY rowid", (review,)).fetchall()
        return [dict(zip(("at", "event", "detail"), row)) for row in rows]
