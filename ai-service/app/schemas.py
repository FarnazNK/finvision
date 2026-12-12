"""Pydantic schemas.

These intentionally mirror the frontend portfolio payload while also defining
stable contracts for the document-grounded Research Assistant.
"""
from __future__ import annotations

import re
from typing import Annotated, Literal, Optional

from pydantic import BeforeValidator

from pydantic import BaseModel, Field, field_validator, model_validator

AssetClass = Literal["equity", "fixed_income", "cash", "alternative", "crypto"]
TxnType = Literal["buy", "sell", "dividend", "deposit", "withdrawal", "fee"]
TxnStatus = Literal["settled", "pending", "failed"]


# Explicit supported currencies for portfolio inputs. Do not silently treat an
# unknown three-letter string as a currency. Extend with a reviewed FX contract.
SUPPORTED_CURRENCIES = frozenset(
    "USD CAD EUR GBP JPY CHF AUD NZD CNY HKD SGD INR SEK NOK DKK MXN BRL ZAR KRW PLN "
    "CZK HUF ILS AED SAR TWD THB IDR MYR PHP TRY CLP COP PEN ARS ISK".split()
)


def _currency(value):
    if not isinstance(value, str) or value.strip().upper() not in SUPPORTED_CURRENCIES:
        raise ValueError("Unsupported portfolio currency")
    return value.strip().upper()


def _symbol(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Z0-9][A-Z0-9.:-]{0,19}", value.strip().upper(), flags=re.ASCII):
        raise ValueError("Invalid portfolio symbol")
    return value.strip().upper()


CurrencyCode = Annotated[str, BeforeValidator(_currency)]
TickerSymbol = Annotated[str, BeforeValidator(_symbol)]


class Holding(BaseModel):
    id: str = Field(max_length=100)
    symbol: TickerSymbol
    name: str = Field(max_length=200)
    assetClass: AssetClass
    quantity: float = Field(ge=0, le=1e12, allow_inf_nan=False)
    costBasis: float = Field(ge=0, le=1e12, allow_inf_nan=False)
    price: float = Field(ge=0, le=1e12, allow_inf_nan=False)
    dayChangePct: float = Field(ge=-1, le=1e6, allow_inf_nan=False)
    currency: CurrencyCode = "USD"


class Transaction(BaseModel):
    id: str = Field(max_length=100)
    date: str = Field(max_length=40)
    type: TxnType
    symbol: Optional[TickerSymbol] = None
    description: str = Field(max_length=500)
    amount: float = Field(ge=-1e18, le=1e18, allow_inf_nan=False)
    currency: CurrencyCode = "USD"
    status: TxnStatus


class PortfolioSnapshot(BaseModel):
    """The context the client sends so answers are grounded in this account."""

    holdings: list[Holding] = Field(default_factory=list, max_length=500)
    transactions: list[Transaction] = Field(default_factory=list, max_length=2000)
    baseCurrency: CurrencyCode = "USD"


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
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value):
        value = value.strip().lower()
        local, sep, domain = value.rpartition("@")
        if (not sep or not 1 <= len(local) <= 64
                or not re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+", local)
                or local.startswith(".") or local.endswith(".") or ".." in local
                or not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", domain)):
            raise ValueError("Enter a valid email address")
        return value


class LoginRequest(BaseModel):
    # Keep existing accounts able to sign in; stricter registration applies to new accounts.
    email: str = Field(..., min_length=5, max_length=320)
    password: str = Field(..., min_length=12, max_length=128)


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
    quantity: float = Field(..., gt=0, allow_inf_nan=False)
    costBasis: float = Field(..., ge=0, allow_inf_nan=False)
    currency: str = Field(default="USD", min_length=3, max_length=3)


    @field_validator("name", "symbol", mode="before")
    @classmethod
    def _trim_required(cls, value):
        if isinstance(value, str):
            return value.strip()
        return value


class HoldingResponse(HoldingCreate):
    id: int


class ValidatedHoldingCreate(HoldingCreate):
    """Validate new writes without making old stored symbols/currencies unreadable."""
    symbol: TickerSymbol
    currency: CurrencyCode = "USD"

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

    @model_validator(mode="after")
    def _bound_solver_work(self):
        # Bound the number and dimension of repeated optimization problems.
        # This is a conservative work budget, not a wall-clock guarantee.
        n = len(next(iter(self.prices.values())))
        rebalances = max(0, (n - 2 - self.lookback) // self.rebalanceEvery + 1)
        assets = len(self.prices)
        if rebalances > 120 or (assets > 1 and rebalances * assets ** 2 > 12_000):
            raise ValueError("Backtest exceeds the public computation budget; use fewer assets, a shorter history or less frequent rebalancing.")
        return self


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
