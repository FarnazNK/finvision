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


def pinned_image(value):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]*@sha256:[0-9a-f]{64}", value or ""):
        raise ValueError("Container image must be pinned by registry digest")
    return value


def require_hash_lock(path):
    # Structural precheck; pip --require-hashes performs actual verification.
    lines = Path(path).read_text().replace(chr(92) + "\n", " ").splitlines()
    active = [line.strip() for line in lines if line.strip() and not line.lstrip().startswith("#")]
    if not active:
        raise ValueError("Empty dependency lock")
    for line in active:
        requirement, marker, hashes = line.partition(" --hash=")
        if not marker or not re.match(r"^[A-Za-z0-9_.-]+(?:\[[A-Za-z0-9_,.-]+\])?==[^\s;]+(?:\s*;[^\n]+)?$", requirement.rstrip()):
            raise ValueError("Every dependency must have an exact version and hashes")
        if not re.fullmatch(r"sha256:[0-9a-f]{64}(?:\s+--hash=sha256:[0-9a-f]{64})*", hashes.strip()):
            raise ValueError("Invalid dependency hashes")
