"""Fixed validation commands; never execute commands supplied by an agent."""
import json
import os
import shutil
import subprocess
from pathlib import Path
from factory_diagnostics import summarize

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
    diagnostics = []
    for name, command, cwd in CHECKS:
        try:
            result = subprocess.run(command, cwd=cwd, timeout=180, check=False, capture_output=True, text=True, errors="replace")
            if result.returncode:
                failed.append(name)
                diagnostics.append(summarize(name, (result.stdout or "") + (result.stderr or ""), result.returncode))
        except (OSError, subprocess.TimeoutExpired) as exc:
            failed.append(name)
            diagnostics.append(summarize(name, type(exc).__name__, 1))
    if os.getenv("ISSUE_NUMBER") == "88":
        fixture = Path("src/utils/factory-88.test.ts")
        try:
            shutil.copyfile("scripts/factory-acceptance-88.ts", fixture)
            result = subprocess.run(["npm", "test", "--", "--runInBand", "--runTestsByPath", str(fixture)], timeout=180, check=False)
            if result.returncode:
                failed.append("issue 88 acceptance")
                diagnostics.append(summarize("issue 88 acceptance", (result.stdout or "") + (result.stderr or ""), result.returncode))
        except (OSError, subprocess.TimeoutExpired) as exc:
            failed.append("issue 88 acceptance")
            diagnostics.append(summarize("issue 88 acceptance", type(exc).__name__, 1))
        finally:
            fixture.unlink(missing_ok=True)
    return {"passed": not failed, "failed_checks": failed, "diagnostics": diagnostics}


if __name__ == "__main__":
    result = run_checks()
    Path("factory-checks.json").write_text(json.dumps(result))
    raise SystemExit(0 if result["passed"] else 1)
