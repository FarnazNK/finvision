"""Map approved acceptance criteria to trusted, pre-existing test commands."""
from pathlib import PurePosixPath


def commands(criteria):
    result = {}
    for item in criteria:
        test = item["test"]
        if not isinstance(test, str):
            raise ValueError("Expected test path")
        p = PurePosixPath(test)
        if p.is_absolute() or ".." in p.parts or str(p) != test:
            raise ValueError("Invalid test path")
        if test.startswith("ai-service/tests/test_") and test.endswith(".py") and len(p.parts) == 3:
            cmd = ["python", "-m", "pytest", "-q", test]
        elif test.startswith("src/") and test.endswith((".test.ts", ".test.tsx")):
            cmd = ["npm", "test", "--", "--runInBand", "--runTestsByPath", test]
        else:
            raise ValueError("Only existing trusted test files are accepted")
        if item["id"] in result:
            raise ValueError("Duplicate criterion")
        result[item["id"]] = cmd
    if not result:
        raise ValueError("No executable criteria")
    return result
