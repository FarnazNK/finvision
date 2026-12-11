"""Only allowlisted diagnostic categories and compiler codes cross the model boundary."""
import re

RULES = {
    "syntax": r"SyntaxError|TS1[0-9]{3}",
    "type": r"TypeError|TS2[0-9]{3}",
    "assertion": r"AssertionError|Assertion failed",
    "import": r"ModuleNotFoundError|Cannot find module|ImportError",
    "timeout": r"TimeoutExpired|timed out",
    "lint": r"ESLint|lint error",
    "output_limit": r"OutputLimitExceeded",
}


def summarize(check, output, returncode):
    output = output[-100000:]
    return {"check": check, "exit_code": int(returncode),
            "categories": sorted(k for k, pattern in RULES.items() if re.search(pattern, output, re.I)),
            "codes": sorted(set(re.findall(r"\bTS[0-9]{4}\b", output)))[:30]}
