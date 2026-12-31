"""The live API starts from nothing after a quiet spell, so starting must stay cheap."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_starting_the_api_loads_nothing_heavy():
    code = "import sys, app.main; print([m for m in ('anthropic', 'scipy.optimize', 'scipy.stats') if m in sys.modules])"
    result = subprocess.run([sys.executable, "-c", code], cwd=ROOT, capture_output=True, text=True, timeout=60)
    assert result.stdout.strip() == "[]", result.stdout + result.stderr


def test_live_requirements_have_no_local_ai_package():
    assert "anthropic" not in (ROOT / "requirements.txt").read_text()
