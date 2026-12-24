"""Test restricted Code Mode over MCP and verify its security boundary."""
import json
import sys
from pathlib import Path

import pytest
from mcp import Client, StdioServerParameters

from app.mcp_code_mode import code_mcp, evaluate, MAX_CODE_BYTES
from app.mcp_server import SAMPLE_PORTFOLIO, PortfolioInput, get_portfolio_summary, get_concentration


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def portfolio():
    return PortfolioInput.model_validate(SAMPLE_PORTFOLIO)


def test_composition_matches_existing_tools(portfolio):
    result = evaluate(
        'summary = get_portfolio_summary()\n'
        'top = get_concentration(top_n=2)\n'
        '{"value": summary["marketValue"], "largest": top["positions"]}', portfolio,
    )
    assert result == {"result": {
        "value": get_portfolio_summary(portfolio)["marketValue"],
        "largest": get_concentration(portfolio, top_n=2)["positions"],
    }}


@pytest.mark.parametrize("code", [
    "import os\n1",
    '__import__("os")',
    'open("/etc/passwd")',
    'get_portfolio_summary().__class__',
    'while True: pass\n1',
    '[x for x in [1, 2]]',
    'get_concentration(top_n=51)',
    'get_concentration(top_n=True)',
    'get_concentration(top_n=0)',
    'get_concentration(**{"top_n": 2})',
    'get_portfolio_summary(portfolio={})',
    'get_portfolio_summary()[0]',
    '1 + 2',
    'x = 1',
    'get_portfolio_summary = 1\n1',
    'unknown()',
    '[' + ','.join(['get_portfolio_summary()'] * 9) + ']',
    'x' * (MAX_CODE_BYTES + 1),
    'x = "a"\n' + '\n'.join('x = [x, x]' for _ in range(20)) + '\nx',
])
def test_rejects_unsupported_or_unbounded_programs(portfolio, code):
    with pytest.raises(ValueError):
        evaluate(code, portfolio)


@pytest.mark.anyio
async def test_code_mode_mcp_contract():
    async with Client(code_mcp) as client:
        tools = (await client.list_tools()).tools
        assert [t.name for t in tools] == ["execute_code"]
        assert tools[0].annotations.read_only_hint
        resource = await client.read_resource("finvision://sample-portfolio")
        sample = json.loads(resource.contents[0].text)
        good = await client.call_tool("execute_code", {
            "portfolio": sample,
            "code": 'get_portfolio_summary()["marketValue"]',
        })
        assert not good.is_error
        assert json.loads(good.content[0].text)["result"] > 0
        bad = await client.call_tool("execute_code", {
            "portfolio": sample, "code": '__import__("os")',
        })
        assert bad.is_error


@pytest.mark.anyio
async def test_code_mode_stdio():
    params = StdioServerParameters(
        command=sys.executable,
        args=["ai-service/run_mcp.py", "--code-mode"],
        cwd=str(Path(__file__).resolve().parents[2]),
    )
    async with Client(params) as client:
        tools = (await client.list_tools()).tools
        assert [t.name for t in tools] == ["execute_code"]
