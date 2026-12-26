import pytest


@pytest.fixture(autouse=True)
def _accounts_enabled(monkeypatch):
    """Accounts are off by default; the account tests exercise the opt-in mode."""
    monkeypatch.setenv("FINVISION_ENABLE_ACCOUNTS", "true")


@pytest.fixture(autouse=True)
def _closed_circuit_breaker(monkeypatch):
    """Failures simulated by one test must not pause the AI in the next."""
    from app import circuit_breaker
    monkeypatch.setattr(circuit_breaker, "_local", {})
