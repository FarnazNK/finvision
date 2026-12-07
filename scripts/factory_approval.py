"""Bind human approval to an exact issue, source revision and specification."""
import hashlib
import json
from pathlib import Path


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def approved_plan(root, issue, revision, paths, issue_content):
    spec = json.loads((Path(root) / "factory-specs" / f"{int(issue)}.json").read_text())
    if spec["issue"] != int(issue) or spec["revision"] != revision:
        raise ValueError("Approval is stale or belongs to another issue")
    if spec["issue_digest"] != digest(issue_content) or sorted(spec["paths"]) != sorted(paths):
        raise ValueError("Issue or authorized paths changed after approval")
    if not isinstance(spec["plan"], str) or not spec["plan"].strip():
        raise ValueError("Missing approved plan")
    criteria = spec["acceptance"]
    if not isinstance(criteria, list) or not criteria or any(not isinstance(c, dict) or not isinstance(c.get("id"), str) or not c["id"] or not isinstance(c.get("description"), str) or not c["description"] for c in criteria):
        raise ValueError("Each criterion needs an ID and description")
    if len({c["id"] for c in criteria}) != len(criteria):
        raise ValueError("Duplicate criterion")
    return spec
