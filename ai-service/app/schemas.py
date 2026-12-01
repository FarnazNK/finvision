"""Pydantic schemas.

These intentionally mirror the frontend portfolio payload while also defining
stable contracts for the document-grounded Research Assistant.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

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


class InsightsResponse(BaseModel):
    answer: str
    citations: list[Citation] = Field(default_factory=list)
    model: str
    # Set when a code-level guardrail shaped the answer, e.g. "refused:advice",
    # "fallback:api_error" or "fallback:unverified_numbers". None for a normal,
    # fully verified model answer.
    guardrail: Optional[str] = None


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


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    password: str = Field(..., min_length=12, max_length=128)


class LoginRequest(RegisterRequest):
    pass


class AuthResponse(BaseModel):
    accessToken: str
    tokenType: str = "bearer"


class UserResponse(BaseModel):
    id: int
    email: str


class HoldingCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=20)
    name: str = Field(..., min_length=1, max_length=200)
    assetClass: AssetClass = "equity"
    quantity: float = Field(..., gt=0)
    costBasis: float = Field(..., ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)


class HoldingResponse(HoldingCreate):
    id: int

MAX_RISK_SYMBOLS = 20
MAX_RISK_PERIODS = 2520  # ten years of daily closes


class RiskRequest(BaseModel):
    """Aligned close prices (oldest first) for the risk and performance report."""

    prices: dict[str, list[float]] = Field(..., min_length=1, max_length=MAX_RISK_SYMBOLS)
    weights: Optional[dict[str, float]] = None
    benchmark: Optional[list[float]] = Field(default=None, max_length=MAX_RISK_PERIODS)
    riskFreeRate: float = Field(default=0.0, ge=-0.05, le=0.25)
    confidence: float = Field(default=0.95, ge=0.8, le=0.995)
    periodsPerYear: int = Field(default=252, ge=1, le=366)
    maxWeight: float = Field(default=1.0, gt=0, le=1)
    rebalanceEvery: int = Field(default=21, ge=0, le=MAX_RISK_PERIODS)
    costBps: float = Field(default=0.0, ge=0, le=500)
    lookback: int = Field(default=126, ge=20, le=MAX_RISK_PERIODS)

    @model_validator(mode="after")
    def _check_shapes(self) -> "RiskRequest":
        lengths = {len(v) for v in self.prices.values()}
        if len(lengths) != 1:
            raise ValueError("all price series must have the same length")
        n = lengths.pop()
        if not 30 <= n <= MAX_RISK_PERIODS:
            raise ValueError(f"each price series needs 30 to {MAX_RISK_PERIODS} observations")
        for symbol in self.prices:
            if not 1 <= len(symbol) <= 20:
                raise ValueError("symbols must be 1 to 20 characters")
        if self.benchmark is not None and len(self.benchmark) != n:
            raise ValueError("benchmark must have the same length as the price series")
        if self.weights is not None and set(self.weights) - set(self.prices):
            raise ValueError("weights refer to symbols without prices")
        return self
