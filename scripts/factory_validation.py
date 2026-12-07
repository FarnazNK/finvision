"""Host-side verification: candidate code only executes in the restricted container."""
import hashlib
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from factory_approval import base_fingerprint, load_spec
from factory_acceptance import verify_test_paths
from factory_diagnostics import summarize
from factory_evidence import report, verify
from factory_checks import CHECKS
from factory_runtime import build_validation_image
from factory_sandbox import run as sandbox_run


def spec_for_bundle(root, bundle):
    from factory_orchestrator import validate
    validate(bundle, root=root)
    spec = load_spec(root, os.environ["ISSUE_NUMBER"], base_fingerprint(root))
    if any(item["path"] not in spec["paths"] for item in bundle["files"]):
        raise ValueError("Candidate exceeds approved specification")
    verify_test_paths(root, spec["acceptance"])
    return spec


def export_tracked(candidate, destination):
    raw = subprocess.check_output(["git", "ls-files", "-z"], cwd=candidate)
    for name in raw.decode().split("\0"):
        if not name:
            continue
        source = candidate / name
        if not source.is_file() or source.resolve() != source:
            raise ValueError("Only regular tracked files may enter the sandbox")
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)


def validate_candidate(root, candidate, bundle, spec):
    image = build_validation_image(root)
    failed, diagnostics, criterion_results = [], [], {}
    with tempfile.TemporaryDirectory(prefix="finvision-export-") as tmp:
        export = Path(tmp) / "source"
        export.mkdir(mode=0o755)
        export_tracked(candidate, export)
        # TemporaryDirectory is mode 0700; allow the unprivileged container UID to
        # traverse the bind source without exposing any other host directory.
        def check(name, command, cwd=".", trusted_host=False):
            try:
                if trusted_host:
                    result = subprocess.run(command, cwd=root, timeout=180, check=False,
                                            capture_output=True, text=True, errors="replace")
                else:
                    result = sandbox_run(image, export, command, cwd=cwd)
                if result.returncode == 0:
                    return True
                diagnostic = summarize(name, (result.stdout or "") + (result.stderr or ""), result.returncode)
            except (OSError, subprocess.TimeoutExpired) as exc:
                diagnostic = summarize(name, type(exc).__name__, 1)
            failed.append(name)
            diagnostics.append(diagnostic)
            return False

        for name, command, cwd in CHECKS:
            check(name, command, cwd, trusted_host=(name == "dependency audit"))
        for criterion, command in verify_test_paths(root, spec["acceptance"]).items():
            criterion_results[criterion] = check("acceptance:" + criterion, command)
    evidence = report(bundle, spec, criterion_results)
    runtime = {"image_id": image,
               "backend_lock_sha256": hashlib.sha256((root / "ai-service/requirements-factory-validation.lock").read_bytes()).hexdigest(),
               "frontend_lock_sha256": hashlib.sha256((root / "package-lock.json").read_bytes()).hexdigest(),
               "node_image": os.environ["FACTORY_NODE_IMAGE"], "python_image": os.environ["FACTORY_PYTHON_IMAGE"]}
    return {"passed": not failed and evidence["passed"], "failed_checks": failed,
            "diagnostics": diagnostics, "evidence": evidence, "runtime": runtime}


def verify_publication(root, bundle, checks):
    spec = spec_for_bundle(root, bundle)
    if checks.get("passed") is not True or checks.get("failed_checks") != []:
        raise ValueError("Candidate did not pass all required checks")
    verify(bundle, spec, checks["evidence"])
