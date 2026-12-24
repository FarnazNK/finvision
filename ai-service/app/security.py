"""Password hashing and short-lived JWT authentication."""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt


JWT_ALGORITHM = "HS256"
logger = logging.getLogger("finvision.security")

# Earlier versions fell back to this value, which is public in the git history.
_RETIRED_DEFAULT = "local-development-only-change-me"
# Local development only: random, so it can't be known, and lost on restart.
_EPHEMERAL_SECRET = secrets.token_urlsafe(48)


def accounts_enabled() -> bool:
    """Accounts are off unless explicitly enabled. There is no email verification,
    password reset, account lockout or session revocation, so do not enable them on
    a public deployment without adding those."""
    return os.getenv("FINVISION_ENABLE_ACCOUNTS", "").strip().lower() == "true"


def _secret_required() -> bool:
    """True for production, and wherever accounts live in a real database."""
    if "production" in (os.getenv("ENVIRONMENT"), os.getenv("VERCEL_ENV")) or os.getenv("RENDER"):
        return True
    return not os.getenv("DATABASE_URL", "sqlite://").startswith("sqlite")


def _secret() -> str:
    secret = os.getenv("FINVISION_JWT_SECRET", "").strip()
    if secret and secret != _RETIRED_DEFAULT:
        return secret
    if _secret_required():
        raise RuntimeError("FINVISION_JWT_SECRET must be set to a private random value")
    return _EPHEMERAL_SECRET


def check_configuration() -> None:
    """Called at startup so a missing secret stops the deployment, not each login."""
    if _secret() is _EPHEMERAL_SECRET:
        logger.warning("FINVISION_JWT_SECRET is not set; sign-ins will not survive a restart")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, salt_hex, digest_hex = encoded.split("$")
        if algorithm != "scrypt":
            return False
        expected = hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1
        )
        return hmac.compare_digest(expected.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"sub": str(user_id), "iat": now, "exp": now + timedelta(hours=2)},
        _secret(),
        algorithm=JWT_ALGORITHM,
    )


def decode_access_token(token: str) -> int:
    if not accounts_enabled():
        raise jwt.InvalidTokenError("Accounts are disabled")
    payload = jwt.decode(token, _secret(), algorithms=[JWT_ALGORITHM])
    user_id = payload.get("sub")
    if not isinstance(user_id, str) or not user_id.isdigit():
        raise jwt.InvalidTokenError("Invalid subject")
    return int(user_id)
