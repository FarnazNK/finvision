"""Create disposable Git worktrees for independently validated factory candidates.

Worktrees isolate working directories, not credentials or untrusted execution.
All commands are fixed; no model-supplied commands or branch names are accepted.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path


def run(root, *args, **kwargs):
    return subprocess.run(args, cwd=root, check=True, **kwargs)


@contextmanager
def candidate_worktree(root, branch=None):
    root = Path(root).resolve()
    with tempfile.TemporaryDirectory(prefix="finvision-worktree-") as tmp:
        candidate = Path(tmp) / "candidate"
        args = ["git", "worktree", "add"]
        if branch is None:
            args.append("--detach")
        else:
            if not re.fullmatch(r"factory/issue-[1-9][0-9]*-[0-9]+-[0-9]+", branch):
                raise ValueError("Invalid factory branch")
            args.extend(["-b", branch])
        run(root, *args, str(candidate), "HEAD")
        try:
            yield candidate
        finally:
            run(root, "git", "worktree", "remove", "--force", str(candidate))


def apply(root, candidate):
    shutil.copyfile(root / "factory-bundle.json", candidate / "factory-bundle.json")
    run(candidate, sys.executable, "scripts/factory_orchestrator.py", "apply")


def validate(root):
    if os.getenv("FACTORY_STRICT") == "1":
        from factory_validation import spec_for_bundle, validate_candidate
        bundle = json.loads((root / "factory-bundle.json").read_text())
        spec = spec_for_bundle(root, bundle)
        with candidate_worktree(root) as candidate:
            apply(root, candidate)
            data = validate_candidate(root, candidate, bundle, spec)
        (root / "factory-checks.json").write_text(json.dumps(data))
        return 0 if data["passed"] else 1
    with candidate_worktree(root) as candidate:
        apply(root, candidate)
        run(candidate, "npm", "ci", timeout=600)
        result = subprocess.run([sys.executable, "scripts/factory_checks.py"], cwd=candidate, check=False)
        report = candidate / "factory-checks.json"
        if not report.is_file():
            raise RuntimeError("Validation did not produce a report")
        shutil.copyfile(report, root / report.name)
        data = json.loads(report.read_text())
        if result.returncode == 0 and data.get("passed") is True:
            return 0
        if result.returncode != 0 and data.get("passed") is False:
            return 1
        raise RuntimeError("Inconsistent validation result")


def publish(root):
    if os.getenv("FACTORY_STRICT") == "1":
        from factory_validation import verify_publication
        bundle = json.loads((root / "factory-bundle.json").read_text())
        checks = json.loads((root / "factory-checks.json").read_text())
        verify_publication(root, bundle, checks)
    issue = os.environ["ISSUE_NUMBER"]
    run_id = os.environ["GITHUB_RUN_ID"]
    attempt = os.environ["GITHUB_RUN_ATTEMPT"]
    branch = f"factory/issue-{issue}-{run_id}-{attempt}"
    with candidate_worktree(root, branch) as candidate:
        apply(root, candidate)
        # Stage only the validated paths, never generated artifacts.
        files = json.loads((root / "factory-bundle.json").read_text())["files"]
        run(candidate, "git", "add", "--", *[item["path"] for item in files])
        run(candidate, "git", "-c", "user.name=github-actions[bot]", "-c",
            "user.email=41898282+github-actions[bot]@users.noreply.github.com",
            "commit", "-m", f"factory: proposed changes for issue #{issue}")
        run(candidate, "git", "push", "origin", f"HEAD:refs/heads/{branch}")
    print(branch)


if __name__ == "__main__":
    root = Path.cwd().resolve()
    if sys.argv[1:] == ["validate"]:
        raise SystemExit(validate(root))
    if sys.argv[1:] == ["publish"]:
        publish(root)
    else:
        raise SystemExit("Expected validate or publish")
