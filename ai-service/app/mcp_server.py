"""FinVision MCP server.

Exposes the same deterministic analytics that power the in-app assistant
(`analytics.TOOLS`) to external coding agents such as Claude Code, Cursor and
Codex over the Model Context Protocol.

Design notes:

* **One implementation, two interfaces.** The in-app assistant (`llm.py`) and
  this server both call the functions in `analytics.py`. No calculation is
  duplicated here; this module only adds agent-facing contracts.
* **One session, one client.** `open_client` loads a portfolio from a local folder
  and the session remembers it (`client_session.py`). Its figures are masked, and the
  session can never open a second client. Without it, the agent passes the portfolio
  in each call and nothing is remembered.
* **No credentials, no database, no network, nothing written.**
* **Written for agents.** Every tool says *when* to use it, inputs are typed
  and bounded, optional fields have sensible defaults so agents don't have to
  invent IDs, and a sample portfolio resource lets an agent try the tools with
  zero setup.

Run locally over stdio:

    cd ai-service && python -m app.mcp_server
"""
from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any, Optional

from pydantic import BaseModel, Field

from mcp.server.mcpserver import Context, MCPServer
from mcp.types import ToolAnnotations

from . import analytics
from .client_session import ClientError, ClientSession
from .schemas import AssetClass, Holding, PortfolioSnapshot, Transaction, TxnStatus, TxnType

MAX_HOLDINGS = 500
MAX_TRANSACTIONS = 2000

INSTRUCTIONS = """\
FinVision computes portfolio analytics deterministically. Use these tools
instead of doing portfolio arithmetic yourself.

For a client's portfolio, call `open_client` with the client code the user gives
you, then call the other tools without `portfolio`. Figures come back as
placeholders such as {{F3}}. Copy them exactly as written, never guess a value,
and never ask the user for the real figures or read the client's file. The user
fills them in on their own computer.

Otherwise every tool takes a `portfolio` object: a list of `holdings` (symbol, quantity,
costBasis per unit, current price) and optionally `transactions`. If the user
has no portfolio handy, read the `finvision://sample-portfolio` resource and
pass its contents as `portfolio`.

Weights and percentages are returned as fractions (0.25 = 25%). FinVision
provides analysis, not personalized investment advice.
"""

READ_ONLY = ToolAnnotations(
    read_only_hint=True,
    destructive_hint=False,
    idempotent_hint=True,
    open_world_hint=False,
)


# --- Agent-facing input models ---------------------------------------------
# These mirror `schemas.Holding` / `schemas.Transaction` but add descriptions
# and defaults, so an agent can build a valid call from what a user typically
# knows ("35 shares of AAPL bought at $148, now $198").


class HoldingInput(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=20, description="Ticker, e.g. 'AAPL'.")
    quantity: float = Field(..., ge=0, description="Number of units held.")
    costBasis: float = Field(..., ge=0, description="Average cost PER UNIT, not the position total.")
    price: float = Field(..., ge=0, description="Current price per unit.")
    name: Optional[str] = Field(default=None, max_length=200, description="Display name; defaults to the symbol.")
    assetClass: AssetClass = Field(default="equity", description="Used by get_allocation.")
    dayChangePct: float = Field(
        default=0.0,
        description="Today's price change as a fraction (0.012 = +1.2%). Needed for get_top_movers.",
    )
    currency: str = Field(default="USD", min_length=3, max_length=3)
    id: Optional[str] = Field(default=None, max_length=100, description="Optional; generated if omitted.")


class TransactionInput(BaseModel):
    date: str = Field(..., max_length=40, description="ISO date, e.g. '2026-10-30'.")
    type: TxnType
    amount: float = Field(..., description="Cash amount of the transaction.")
    symbol: Optional[str] = Field(default=None, max_length=20)
    description: str = Field(default="", max_length=500)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    status: TxnStatus = "settled"
    id: Optional[str] = Field(default=None, max_length=100, description="Optional; generated if omitted.")


class PortfolioInput(BaseModel):
    holdings: list[HoldingInput] = Field(..., max_length=MAX_HOLDINGS)
    transactions: list[TransactionInput] = Field(default_factory=list, max_length=MAX_TRANSACTIONS)
    baseCurrency: str = Field(default="USD", min_length=3, max_length=3)

    def to_snapshot(self) -> PortfolioSnapshot:
        return PortfolioSnapshot(
            baseCurrency=self.baseCurrency,
            holdings=[
                Holding(
                    id=h.id or f"h_{i}",
                    symbol=h.symbol.upper(),
                    name=h.name or h.symbol.upper(),
                    assetClass=h.assetClass,
                    quantity=h.quantity,
                    costBasis=h.costBasis,
                    price=h.price,
                    dayChangePct=h.dayChangePct,
                    currency=h.currency,
                )
                for i, h in enumerate(self.holdings, start=1)
            ],
            transactions=[
                Transaction(
                    id=t.id or f"t_{i}",
                    date=t.date,
                    type=t.type,
                    symbol=t.symbol.upper() if t.symbol else None,
                    description=t.description,
                    amount=t.amount,
                    currency=t.currency,
                    status=t.status,
                )
                for i, t in enumerate(self.transactions, start=1)
            ],
        )


PortfolioArg = Annotated[Optional[PortfolioInput], Field(description="The portfolio to analyze. Leave it out after open_client.")]


# --- Server -----------------------------------------------------------------


@asynccontextmanager
async def one_session(_: MCPServer) -> AsyncIterator[ClientSession]:
    """Over stdio this runs once per connection, so the memory belongs to that connection only."""
    yield ClientSession()


mcp = MCPServer("FinVision", instructions=INSTRUCTIONS, lifespan=one_session)
Ctx = Context[ClientSession, Any]


def _session(ctx: Ctx) -> ClientSession:
    if ctx.headers is not None:  # Over HTTP several people would share this memory.
        raise ClientError("Client sessions work only over stdio, on your own computer.")
    return ctx.request_context.lifespan_context


def _run(ctx: Ctx, tool: str, portfolio: PortfolioInput | None, **limit: int) -> Any:
    """The open client's masked result, or the plain result for a portfolio the agent passed."""
    current = None if ctx.headers is not None else _session(ctx).current
    if current:
        if portfolio:
            raise ClientError("A client is open in this session. Leave out `portfolio`, or start a new session.")
        return current.result(tool, next(iter(limit.values()), None))
    if not portfolio:
        raise ClientError("Pass a `portfolio`, or call open_client first.")
    return analytics.TOOLS[tool](portfolio.to_snapshot(), **limit)


def _listed(name: str, result: Any) -> dict:
    return result if isinstance(result, dict) and name in result else {name: result}


@mcp.tool(name="open_client", annotations=READ_ONLY)
def open_client(
    ctx: Ctx,
    client: Annotated[str, Field(max_length=40, description="The client code the user gave you, e.g. 'client-a'.")],
) -> dict:
    """Load one client's portfolio from the user's computer and keep it for this
    session. Returns the tickers and asset classes without any figures. The
    session stays with this client; another client needs a new session."""
    return _session(ctx).open(client)


@mcp.tool(name="get_portfolio_summary", annotations=READ_ONLY)
def get_portfolio_summary(ctx: Ctx, portfolio: PortfolioArg = None) -> dict:
    """Total market value, total cost basis and unrealized gain/loss (amount and
    fraction). Use for "how is my portfolio doing", "what is it worth" or
    "am I up or down overall"."""
    return _run(ctx, "get_portfolio_summary", portfolio)


@mcp.tool(name="get_allocation", annotations=READ_ONLY)
def get_allocation(ctx: Ctx, portfolio: PortfolioArg = None) -> dict:
    """Share of market value in each asset class (equity, fixed_income, cash,
    alternative, crypto), as fractions summing to 1. Use for diversification
    or "stocks vs bonds" questions. For individual positions use
    get_concentration instead."""
    return _listed("allocation", _run(ctx, "get_allocation", portfolio))


@mcp.tool(name="get_concentration", annotations=READ_ONLY)
def get_concentration(
    ctx: Ctx,
    portfolio: PortfolioArg = None,
    top_n: Annotated[int, Field(ge=1, le=50, description="How many positions to return.")] = 5,
) -> dict:
    """Largest individual positions by share of portfolio market value, sorted
    largest first. Use for "what are my biggest holdings" or single-stock
    concentration risk."""
    return _listed("positions", _run(ctx, "get_concentration", portfolio, top_n=top_n))


@mcp.tool(name="get_top_movers", annotations=READ_ONLY)
def get_top_movers(
    ctx: Ctx,
    portfolio: PortfolioArg = None,
    n: Annotated[int, Field(ge=1, le=20, description="How many gainers and losers to return.")] = 3,
) -> dict:
    """Best and worst holdings by today's price change. Requires `dayChangePct`
    on each holding. Use for "what moved today"."""
    return _run(ctx, "get_top_movers", portfolio, n=n)


@mcp.tool(name="get_recent_activity", annotations=READ_ONLY)
def get_recent_activity(
    ctx: Ctx,
    portfolio: PortfolioArg = None,
    limit: Annotated[int, Field(ge=1, le=100, description="Maximum transactions to return.")] = 10,
) -> dict:
    """Most recent transactions, newest first. Requires `portfolio.transactions`.
    Use for "what did I buy or sell recently" or dividend/fee history."""
    return _listed("transactions", _run(ctx, "get_recent_activity", portfolio, limit=limit))


SAMPLE_PORTFOLIO = {
    "baseCurrency": "USD",
    "holdings": [
        {"symbol": "VTI", "name": "Vanguard Total Stock Market ETF", "assetClass": "equity",
         "quantity": 142, "costBasis": 198.4, "price": 246.1, "dayChangePct": 0.0084},
        {"symbol": "VXUS", "name": "Vanguard Total International Stock ETF", "assetClass": "equity",
         "quantity": 86, "costBasis": 56.2, "price": 64.83, "dayChangePct": -0.0021},
        {"symbol": "BND", "name": "Vanguard Total Bond Market ETF", "assetClass": "fixed_income",
         "quantity": 220, "costBasis": 76.4, "price": 73.95, "dayChangePct": 0.0011},
        {"symbol": "AAPL", "name": "Apple Inc.", "assetClass": "equity",
         "quantity": 35, "costBasis": 148.0, "price": 198.4, "dayChangePct": 0.0123},
        {"symbol": "MSFT", "name": "Microsoft Corporation", "assetClass": "equity",
         "quantity": 22, "costBasis": 280.0, "price": 412.6, "dayChangePct": -0.0047},
        {"symbol": "USD", "name": "Cash", "assetClass": "cash",
         "quantity": 4200, "costBasis": 1, "price": 1, "dayChangePct": 0.0},
    ],
    "transactions": [
        {"date": "2026-10-28", "type": "buy", "symbol": "AAPL", "amount": -1984.0,
         "description": "Buy 10 AAPL"},
        {"date": "2026-10-15", "type": "dividend", "symbol": "VTI", "amount": 112.36,
         "description": "VTI quarterly dividend"},
        {"date": "2026-10-01", "type": "deposit", "amount": 2500.0,
         "description": "Monthly contribution"},
    ],
}


@mcp.resource(
    "finvision://sample-portfolio",
    name="sample-portfolio",
    description="A ready-made demo portfolio to pass as `portfolio` when the user has none.",
    mime_type="application/json",
)
def sample_portfolio() -> str:
    return json.dumps(SAMPLE_PORTFOLIO, indent=2)


if __name__ == "__main__":
    mcp.run(transport="stdio")
