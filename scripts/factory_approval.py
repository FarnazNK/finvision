"""Bind a reviewed specification to an issue and the exact trusted source tree."""
import hashlib
import json
import re
import subprocess
from pathlib import Path


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def base_fingerprint(root):
    """Exclude only the spec directory, so a spec-only approval PR is possible."""
    subprocess.run(["git", "diff", "--quiet", "HEAD", "--"], cwd=root, check=True)
    raw = subprocess.check_output(["git", "ls-tree", "-r", "-z", "HEAD"], cwd=root)
    entries = [entry for entry in raw.split(b"\0") if entry and not entry.split(b"\t", 1)[1].startswith(b"factory-specs/")]
    return hashlib.sha256(b"\0".join(entries)).hexdigest()


def load_spec(root, issue, revision, paths=None):
    if not re.fullmatch(r"[1-9][0-9]*", str(issue)):
        raise ValueError("Invalid issue number")
    path = Path(root).resolve() / "factory-specs" / f"{issue}.json"
    if not path.is_file() or path.resolve() != path:
        raise ValueError("Missing trusted approval spec")
    subprocess.run(["git", "ls-files", "--error-unmatch", "--", str(path.relative_to(Path(root).resolve()))],
                   cwd=root, check=True, stdout=subprocess.DEVNULL)
    spec = json.loads(path.read_text(encoding="utf-8"))
    if spec["issue"] != int(issue) or spec["revision"] != revision:
        raise ValueError("Approval is stale or belongs to another issue")
    approved = spec["paths"]
    if not isinstance(approved, list) or not 1 <= len(approved) <= 4 or any(not isinstance(p, str) for p in approved) or len(set(approved)) != len(approved):
        raise ValueError("Invalid approved paths")
    if paths is not None and sorted(approved) != sorted(paths):
        raise ValueError("Authorized paths changed after approval")
    if not isinstance(spec["plan"], str) or not spec["plan"].strip():
        raise ValueError("Missing approved plan")
    criteria = spec["acceptance"]
    if not isinstance(criteria, list) or not criteria or any(not isinstance(c, dict) or not isinstance(c.get("id"), str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", c["id"]) or not isinstance(c.get("description"), str) or not c["description"].strip() for c in criteria):
        raise ValueError("Each criterion needs an ID and description")
    if len({c["id"] for c in criteria}) != len(criteria):
        raise ValueError("Duplicate criterion")
    return spec


def approved_plan(root, issue, revision, paths, issue_content):
    spec = load_spec(root, issue, revision, paths)
    if spec["issue_digest"] != digest(issue_content):
        raise ValueError("Issue changed after approval")
    return spec
