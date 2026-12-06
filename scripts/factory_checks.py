"""Fixed validation commands; never execute commands supplied by an agent."""
import json
import os
import shutil
import subprocess
from pathlib import Path

CHECKS = [
    ("typecheck", ["npm", "run", "typecheck"], "."),
    ("lint", ["npm", "run", "lint"], "."),
    ("frontend tests", ["npm", "test", "--", "--runInBand"], "."),
    ("build", ["npm", "run", "build"], "."),
    ("dependency audit", ["npm", "audit", "--omit=dev", "--audit-level=high"], "."),
    ("backend tests", ["python", "-m", "pytest", "-q"], "ai-service"),
    ("offline assistant evals", ["python", "-m", "evals.run"], "ai-service"),
]


def run_checks():
    failed = []
    for name, command, cwd in CHECKS:
        try:
            result = subprocess.run(command, cwd=cwd, timeout=180, check=False)
            if result.returncode:
                failed.append(name)
        except (OSError, subprocess.TimeoutExpired):
            failed.append(name)
    if os.getenv("ISSUE_NUMBER") == "88":
        fixture = Path("src/utils/factory-88.test.ts")
        try:
            shutil.copyfile("scripts/factory-acceptance-88.ts", fixture)
            result = subprocess.run(["npm", "test", "--", "--runInBand", "--runTestsByPath", str(fixture)], timeout=180, check=False)
            if result.returncode:
                failed.append("issue 88 acceptance")
        except (OSError, subprocess.TimeoutExpired):
            failed.append("issue 88 acceptance")
        finally:
            fixture.unlink(missing_ok=True)
    return {"passed": not failed, "failed_checks": failed}


if __name__ == "__main__":
    result = run_checks()
    Path("factory-checks.json").write_text(json.dumps(result))
    raise SystemExit(0 if result["passed"] else 1)
