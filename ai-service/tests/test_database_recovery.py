"""Exercise real connection loss without using any configured application database."""
import os
from pathlib import Path
import subprocess

import pytest
from sqlalchemy import create_engine

from app import usage_limits as usage


@pytest.fixture(params=["sqlite", "postgres"] if os.getenv("TEST_PG_BIN") else ["sqlite"])
def outage(request, tmp_path, monkeypatch):
    """Return a switch for a private database. TEST_PG_BIN enables a disposable Postgres."""
    if request.param == "sqlite":
        directory = tmp_path / "online"
        directory.mkdir()
        engine = create_engine(f"sqlite:///{directory}/usage.db")
        offline = tmp_path / "offline"

        def switch(online):
            engine.dispose()
            if online:
                offline.rename(directory)
            else:
                directory.rename(offline)
    else:
        binaries = Path(os.environ["TEST_PG_BIN"])
        data = tmp_path / "data"
        subprocess.run([binaries / "initdb", "-D", data, "-U", "tester", "-A", "trust"],
                       check=True, timeout=30)
        # Only accept connections through the private temporary Unix socket.
        with (data / "postgresql.conf").open("a") as config:
            config.write(f"\nlisten_addresses = ''\nunix_socket_directories = '{tmp_path}'\n")
        engine = create_engine("postgresql+psycopg://tester@/postgres",
                               connect_args={"host": str(tmp_path), "connect_timeout": 2},
                               pool_pre_ping=True)

        def switch(online):
            subprocess.run([binaries / "pg_ctl", "-D", data, "-l", tmp_path / "postgres.log",
                            "-w", "-t", "20", "start" if online else "stop"], check=True)

        switch(True)

    monkeypatch.setattr(usage, "usage_store", usage.UsageStore(engine, key="synthetic"))
    monkeypatch.setattr(usage, "ai_daily_limit", lambda: 2)
    monkeypatch.setattr(usage, "_day", lambda now: "2026-04-01")
    try:
        yield switch
    finally:
        engine.dispose()
        if request.param == "postgres" and (data / "postmaster.pid").exists():
            switch(False)


def test_first_connection_can_recover(outage):
    outage(False)
    assert not usage.reserve_ai_call()
    outage(True)
    assert usage.reserve_ai_call()
    assert usage.reserve_ai_call()
    assert not usage.reserve_ai_call()


def test_restart_preserves_ai_and_agent_limits(outage):
    def step():
        return usage.reserve_agent_step("visitor", visitor_limit=2, daily_limit=5)

    assert usage.reserve_ai_call()
    assert step()
    outage(False)
    assert not usage.reserve_ai_call()
    assert not step()
    outage(True)
    assert usage.reserve_ai_call()
    assert step()
    assert not usage.reserve_ai_call()
    assert not step()
