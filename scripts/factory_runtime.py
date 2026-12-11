"""Trusted setup for immutable local inference and offline validation images."""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen
from factory_reproducibility import pinned_image, require_hash_lock, verify_model_manifest
from factory_reviewers import require_diversity, require_family_diversity

ROLES = {"developer": "FACTORY_DEVELOPER_MODEL", "security": "FACTORY_SECURITY_MODEL",
         "qa": "FACTORY_QA_MODEL"}


def model_config():
    models = {role: os.environ.get(key, "") for role, key in ROLES.items()}
    manifest = json.loads(os.environ.get("FACTORY_MODEL_MANIFEST", "{}"))
    if any(not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}", name) for name in models.values()):
        raise ValueError("Configure explicit model names for all three roles")
    if set(manifest) != set(models.values()):
        raise ValueError("Manifest must contain exactly the configured models")
    require_diversity({role: manifest[name] for role, name in models.items()})
    return models, manifest


def verify_models(planner=False):
    models, manifest = model_config()
    if planner:
        manifest = {models['developer']: manifest[models['developer']]}
    with urlopen("http://127.0.0.1:11434/api/tags", timeout=30) as response:
        tags = json.load(response)
    verify_model_manifest(manifest, tags)
    if not planner:
        require_family_diversity(tags, models.values())
    return models


def start_models(planner=False):
    models, _ = model_config()
    image = pinned_image(os.environ.get("FACTORY_OLLAMA_IMAGE", ""))
    subprocess.run(["docker", "run", "-d", "--name", "factory-ollama",
                    "-p", "127.0.0.1:11434:11434", "-e", "OLLAMA_NO_CLOUD=1",
                    "-e", "OLLAMA_NUM_PARALLEL=1", "-e", "OLLAMA_MAX_LOADED_MODELS=1", image], check=True)
    for _ in range(60):
        try:
            with urlopen("http://127.0.0.1:11434/api/tags", timeout=2):
                break
        except OSError:
            time.sleep(2)
    else:
        raise RuntimeError("Ollama did not become ready")
    for name in ([models['developer']] if planner else models.values()):
        subprocess.run(["docker", "exec", "factory-ollama", "ollama", "pull", name], check=True)
    verify_models(planner=planner)


def build_validation_image(root):
    root = Path(root).resolve()
    require_hash_lock(root / "ai-service/requirements-factory-validation.lock")
    node = pinned_image(os.environ.get("FACTORY_NODE_IMAGE", ""))
    python = pinned_image(os.environ.get("FACTORY_PYTHON_IMAGE", ""))
    with tempfile.TemporaryDirectory() as tmp:
        iid = Path(tmp) / "iid"
        subprocess.run(["docker", "build", "--platform", "linux/amd64", "--pull",
                        "--build-arg", "NODE_IMAGE=" + node, "--build-arg", "PYTHON_IMAGE=" + python,
                        "--iidfile", str(iid), "-f", "scripts/factory_validation.Dockerfile", "."],
                       cwd=root, check=True, timeout=900)
        image = iid.read_text().strip()
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", image):
        raise ValueError("Invalid validation image ID")
    return image


if __name__ == "__main__":
    if sys.argv[1:] == ["models"]:
        start_models()
    elif sys.argv[1:] == ["planner"]:
        start_models(planner=True)
    elif sys.argv[1:] == ["lock"]:
        require_hash_lock("scripts/requirements-factory.lock")
    else:
        raise SystemExit("Expected models, planner or lock")
