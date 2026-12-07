"""Resolve fully hash-locked requirements on a trusted Linux/amd64 Python 3.12 host."""
import subprocess
from pathlib import Path
from factory_reproducibility import require_hash_lock

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [
    ("scripts/requirements-factory.txt", "scripts/requirements-factory.lock"),
    ("ai-service/requirements-dev.txt", "ai-service/requirements-factory-validation.lock"),
]


def main():
    subprocess.run(["uv", "--version"], check=True)
    for source, target in TARGETS:
        subprocess.run(["uv", "pip", "compile", source, "--python-version", "3.12",
                        "--python-platform", "x86_64-unknown-linux-gnu",
                        "--generate-hashes", "--no-header", "--no-annotate",
                        "--output-file", target], cwd=ROOT, check=True)
        require_hash_lock(ROOT / target)
    print("Review and commit both lockfiles. No automatic commits were made.")


if __name__ == "__main__":
    main()
