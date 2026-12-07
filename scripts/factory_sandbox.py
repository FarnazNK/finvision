"""Restricted Docker execution adapter; image must be built from trusted inputs."""
import re
import subprocess
from pathlib import Path


def run(image, source, command, timeout=180):
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", image):
        raise ValueError("Use a local immutable Docker image ID")
    source = Path(source).resolve()
    if not source.is_dir() or "," in str(source):
        raise ValueError("Invalid source directory")
    # No host credentials, Docker socket, network, writable source or Git metadata.
    args = ["docker", "run", "--rm", "--network=none", "--read-only",
            "--cap-drop=ALL", "--security-opt=no-new-privileges",
            "--pids-limit=256", "--memory=4g", "--cpus=2",
            "--user=1000:1000", "--tmpfs=/tmp:rw,nosuid,nodev,size=2g,mode=1777",
            "--mount", f"type=bind,source={source},target=/candidate,readonly",
            "--env", "HOME=/tmp", "--workdir", "/tmp", image,
            "sh", "-ec", 'mkdir /tmp/work; cp -R /candidate/. /tmp/work/; cd /tmp/work; exec "$@"',
            "sandbox", *command]
    return subprocess.run(args, timeout=timeout, capture_output=True, text=True,
                          errors="replace", check=False)
