"""One session, one client, no figures for the AI. Runs through a real MCP client."""
import json
import re
import subprocess
import sys
from pathlib import Path

import pytest
from mcp import Client, StdioServerParameters

from app import analytics
from app.client_session import EXAMPLES, OpenClient, load
from app.mcp_server import SAMPLE_PORTFOLIO, mcp

ROOT = Path(__file__).resolve().parents[2]
TOOLS = tuple(analytics.TOOLS)


@pytest.fixture
def anyio_backend():
    return "asyncio"


async def text(connection, tool, /, **arguments):
    result = await connection.call_tool(tool, arguments)
    return result.is_error, result.content[0].text


def figures(client):
    """Every customer figure and date in the file, as the AI must never see it."""
    raw = json.loads((EXAMPLES / f"{client}.json").read_text())
    values = [str(row[key]) for row in raw["holdings"] for key in ("quantity", "costBasis", "price") if row[key] != 1]
    return values + [str(value) for row in raw["transactions"] for value in (abs(row["amount"]), row["date"])]


@pytest.mark.anyio
async def test_the_session_remembers_the_client_and_hides_every_figure():
    async with Client(mcp) as client:
        seen = [(await text(client, "open_client", client="client-a"))[1]]
        for tool in TOOLS:
            error, out = await text(client, tool)
            assert not error, out
            seen.append(out)
    everything = " ".join(seen)
    assert "XIC" in everything and "{{F1}}" in everything
    for figure in figures("client-a"):
        assert figure not in everything
    # No digits are left except ranks, tickers and placeholders.
    assert not re.search(r"\d{2,}|\d\.\d", re.sub(r"\{\{[FD]\d+\}\}", "", everything))


@pytest.mark.anyio
async def test_a_session_never_opens_or_mentions_a_second_client():
    async with Client(mcp) as client:
        await text(client, "open_client", client="client-a")
        error, out = await text(client, "open_client", client="client-b")
        assert error and "new session" in out and "client-a" not in out
        assert "NVDA" not in (await text(client, "get_concentration"))[1]
        error, out = await text(client, "get_allocation", portfolio=SAMPLE_PORTFOLIO)
        assert error and "Leave out" in out
        assert not (await text(client, "open_client", client="client-a"))[0]


@pytest.mark.anyio
async def test_two_sessions_at_the_same_time_do_not_share_anything():
    async with Client(mcp) as first, Client(mcp) as second, Client(mcp) as third:
        await text(first, "open_client", client="client-a")
        await text(second, "open_client", client="client-b")
        a, b = (await text(first, "get_concentration"))[1], (await text(second, "get_concentration"))[1]
        assert "XIC" in a and "NVDA" not in a and "NVDA" in b and "XIC" not in b
        error, out = await text(third, "get_concentration")
        assert error and "portfolio" in out


@pytest.mark.anyio
async def test_a_new_session_starts_empty():
    async with Client(mcp) as client:
        await text(client, "open_client", client="client-a")
    async with Client(mcp) as client:
        assert (await text(client, "get_portfolio_summary"))[0]


@pytest.mark.anyio
@pytest.mark.parametrize("code", ["../client-a", "/etc/passwd", "client-a.json", "nobody", "link", "broken"])
async def test_bad_codes_and_files_say_nothing_about_the_computer(code, monkeypatch, tmp_path):
    folder = tmp_path / "clients"
    folder.mkdir()
    (tmp_path / "secret.json").write_text((EXAMPLES / "client-b.json").read_text())
    (folder / "link.json").symlink_to(tmp_path / "secret.json")
    (folder / "broken.json").write_text('{"holdings": [{"symbol": "ACME", "quantity": "987654"}]}')
    monkeypatch.setenv("FINVISION_CLIENTS_DIR", str(folder))
    async with Client(mcp) as client:
        error, out = await text(client, "open_client", client=code)
    assert error
    for leak in (str(tmp_path), "987654", "ACME", "NVDA", "nobody"):
        assert leak not in out


def test_limits_shorten_the_list_without_changing_a_placeholder():
    opened = OpenClient.read("client-a")
    assert opened.result("get_concentration", 1)["positions"] == opened.result("get_concentration")["positions"][:1]


@pytest.mark.anyio
async def test_real_process_then_the_person_fills_in_the_figures():
    """The whole path: AI session over stdio, then the local fill command."""
    async with Client(StdioServerParameters(command=sys.executable, args=["ai-service/run_mcp.py"], cwd=str(ROOT))) as client:
        await text(client, "open_client", client="client-a")
        top = json.loads((await text(client, "get_concentration", top_n=1))[1])["positions"][0]
    fill = lambda draft: subprocess.run([sys.executable, "ai-service/run_mcp.py", "fill", "client-a"], cwd=ROOT, input=draft, capture_output=True, text=True)
    done = fill(f"{top['symbol']} is the largest position, at {top['marketValue']}.")
    expected = analytics.TOOLS["get_concentration"](load("client-a"), top_n=1)[0]
    assert done.returncode == 0 and done.stdout.strip() == f"{expected['symbol']} is the largest position, at {expected['marketValue']:,.2f} CAD."
    invented = fill("It is worth $99,999.")
    assert invented.returncode == 1 and "Do not trust" in invented.stderr


def test_no_client_opens_over_http_where_people_would_share_the_memory():
    from types import SimpleNamespace

    from app.client_session import ClientError, ClientSession
    from app.mcp_server import open_client
    shared = ClientSession()
    with pytest.raises(ClientError, match="stdio"):
        open_client(SimpleNamespace(headers={}, request_context=SimpleNamespace(lifespan_context=shared)), "client-a")
    assert shared.current is None
