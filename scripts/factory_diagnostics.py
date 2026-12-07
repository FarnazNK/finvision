"""Fail closed on diagnostics: only allowlisted categories cross the model boundary."""
import re

RULES = {
    "syntax": r"SyntaxError|TS1[0-9]{3}",
    "type": r"TypeError|TS2[0-9]{3}",
    "assertion": r"AssertionError|Assertion failed",
    "import": r"ModuleNotFoundError|Cannot find module|ImportError",
    "timeout": r"TimeoutExpired|timed out",
    "lint": r"ESLint|lint error",
}


def summarize(check, output, returncode):
    # Never forward raw logs, paths, source snippets, arbitrary strings or secrets.
    output = output[-100000:]
    return {"check": check, "exit_code": int(returncode),
            "categories": sorted(k for k, pattern in RULES.items() if re.search(pattern, output, re.I))}
