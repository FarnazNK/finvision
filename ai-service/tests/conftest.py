import pytest


@pytest.fixture(autouse=True)
def _accounts_enabled(monkeypatch):
    """Accounts are off by default; the account tests exercise the opt-in mode."""
    monkeypatch.setenv("FINVISION_ENABLE_ACCOUNTS", "true")
