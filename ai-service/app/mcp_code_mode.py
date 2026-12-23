"""Opt-in Code Mode for the local, stateless FinVision MCP server.

Interpret a small Python expression language, not general Python. Only
explicitly allowlisted read-only tools may run; no eval, exec or imports.
"""
from __future__ import annotations

import ast
import json
from typing import Annotated

from mcp.server.mcpserver import MCPServer
from pydantic import Field

from .mcp_server import (
    PortfolioArg, READ_ONLY, get_allocation, get_concentration,
    get_portfolio_summary, get_recent_activity, get_top_movers, sample_portfolio,
)

MAX_CODE_BYTES = 4096
MAX_NODES = 256
MAX_STATEMENTS = 24
MAX_CALLS = 8
MAX_OUTPUT_BYTES = 64 * 1024

# Explicit registry: never automatically expose new analytics or write tools.
TOOLS = {
    "get_portfolio_summary": (get_portfolio_summary, {}),
    "get_allocation": (get_allocation, {}),
    "get_concentration": (get_concentration, {"top_n": (1, 50)}),
    "get_top_movers": (get_top_movers, {"n": (1, 20)}),
    "get_recent_activity": (get_recent_activity, {"limit": (1, 100)}),
}

INSTRUCTIONS = """FinVision Code Mode: analyze an explicitly supplied portfolio.
Use execute_code to combine deterministic read-only tool calls and select
results. No arithmetic, imports, attributes, loops or arbitrary execution.
Read finvision://sample-portfolio for synthetic demo data. Weights are
fractions; FinVision provides analysis, not personalized investment advice.
"""

code_mcp = MCPServer("FinVision Code Mode", instructions=INSTRUCTIONS)


def evaluate(code: str, portfolio) -> dict:
    """Evaluate bounded syntax with no access to the Python runtime."""
    if len(code.encode("utf-8")) > MAX_CODE_BYTES:
        raise ValueError("Code exceeds byte limit")
    try:
        program = ast.parse(code, mode="exec")
    except (SyntaxError, ValueError, RecursionError):
        raise ValueError("Invalid Code Mode syntax") from None
    if (
        not program.body
        or len(program.body) > MAX_STATEMENTS
        or sum(1 for _ in ast.walk(program)) > MAX_NODES
        or not isinstance(program.body[-1], ast.Expr)
    ):
        raise ValueError("Use a bounded program ending in a result expression")

    variables = {}
    calls = 0

    def expression(node):
        nonlocal calls
        if isinstance(node, ast.Constant) and type(node.value) in (str, int, bool, type(None)):
            return node.value
        if isinstance(node, ast.Name) and node.id in variables:
            return variables[node.id]
        if isinstance(node, ast.List):
            return [expression(item) for item in node.elts]
        if isinstance(node, ast.Dict):
            result = {}
            for key, value in zip(node.keys, node.values):
                if not isinstance(key, ast.Constant) or type(key.value) is not str:
                    raise ValueError("Dictionary keys must be literal strings")
                result[key.value] = expression(value)
            return result
        if isinstance(node, ast.Subscript):
            value, key = expression(node.value), expression(node.slice)
            if ((type(value) is dict and type(key) is str)
                    or (type(value) is list and type(key) is int and key >= 0)):
                try:
                    return value[key]
                except (KeyError, IndexError):
                    raise ValueError("Result key or index not found") from None
            raise ValueError("Only dictionary keys and non-negative list indices are supported")
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id not in TOOLS or node.args:
                raise ValueError("Only listed analytics calls with keyword arguments are allowed")
            function, bounds = TOOLS[node.func.id]
            kwargs = {}
            for kw in node.keywords:
                if kw.arg not in bounds or kw.arg in kwargs:
                    raise ValueError("Unsupported or repeated tool parameter")
                value = expression(kw.value)
                low, high = bounds[kw.arg]
                if type(value) is not int or not low <= value <= high:
                    raise ValueError(f"{kw.arg} must be an integer in {low}..{high}")
                kwargs[kw.arg] = value
            calls += 1
            if calls > MAX_CALLS:
                raise ValueError("Tool call limit exceeded")
            return function(portfolio, **kwargs)
        raise ValueError("Unsupported Code Mode expression")

    for statement in program.body[:-1]:
        if not isinstance(statement, ast.Assign) or len(statement.targets) != 1:
            raise ValueError("Only simple variable assignments may precede the result")
        target = statement.targets[0]
        if (not isinstance(target, ast.Name) or target.id.startswith("_")
                or target.id in TOOLS):
            raise ValueError("Invalid variable name")
        variables[target.id] = expression(statement.value)

    result = expression(program.body[-1].value)
    # Stream encoding so repeated references cannot produce an unbounded output.
    total = 0
    for chunk in json.JSONEncoder(allow_nan=False, ensure_ascii=False).iterencode(result):
        total += len(chunk.encode("utf-8"))
        if total > MAX_OUTPUT_BYTES:
            raise ValueError("Result exceeds output limit; select fewer fields")
    return {"result": result}


@code_mcp.tool(name="execute_code", annotations=READ_ONLY)
def execute_code(
    portfolio: PortfolioArg,
    code: Annotated[str, Field(min_length=1, max_length=MAX_CODE_BYTES)],
) -> dict:
    """Run restricted Python-style code against one supplied portfolio.

    Available calls (portfolio is automatically supplied):
    get_portfolio_summary() -> marketValue, costBasis, unrealized, unrealizedPct
    get_allocation() -> allocation
    get_concentration(top_n=5) -> positions (1..50)
    get_top_movers(n=3) -> gainers/losers (1..20)
    get_recent_activity(limit=10) -> transactions (1..100)

    Assign variables, access dictionary keys or list indices, build dictionaries
    and lists, and end with the result expression. Example:
        summary = get_portfolio_summary()
        top = get_concentration(top_n=3)
        {"value": summary["marketValue"], "largest": top["positions"]}
    At most eight analytics calls. No arbitrary Python, arithmetic, filesystem,
    environment, network, database or shell access.
    """
    return evaluate(code, portfolio)


@code_mcp.resource(
    "finvision://sample-portfolio",
    name="sample-portfolio",
    description="Synthetic demo portfolio for Code Mode.",
    mime_type="application/json",
)
def code_sample_portfolio() -> str:
    return sample_portfolio()
