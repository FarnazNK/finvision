"""Restricted Docker adapter for a disposable runner; not a perfect security boundary."""
import re
import subprocess
import uuid
from pathlib import Path


def run(image, source, command, timeout=180, cwd="."):
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", image):
        raise ValueError("Use a local immutable Docker image ID")
    source = Path(source).resolve()
    if not source.is_dir() or "," in str(source) or (source / ".git").exists():
        raise ValueError("Expected clean source export without Git metadata")
    if cwd not in (".", "ai-service"):
        raise ValueError("Invalid working directory")
    name = "finvision-check-" + uuid.uuid4().hex
    args = ["docker", "run", "--rm", "--name", name, "--pull=never",
            "--network=none", "--read-only", "--cap-drop=ALL",
            "--security-opt=no-new-privileges", "--pids-limit=256",
            "--memory=6g", "--cpus=2", "--user=1000:1000",
            "--tmpfs=/tmp:rw,exec,nosuid,nodev,size=4g,mode=1777",
            "--mount", f"type=bind,source={source},target=/candidate,readonly",
            "--env", "HOME=/tmp", "--env", "CI=true",
            "--env", "PYTHONDONTWRITEBYTECODE=1",
            "--env", "PYTHONPATH=/tmp/work/ai-service",
            "--workdir", "/tmp", "--entrypoint", "sh", image,
            "-ec", 'mkdir /tmp/work; cp -R /candidate/. /tmp/work/; cp -R /opt/factory/node_modules /tmp/work/; cd "/tmp/work/$1"; shift; exec "$@"',
            "sandbox", cwd, *command]
    try:
        return subprocess.run(args, timeout=timeout, capture_output=True, text=True,
                              errors="replace", check=False)
    finally:
        subprocess.run(["docker", "rm", "-f", name], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=30, check=False)
