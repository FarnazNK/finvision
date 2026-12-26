"""Pydantic schemas.

These intentionally mirror the frontend portfolio payload while also defining
stable contracts for the document-grounded Research Assistant.
"""
from __future__ import annotations

import re
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AssetClass = Literal["equity", "fixed_income", "cash", "alternative", "crypto"]
TxnType = Literal["buy", "sell", "dividend", "deposit", "withdrawal", "fee"]
TxnStatus = Literal["settled", "pending", "failed"]


class Holding(BaseModel):
    id: str
    symbol: str
    name: str
    assetClass: AssetClass
    quantity: float
    costBasis: float
    price: float
    dayChangePct: float
    currency: str = "USD"


class Transaction(BaseModel):
    id: str
    date: str
    type: TxnType
    symbol: Optional[str] = None
    description: str
    amount: float
    currency: str = "USD"
    status: TxnStatus


class PortfolioSnapshot(BaseModel):
    """The context the client sends so answers are grounded in this account."""

    holdings: list[Holding] = Field(default_factory=list)
    transactions: list[Transaction] = Field(default_factory=list)
    baseCurrency: str = "USD"


class InsightsRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    portfolio: PortfolioSnapshot


class Citation(BaseModel):
    """Which holdings, transactions, tools or documents grounded a response.

    ``kind="metric"`` names a tool the assistant called. ``kind="figure"`` ties one
    number in the answer (``text``, exactly as written) to the tool output it came
    from: ``ref`` is the tool name (or ``portfolio_snapshot``), ``path`` the field
    inside that output, and ``value`` the raw value there.
    """

    kind: Literal["holding", "transaction", "metric", "document", "figure"]
    ref: str
    source: Optional[str] = None
    text: Optional[str] = None
    path: Optional[str] = None
    value: Optional[float] = None


class InsightExecution(BaseModel):
    route: Literal["portfolio", "published_market", "account"]
    durationMs: float = Field(ge=0)
    outcome: str
    # This is a completed request summary, not a detailed span or model reasoning trace.


class InsightStep(BaseModel):
    """One thing an agent or code did. Written by code, never by the model."""
    agent: str
    did: str


class InsightsResponse(BaseModel):
    answer: str
    citations: list[Citation] = Field(default_factory=list)
    model: str
    # Set when a code-level guardrail shaped the answer, e.g. "refused:advice",
    # "fallback:api_error" or "fallback:unverified_numbers". None for a normal,
    # fully verified model answer.
    guardrail: Optional[str] = None
    execution: Optional[InsightExecution] = None
    steps: list[InsightStep] = Field(default_factory=list)


class ResearchDocument(BaseModel):
    documentId: str = Field(..., min_length=1, max_length=200)
    title: str = Field(..., min_length=1, max_length=300)
    sourceUrl: str = Field(..., min_length=1, max_length=2000)
    symbol: Optional[str] = Field(default=None, max_length=20)
    publishedAt: Optional[str] = None
    text: str = Field(..., min_length=1, max_length=100_000)


class ResearchIngestRequest(BaseModel):
    document: ResearchDocument


class ResearchIngestResponse(BaseModel):
    documentId: str
    chunksCreated: int


class ResearchRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    symbol: Optional[str] = Field(default=None, max_length=20)
    limit: int = Field(default=5, ge=1, le=10)


class ResearchCitation(BaseModel):
    chunkId: str
    documentId: str
    title: str
    sourceUrl: str
    score: float
    excerpt: str


class ResearchResponse(BaseModel):
    answer: str
    citations: list[ResearchCitation] = Field(default_factory=list)
    model: str = "retrieval-only"


class MarketQuote(BaseModel):
    symbol: str
    current: float
    change: float
    changePercent: float
    high: float
    low: float
    open: float
    previousClose: float
    timestamp: int


class MarketCandle(BaseModel):
    symbol: str
    resolution: str
    timestamps: list[int]
    open: list[float]
    high: list[float]
    low: list[float]
    close: list[float]
    volume: list[float]
    status: str


class MarketSearchResult(BaseModel):
    symbol: str
    description: str
    type: str
    exchange: Optional[str] = None


class MarketSearchResponse(BaseModel):
    results: list[MarketSearchResult]


# Matches the browser's check (Zod's email()), so an accepted address also parses there.
_EMAIL = re.compile(
    r"(?!\.)(?!.*\.\.)[A-Za-z0-9_'+\-.]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}"
)


class LoginRequest(BaseModel):
    # Format is checked at registration only, so no existing account is locked out.
    email: str = Field(..., min_length=5, max_length=320)
    password: str = Field(..., min_length=12, max_length=128)


class RegisterRequest(LoginRequest):
    @field_validator("email")
    @classmethod
    def _valid_email(cls, value: str) -> str:
        value = value.strip()
        if not _EMAIL.fullmatch(value):
            raise ValueError("Enter a valid email address")
        return value


class AuthResponse(BaseModel):
    accessToken: str
    tokenType: str = "bearer"


class UserResponse(BaseModel):
    id: int
    email: str


class HoldingCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    symbol: str = Field(..., min_length=1, max_length=20)
    name: str = Field(..., min_length=1, max_length=200)
    assetClass: AssetClass = "equity"
    quantity: float = Field(..., gt=0, allow_inf_nan=False)
    costBasis: float = Field(..., ge=0, allow_inf_nan=False)
    currency: str = Field(default="USD", pattern=r"^[A-Za-z]{3}$")


class HoldingResponse(BaseModel):
    """Stored rows, without the input limits, so older rows can still be listed."""

    id: int
    symbol: str
    name: str
    assetClass: str
    quantity: float
    costBasis: float
    currency: str


MAX_RISK_SYMBOLS = 20
MAX_RISK_PERIODS = 2520  # ten years of daily closes
CovarianceMethod = Literal["sample", "ewma", "ledoit_wolf"]


class PriceHistoryRequest(BaseModel):
    """Aligned close prices, oldest first, one series per symbol.

    Prices can be in different currencies: give ``currencies`` (symbol -> code)
    and ``fxHistory`` (code -> base-currency units per one unit, aligned with the
    prices), and every series is converted to ``baseCurrency`` before any return
    is computed, so returns include the currency effect.
    """

    prices: dict[str, list[float]] = Field(..., min_length=1, max_length=MAX_RISK_SYMBOLS)
    weights: Optional[dict[str, float]] = None
    riskFreeRate: float = Field(default=0.0, ge=-0.05, le=0.25)
    periodsPerYear: int = Field(default=252, ge=1, le=366)
    covarianceMethod: CovarianceMethod = "ledoit_wolf"
    baseCurrency: str = Field(default="USD", min_length=3, max_length=3)
    currencies: Optional[dict[str, str]] = None
    fxHistory: Optional[dict[str, list[float]]] = Field(default=None, max_length=10)

    @model_validator(mode="after")
    def _check_shapes(self):
        lengths = {len(v) for v in self.prices.values()}
        if len(lengths) != 1:
            raise ValueError("all price series must have the same length")
        n = lengths.pop()
        if not 30 <= n <= MAX_RISK_PERIODS:
            raise ValueError(f"each price series needs 30 to {MAX_RISK_PERIODS} observations")
        for symbol in self.prices:
            if not 1 <= len(symbol) <= 20:
                raise ValueError("symbols must be 1 to 20 characters")
        if self.weights is not None and set(self.weights) - set(self.prices):
            raise ValueError("weights refer to symbols without prices")
        if self.currencies is not None and set(self.currencies) - set(self.prices):
            raise ValueError("currencies refer to symbols without prices")
        for series in (self.fxHistory or {}).values():
            if len(series) != n:
                raise ValueError("each FX history must have the same length as the prices")
        return self


class ConstraintsModel(BaseModel):
    """Per-asset bounds and group (e.g. asset class) limits for optimization."""

    minWeight: float = Field(default=0.0, ge=-1, le=1)
    maxWeight: float = Field(default=1.0, gt=0, le=2)
    groups: dict[str, list[str]] = Field(default_factory=dict, max_length=10)
    groupMin: dict[str, float] = Field(default_factory=dict)
    groupMax: dict[str, float] = Field(default_factory=dict)


class RiskRequest(PriceHistoryRequest):
    benchmark: Optional[list[float]] = Field(default=None, max_length=MAX_RISK_PERIODS)
    confidence: float = Field(default=0.95, ge=0.8, le=0.995)

    @model_validator(mode="after")
    def _check_benchmark(self):
        n = len(next(iter(self.prices.values())))
        if self.benchmark is not None and len(self.benchmark) != n:
            raise ValueError("benchmark must have the same length as the price series")
        return self


class OptimizeRequest(PriceHistoryRequest):
    constraints: ConstraintsModel = Field(default_factory=ConstraintsModel)
    frontierPoints: int = Field(default=25, ge=5, le=60)


class BacktestRequest(PriceHistoryRequest):
    constraints: ConstraintsModel = Field(default_factory=ConstraintsModel)
    lookback: int = Field(default=126, ge=20, le=1260)
    rebalanceEvery: int = Field(default=21, ge=10, le=252)
    costBps: float = Field(default=0.0, ge=0, le=500)
    varWindow: int = Field(default=250, ge=50, le=1260)
    varConfidence: float = Field(default=0.99, ge=0.9, le=0.995)


class ValuationRequest(BaseModel):
    """Value a portfolio in its base currency from rates or pair quotes.

    ``fxRates``: base-currency units per one unit of each currency.
    ``fxQuotes``: pair quotes like ``{"EUR/USD": 1.08}`` (1 EUR = 1.08 USD),
    checked for triangular consistency.
    """

    portfolio: PortfolioSnapshot
    fxRates: Optional[dict[str, float]] = Field(default=None, max_length=50)
    fxQuotes: Optional[dict[str, float]] = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def _one_source(self):
        if (self.fxRates is None) == (self.fxQuotes is None):
            raise ValueError("give exactly one of fxRates or fxQuotes")
        return self
