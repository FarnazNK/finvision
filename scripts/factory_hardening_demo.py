"""Offline reusable adapter demonstration; no model, GitHub token or Docker needed."""
import json
from factory_patch import apply_edits
from factory_diagnostics import summarize
from factory_acceptance import commands
from factory_evidence import report, verify


def main():
    source = "def add(a, b):\n    return a - b\n"
    changed = apply_edits(source, [{"old": "return a - b", "new": "return a + b"}])
    bundle = {"files": [{"path": "example.py", "content": changed}]}
    spec = {"acceptance": [{"id": "addition", "description": "2 + 3 equals 5",
                            "test": "ai-service/tests/test_example.py"}]}
    # Illustrative evidence only: production results must come from executed tests.
    evidence = report(bundle, spec, {"addition": True})
    verify(bundle, spec, evidence)
    print(json.dumps({"example_only": True, "changed_source": changed,
                      "acceptance_commands": commands(spec["acceptance"]),
                      "sanitized_diagnostic": summarize("typecheck", "TS2322 private text omitted", 1),
                      "illustrative_evidence": evidence}, indent=2))


if __name__ == "__main__":
    main()
