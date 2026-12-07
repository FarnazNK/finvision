"""Validate immutable runtime identities; never invent or silently accept digests."""
import hashlib
import re
from pathlib import Path


def verify_file(path, expected):
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("Expected SHA-256")
    if hashlib.sha256(Path(path).read_bytes()).hexdigest() != expected:
        raise ValueError("Artifact digest mismatch")


def verify_model_manifest(expected, tags):
    actual = {item["name"]: item["digest"].removeprefix("sha256:") for item in tags["models"]}
    for name, value in expected.items():
        if not re.fullmatch(r"[0-9a-f]{64}", value) or actual.get(name) != value:
            raise ValueError("Model identity mismatch")
    if not expected:
        raise ValueError("Empty model manifest")


def require_hash_lock(path):
    # Structural precheck only; pip --require-hashes performs actual verification.
    lines = Path(path).read_text().replace("\\\n", " ").splitlines()
    active = [line.strip() for line in lines if line.strip() and not line.lstrip().startswith("#")]
    if not active or any(not re.fullmatch(r"[A-Za-z0-9_.-]+==[^\s;]+(?:\s+--hash=sha256:[0-9a-f]{64})+", line) for line in active):
        raise ValueError("Every dependency must be pinned and hash-locked")
