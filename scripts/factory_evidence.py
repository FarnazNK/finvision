"""Verify deterministic check results bound to a specific candidate and spec."""
from factory_approval import digest


def report(bundle, spec, results):
    expected = {c["id"] for c in spec["acceptance"]}
    if not expected or len(expected) != len(spec["acceptance"]) or set(results) != expected or any(type(v) is not bool for v in results.values()):
        raise ValueError("Incomplete or unexpected criterion results")
    return {"candidate_digest": digest(bundle), "spec_digest": digest(spec),
            "criteria": results, "test_files": {c["id"]: c["test"] for c in spec["acceptance"]},
            "passed": all(results.values())}


def verify(bundle, spec, evidence):
    expected = report(bundle, spec, evidence["criteria"])
    if evidence != expected or expected["passed"] is not True:
        raise ValueError("Missing, stale or failing acceptance evidence")
