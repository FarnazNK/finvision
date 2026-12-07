"""Role routing and validation of distinct immutable model identities."""
import os
import re


def reviewer_model(role, default):
    key = ("FACTORY_SECURITY_MODEL" if role == "privacy and security reviewer" else
           "FACTORY_QA_MODEL" if role == "financial correctness and QA reviewer" else
           "FACTORY_DEVELOPER_MODEL")
    return os.environ.get(key, default)


def require_diversity(identities):
    values = [identities[k] for k in ("developer", "security", "qa")]
    if any(not re.fullmatch(r"(?:sha256:)?[0-9a-f]{64}", v) for v in values) or len(set(v.removeprefix("sha256:") for v in values)) != 3:
        raise ValueError("Three distinct verified model digests are required")
