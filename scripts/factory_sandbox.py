"""Restricted Docker adapter for a disposable runner; not a perfect security boundary."""
import os
import re
import selectors
import subprocess
import time
import uuid
from pathlib import Path


def bounded_process(args, timeout, output_limit=4 * 1024 * 1024):
    """Drain output with a hard byte budget and keep only a sanitized-input tail."""
    process = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    deadline = time.monotonic() + timeout
    tail, total = bytearray(), 0
    try:
        with selectors.DefaultSelector() as selector:
            selector.register(process.stdout, selectors.EVENT_READ)
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0 or not selector.select(remaining):
                    raise subprocess.TimeoutExpired(args, timeout)
                chunk = os.read(process.stdout.fileno(), 65536)
                if not chunk:
                    break
                total += len(chunk)
                if total > output_limit:
                    return subprocess.CompletedProcess(args, 125, "", "OutputLimitExceeded")
                tail.extend(chunk)
                if len(tail) > 100000:
                    del tail[:-100000]
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise subprocess.TimeoutExpired(args, timeout)
        return subprocess.CompletedProcess(args, process.wait(timeout=remaining),
                                           tail.decode(errors="replace"), "")
    finally:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=30)
        process.stdout.close()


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
            "--network=none", "--log-driver=none", "--read-only", "--cap-drop=ALL",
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
        return bounded_process(args, timeout)
    finally:
        subprocess.run(["docker", "rm", "-f", name], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=30, check=False)
