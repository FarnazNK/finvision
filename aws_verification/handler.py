"""Lambda-compatible, offline-only public-company verification example.

Only synthetic fixtures are accepted. No network, AWS credential discovery,
model inference, account data, or cloud resource creation occurs here.
"""
from __future__ import annotations

import hashlib
import json
import logging
import time

log = logging.getLogger(__name__)
FIXTURES = {
    "match": [
        {"source": "synthetic-registry", "company_id": "DEMO-001", "name": "Example Finance"},
        {"source": "synthetic-filing", "company_id": "DEMO-001", "name": "Example Finance"},
    ],
    "conflict": [
        {"source": "synthetic-registry", "company_id": "DEMO-001", "name": "Example Finance"},
        {"source": "synthetic-filing", "company_id": "DEMO-002", "name": "Example Finance"},
    ],
    "missing": [
        {"source": "synthetic-registry", "company_id": "DEMO-001", "name": "Example Finance"},
    ],
}


def canonical_json(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()


def verify_fixture(scenario: str) -> dict:
    if not isinstance(scenario, str) or scenario not in FIXTURES:
        raise ValueError("Unknown synthetic scenario")
    evidence = [dict(record) for record in FIXTURES[scenario]]
    identifiers = {record["company_id"] for record in evidence}
    names = {record["name"].strip().casefold() for record in evidence}
    sources = {record["source"] for record in evidence}
    if len(identifiers) != 1 or len(names) != 1:
        decision = "conflicting_evidence"
    elif len(sources) < 2:
        decision = "insufficient_evidence"
    else:
        decision = "consistent_fixture"
    result = {
        "schema_version": 1,
        "mode": "synthetic_offline",
        "scenario": scenario,
        "decision": decision,
        "human_review_required": decision != "consistent_fixture",
        "evidence": evidence,
        "limitations": "Synthetic source agreement only; not identity or compliance certification.",
    }
    result["report_id"] = hashlib.sha256(canonical_json(result)).hexdigest()
    return result


def lambda_handler(event, context=None):
    """AWS Lambda event/response contract, also callable as plain local Python."""
    started = time.perf_counter()
    try:
        if not isinstance(event, dict) or set(event) != {"scenario"}:
            raise ValueError("Expected only a synthetic scenario")
        report = verify_fixture(event["scenario"])
        status, result = 200, report
        outcome = report["decision"]
    except ValueError:
        status, result, outcome = 400, {"error": "Invalid synthetic scenario"}, "invalid_input"
    # Log bounded operational fields only; never log event or evidence.
    log.info("verification outcome=%s status=%s duration_ms=%.2f",
             outcome, status, (time.perf_counter() - started) * 1000)
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": canonical_json(result).decode(),
    }
