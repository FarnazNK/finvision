"""One MCP session, one client, no figures for the AI.

The session loads a portfolio from a folder on this computer and remembers it. It can
never open a second client, and its tools return placeholders such as {{F3}}. The person
fills in the real values on their own computer: python ai-service/run_mcp.py fill <client>
"""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from mcp.server.mcpserver.exceptions import ToolError

from . import analytics
from .privacy import MaskingSession, Rendered, mask_tool_output, masked_snapshot, render_answer
from .schemas import PortfolioSnapshot

EXAMPLES = Path(__file__).resolve().parents[1] / "example_clients"
CLIENT_ID = re.compile(r"[a-z0-9][a-z0-9_-]{0,39}")
MAX_FILE_BYTES = 2_000_000
# Every result is masked once, at full length and in this order, so a placeholder means the
# same value in the session and in the fill command.
FULL: dict[str, dict[str, int]] = {"get_portfolio_summary": {}, "get_allocation": {}, "get_concentration": {"top_n": 50},
                                   "get_top_movers": {"n": 20}, "get_recent_activity": {"limit": 100}}


class ClientError(ToolError):
    """Safe to show to the AI: it never contains a path or a value from the file."""


def load(client: str) -> PortfolioSnapshot:
    from .mcp_server import PortfolioInput  # avoid import cycle

    if not CLIENT_ID.fullmatch(client):
        raise ClientError("A client code has only lower-case letters, digits, - and _.")
    folder = Path(os.getenv("FINVISION_CLIENTS_DIR") or EXAMPLES).resolve()
    path = (folder / f"{client}.json").resolve()
    if path.parent != folder or not path.is_file():  # A link may not lead out of the folder.
        raise ClientError("There is no client with that code.")
    try:
        if path.stat().st_size > MAX_FILE_BYTES:
            raise ValueError
        return PortfolioInput.model_validate(json.loads(path.read_text(encoding="utf-8"))).to_snapshot()
    except (OSError, ValueError):
        raise ClientError("That client's file could not be read. Check it on your computer.") from None


@dataclass
class OpenClient:
    client: str
    snapshot: PortfolioSnapshot
    masking: MaskingSession
    results: dict[str, dict[str, Any]]

    @classmethod
    def read(cls, client: str) -> "OpenClient":
        snapshot = load(client)
        masking = MaskingSession(currency=snapshot.baseCurrency)
        results = {tool: mask_tool_output(tool, analytics.TOOLS[tool](snapshot, **full), masking) for tool, full in FULL.items()}
        return cls(client, snapshot, masking, results)

    def result(self, tool: str, limit: int | None = None) -> dict[str, Any]:
        return {key: value[:limit] if isinstance(value, list) else value for key, value in self.results[tool].items()}

    def fill(self, draft: str) -> Rendered:
        return render_answer(draft, self.masking, self.snapshot)


@dataclass
class ClientSession:
    """What one connection remembers. It is created with the connection and gone with it."""
    current: OpenClient | None = field(default=None, repr=False)

    def open(self, client: str) -> dict[str, Any]:
        if self.current and self.current.client != client:
            raise ClientError("This session belongs to another client. Start a new session to work on this one.")
        self.current = self.current or OpenClient.read(client)
        return {**masked_snapshot(self.current.snapshot), "client": client}
