"""A missing signing secret must never fall back to a value anyone can read."""
import time

import jwt
import pytest

from app import persistence, security

PUBLIC = "local-development-only-change-me"


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    for name in ("FINVISION_JWT_SECRET", "ENVIRONMENT", "VERCEL_ENV", "RENDER", "DATABASE_URL"):
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize("name,value", [
    ("ENVIRONMENT", "production"), ("VERCEL_ENV", "production"), ("RENDER", "true"),
    ("DATABASE_URL", "postgresql+psycopg://user@host/db")])
@pytest.mark.parametrize("secret", [None, "", "  ", PUBLIC])
def test_startup_fails_without_a_private_secret(monkeypatch, name, value, secret):
    monkeypatch.setenv(name, value)
    if secret is not None:
        monkeypatch.setenv("FINVISION_JWT_SECRET", secret)
    with pytest.raises(RuntimeError, match="FINVISION_JWT_SECRET"):
        security.check_configuration()
    monkeypatch.setenv("FINVISION_JWT_SECRET", "a-private-value")
    security.check_configuration()


def test_local_development_works_but_the_old_default_cannot_forge_a_token():
    security.check_configuration()
    assert security.decode_access_token(security.create_access_token(7)) == 7
    forged = jwt.encode({"sub": "7", "exp": time.time() + 60}, PUBLIC, algorithm="HS256")
    with pytest.raises(jwt.InvalidTokenError):
        security.decode_access_token(forged)


def test_account_connections_are_checked_before_reuse():
    assert persistence.engine.pool._pre_ping is True
