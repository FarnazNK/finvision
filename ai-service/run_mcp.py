"""Launch the FinVision MCP server over stdio from any working directory.

Agents start MCP servers from wherever they happen to be running, so this
script puts `ai-service/` on the import path before starting the server.

    python ai-service/run_mcp.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.mcp_server import mcp  # noqa: E402

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Launch FinVision MCP over stdio")
    parser.add_argument("--code-mode", action="store_true", help="Expose one bounded code tool")
    args = parser.parse_args()
    if args.code_mode:
        from app.mcp_code_mode import code_mcp

        code_mcp.run(transport="stdio")
    else:
        mcp.run(transport="stdio")
