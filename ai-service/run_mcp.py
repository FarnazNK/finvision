"""Launch the FinVision MCP server over stdio from any working directory.

Agents start MCP servers from wherever they happen to be running, so this
script puts `ai-service/` on the import path before starting the server.

    python ai-service/run_mcp.py

Fill in the real figures of an answer, on this computer only. Paste the answer, then
press Ctrl+D (Ctrl+Z and Enter on Windows):

    python ai-service/run_mcp.py fill client-a
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.client_session import ClientError, OpenClient  # noqa: E402
from app.mcp_server import mcp  # noqa: E402


def fill(client: str) -> int:
    try:
        filled = OpenClient.read(client).fill(sys.stdin.read())
    except ClientError as exc:
        print(exc, file=sys.stderr)
        return 1
    print(filled.text)
    if filled.problems:
        print(f"\nDo not trust this answer. Not from FinVision: {', '.join(filled.problems)}", file=sys.stderr)
    return 1 if filled.problems else 0


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "fill":
        sys.exit(fill(sys.argv[2]))
    mcp.run(transport="stdio")
