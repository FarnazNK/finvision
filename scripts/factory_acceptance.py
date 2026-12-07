"""Map approved criteria to fixed commands for trusted, pre-existing test files."""
import subprocess
from pathlib import Path, PurePosixPath


def commands(criteria):
    result = {}
    for item in criteria:
        test = item["test"]
        if not isinstance(test, str):
            raise ValueError("Expected test path")
        p = PurePosixPath(test)
        if p.is_absolute() or ".." in p.parts or str(p) != test or any(part.startswith(".") for part in p.parts):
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


def verify_test_paths(root, criteria):
    root = Path(root).resolve()
    result = commands(criteria)
    for item in criteria:
        target = root / item["test"]
        if not target.is_file() or target.resolve() != target:
            raise ValueError("Acceptance test must be a regular trusted file")
        subprocess.run(["git", "ls-files", "--error-unmatch", "--", item["test"]],
                       cwd=root, check=True, stdout=subprocess.DEVNULL)
    return result
