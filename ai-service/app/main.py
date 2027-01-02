"""FastAPI entrypoint for FinVision's AI insights service."""
from __future__ import annotations

import hmac
import logging
import os
from dataclasses import replace
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from fastapi.middleware.cors import CORSMiddleware


from .demo_portfolio import is_demo_portfolio
from .currency_risk_agent import answer_currency_question, read_question, recall, refuse
from .llm import generate_insight
from .way_out import WayOutRequest, WayOutStep, next_step
from .market_agent import market_intent, market_answer
from .guardrails import screen_question
from .market_data import FinnhubClient, MarketDataError
from .public_market_data import FxDays, FxSeries, PublicFxClient
from .market_catalog import CATALOG, CatalogProvider, presentation, series_source
from .market_archive import configured_archive, utc_now
from .equity_history import SYMBOLS as EQUITY_SYMBOLS, series_key as equity_series_key, present_equity, TERMS as IEX_TERMS, ATTRIBUTION as IEX_ATTRIBUTION
from .market_quant import CurrencyRiskInsightRequest, PublishedFxRiskRequest, PublishedPortfolioResearchRequest, cad_portfolio_risk, cad_portfolio_research, fx_basket_risk, fx_loss_check, yield_curve_report
from .market_catalog import today as market_today
from sqlalchemy.exc import SQLAlchemyError
from .observability import RequestMetricsMiddleware, request_metrics
from .request_telemetry import telemetry_store
from . import circuit_breaker, cloudflare_ai, slo, usage_limits
from .infrastructure import infrastructure_cache
from .fx_valuation import FxRates, rates_from_quotes, to_base_prices, value_portfolio
from .portfolio_optimizer import OptimizationError, PortfolioConstraints, optimization_report
from .risk_backtesting import backtest_report
from .risk_engine import RiskInputError, risk_report
from .investment_process import InvestmentRequest, PerformanceRequest, investment_report, performance_report
from .schemas import (
    InsightsRequest,
    PortfolioSnapshot,
    InsightsResponse,
    InsightExecution,
    Citation,
    MarketCandle,
    MarketQuote,
    MarketSearchResponse,
    BacktestRequest,
    ConstraintsModel,
    OptimizeRequest,
    PriceHistoryRequest,
    RiskRequest,
    ValuationRequest,
)

app = FastAPI(title="FinVision AI Service", version="1.1.0")
market_client = FinnhubClient()
public_fx_client = PublicFxClient()
catalog_provider = CatalogProvider()
market_archive = configured_archive()
market_log = logging.getLogger('finvision.market_pipeline')

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "FINVISION_ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080,http://127.0.0.1:8080",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)
app.add_middleware(RequestMetricsMiddleware)

_requests: dict[str, deque[float]] = defaultdict(deque)


@app.exception_handler(RequestValidationError)
async def invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
    # Never echo the input: it can be private, and a non-finite number
    # cannot be written as JSON, which would turn this 422 into a 500.
    errors = [{key: error[key] for key in ("type", "loc", "msg")} for error in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


def authorize(authorization: str | None = Header(default=None)) -> None:
    """Needs the service API key. With no key configured, nothing is accepted."""
    configured = os.getenv("FINVISION_API_KEY", "")
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Bearer credential required")
    if not configured or not hmac.compare_digest(authorization[7:].encode(), configured.encode()):
        raise HTTPException(status_code=401, detail="Invalid credential")


def client_address(request: Request) -> str:
    # Vercel overwrites this header with the visitor's address. Anywhere else the
    # caller could forge it, so only the connection itself is trusted.
    if os.getenv("VERCEL"):
        forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        if forwarded:
            return forwarded
    return request.client.host if request.client else "unknown"


def enforce_rate_limit(request: Request) -> None:
    """Checked in this server copy first, then in the count that all copies share."""
    now = time.monotonic()
    address = client_address(request)
    window = _requests[address]
    while window and now - window[0] >= 60:
        window.popleft()
    limit = int(os.getenv("FINVISION_RATE_LIMIT", "30"))
    if len(window) >= limit:
        raise HTTPException(status_code=429, detail="Rate limit exceeded")
    window.append(now)
    if not usage_limits.allow_request(address, limit):
        raise HTTPException(status_code=429, detail="Rate limit exceeded")


@app.get("/", include_in_schema=False)
def root() -> dict[str, str]:
    return {
        "name": "FinVision API",
        "status": "online",
        "health": "/health",
        "docs": "/docs",
    }


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/version")
def version() -> dict[str, str]:
    """The commit this server runs, so a release test can wait for it. /health stays exactly {"status": "ok"}."""
    commit = next((value for name in ("FINVISION_COMMIT", "VERCEL_GIT_COMMIT_SHA", "RENDER_GIT_COMMIT") if (value := os.getenv(name, "").strip())), "unknown")
    return {"commit": commit}


@app.get("/api/system/infrastructure")
def system_infrastructure(response: Response, _: None = Depends(enforce_rate_limit)) -> dict:
    """Public aggregate evidence, cached at both origin and CDN."""
    result = infrastructure_cache.get()
    response.headers["Cache-Control"] = "public, max-age=60, s-maxage=600"
    response.headers["Vercel-CDN-Cache-Control"] = "public, s-maxage=600"
    response.headers["Vary"] = "Origin"
    return result


@app.get("/api/system/observability")
def system_observability(_: None = Depends(enforce_rate_limit)) -> dict:
    """Aggregate operational data, never individual request records."""
    if telemetry_store is None:
        return {"state": "not_configured"}
    try:
        return telemetry_store.summary()
    except SQLAlchemyError:
        return {"state": "unavailable"}


@app.get("/api/system/slo")
def system_goals(_: None = Depends(enforce_rate_limit)) -> dict:
    """Service goals for the last seven days, read by System Health and the hourly alert job."""
    requests = None
    if telemetry_store is not None:
        try:
            requests = telemetry_store.summary()
        except SQLAlchemyError:
            logging.getLogger(__name__).warning("goals_requests_unavailable")
    rates = [entry["payload"]["observations"][-1]["date"] if entry and entry["payload"] else None
             for entry in map(_archive_entry, ("FXUSDCAD", "FXEURCAD", "FXGBPCAD"))]
    return slo.evaluate(requests, rates, datetime.now(timezone.utc).date())


@app.get("/api/system/ai-usage")
def system_ai_usage(_: None = Depends(enforce_rate_limit)) -> dict:
    """Daily totals only: AI calls and tokens, never questions or amounts."""
    if usage_limits.usage_store is None:
        return {"state": "not_configured"}
    try:
        return {**usage_limits.usage_store.summary(usage_limits.ai_daily_limit()),
                "paused": circuit_breaker.is_open(cloudflare_ai.CHOOSER_MODEL)}
    except SQLAlchemyError:
        return {"state": "unavailable"}


@app.get("/metrics/requests")
def metrics(_: None = Depends(authorize)) -> dict[str, dict[str, int]]:
    return {"requests_total": request_metrics()}


def _market_error(exc: MarketDataError) -> HTTPException:
    return HTTPException(status_code=503, detail=str(exc))


def _archive_entry(series: str) -> dict | None:
    if market_archive is None:
        return None
    try:
        market_archive.initialize()
        return market_archive.get(series)
    except SQLAlchemyError:
        # Archive is optional; no production credentials or exception details are exposed.
        return None


@app.get("/api/markets/catalog")
def public_catalog(_: None = Depends(enforce_rate_limit)) -> dict:
    return {"series": [{"id": key, "label": label} for key, label in CATALOG.items()]}


def _archive_record(series: str, payload: dict | None, attempted: str) -> bool:
    if market_archive is None:
        return False
    try:
        market_archive.initialize()
        market_archive.record(series, payload, attempted)
        return True
    except SQLAlchemyError:
        market_log.warning("market_archive_write_failed series=%s", series)
        return False


def _fetched_today(payload: dict) -> bool:
    try:
        timestamp = datetime.fromisoformat(payload["fetchedAt"])
        if timestamp.tzinfo is None or timestamp > datetime.now(timezone.utc):
            return False
        return timestamp.astimezone(ZoneInfo("America/Toronto")).date() == market_today()
    except (KeyError, TypeError, ValueError, OverflowError):
        return False


def _archive_reusable(payload: dict, *, now: datetime | None = None) -> bool:
    """Do not hold a morning snapshot past the daily publication window."""
    zone = ZoneInfo("America/Toronto")
    current = (now or datetime.now(timezone.utc)).astimezone(zone)
    try:
        stamp = datetime.fromisoformat(payload["fetchedAt"])
        if stamp.tzinfo is None:
            return False
        local = stamp.astimezone(zone)
        if local > current or local.date() != current.date():
            return False
        if payload["frequency"] == "annual" or current.weekday() >= 5:
            return True
        # Recheck after 17:00 ET on weekdays even when morning data was recent.
        return current.hour < 17 or local.hour >= 17 or payload["observations"][-1]["date"] == current.date().isoformat()
    except (KeyError, TypeError, ValueError, OverflowError, IndexError):
        return False


@app.get("/api/markets/dataset")
def public_dataset(series: str, days: int = 90, _: None = Depends(enforce_rate_limit)) -> dict:
    if series not in CATALOG or days not in (30, 90, 365):
        raise HTTPException(status_code=400, detail="Unsupported dataset or range")
    stored = _archive_entry(series)
    if stored and stored["payload"] and stored["payload"].get("source") != series_source(series):
        # Snapshot from a retired provider; never serve or compare against it.
        stored = {**stored, "payload": None}
    fallback = None
    if stored and stored["payload"]:
        try:
            fallback = presentation(stored["payload"], days, origin="archive_fallback",
                                    last_attempt=stored["last_attempt"], status=stored["status"])
            # Refresh daily rather than trusting a four-day-old archive all week.
            if (fallback["freshness"] == "recent" and stored["status"] == "success" and
                    _archive_reusable(stored["payload"])):
                return {**fallback, "origin": "archive"}
        except MarketDataError:
            pass
    try:
        payload = catalog_provider.fetch(series)
        result = presentation(payload, days, origin="provider",
                              last_attempt=stored["last_attempt"] if stored else None,
                              status=stored["status"] if stored else None)
        if fallback and result["asOf"] < fallback["asOf"]:
            raise MarketDataError("Provider observation regressed")
        if (result["freshness"] == "recent" and _fetched_today(payload) and
                (not stored or not stored["payload"] or stored["status"] != "success" or
                 stored["payload"].get("fetchedAt") != payload.get("fetchedAt"))):
            attempted = utc_now()
            if _archive_record(series, payload, attempted):
                result.update(lastAttempt=attempted, lastStatus="success")
        return result
    except MarketDataError as exc:
        # The provider has its own cooldown. Preserve the last good data;
        # avoid repeatedly recording the same outage in a hot request path.
        attempted = utc_now()
        try:
            previous = datetime.fromisoformat(stored["last_attempt"]) if stored else None
            record_failure = previous is None or (datetime.now(timezone.utc)-previous).total_seconds() >= 60
        except (TypeError, ValueError, KeyError, OverflowError):
            record_failure = True
        if record_failure and _archive_record(series, None, attempted) and fallback:
            fallback.update(lastAttempt=attempted, lastStatus="failed")
        if fallback:
            return fallback
        raise HTTPException(status_code=503, detail="Published dataset unavailable") from exc


@app.get("/api/markets/equity-history")
def public_equity_history(symbol: str, days: int = 90, _: None = Depends(enforce_rate_limit)) -> dict:
    """Native, dated IEX historical bars; never substitute a simulation."""
    try:
        key = equity_series_key(symbol)
        if days not in (30, 90, 365):
            raise ValueError("Unsupported range")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Unsupported equity symbol or range") from exc
    stored = _archive_entry(key)
    if not stored or not stored["payload"]:
        raise HTTPException(status_code=503, detail="No verified historical equity snapshot imported")
    try:
        return present_equity(stored["payload"], symbol, days)
    except MarketDataError as exc:
        raise HTTPException(status_code=503, detail="Historical equity data unavailable for requested range") from exc


@app.get("/api/markets/pipeline-status")
def public_pipeline_status(_: None = Depends(enforce_rate_limit)) -> dict:
    # Configuration is not provider health. Never disclose credential values.
    contact = os.getenv("FINVISION_SEC_USER_AGENT", "").strip()
    status = {"archiveConfigured": market_archive is not None,
              "bankOfCanada": {"configuration": "key_free", "frequency": "daily",
                               "verification": "see /api/markets/data-health"},
              "sec": {"configuration": "configured" if "@" in contact else "contact_required",
                      "frequency": "annual", "verification": "not_probed"}}
    if market_client.api_key:
        status["finnhub"] = {"configuration": "configured",
                             "verification": "not_probed", "publicDemoDependency": False}
    # Only advertise historical equities when an actual validated import exists.
    imported = []
    for symbol in sorted(EQUITY_SYMBOLS):
        stored = _archive_entry(equity_series_key(symbol))
        if not stored or not stored["payload"]:
            continue
        try:
            present_equity(stored["payload"], symbol, 365)
        except MarketDataError:
            continue
        imported.append(symbol)
    if imported:
        status["equities"] = {"source": "IEX Exchange HIST", "frequency": "daily",
                              "configuration": "configured", "symbols": imported,
                              "sourceUrl": IEX_TERMS, "attribution": IEX_ATTRIBUTION,
                              "coverage": "single exchange only; historical, not live",
                              "verification": "see /api/markets/equity-history"}
    return status


def _quant_dataset(series: str, days: int) -> dict:
    # Share the existing published provider/archive path without duplicating fetching logic.
    return public_dataset(series, days, None)


@app.get("/api/analytics/published-fx-risk")
def published_fx_risk(days: int = 90, _: None = Depends(enforce_rate_limit)) -> dict:
    if days not in (30, 90, 365):
        raise HTTPException(status_code=400, detail="Unsupported range")
    try:
        return fx_basket_risk(days, _quant_dataset)
    except (MarketDataError, RiskInputError, OverflowError) as exc:
        raise HTTPException(status_code=503, detail="Insufficient reliable published FX data") from exc


@app.get("/api/analytics/published-yield-curve")
def published_yield_curve(days: int = 90, _: None = Depends(enforce_rate_limit)) -> dict:
    if days not in (30, 90, 365):
        raise HTTPException(status_code=400, detail="Unsupported range")
    try:
        return yield_curve_report(days, _quant_dataset)
    except MarketDataError as exc:
        raise HTTPException(status_code=503, detail="Insufficient reliable published yields") from exc


@app.post("/api/analytics/cad-portfolio-risk")
def published_cad_risk(req: PublishedFxRiskRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    try:
        return cad_portfolio_risk(req, _quant_dataset, market_today())
    except MarketDataError as exc:
        raise HTTPException(status_code=503, detail="Reliable published FX data unavailable") from exc
    except (RiskInputError, OverflowError) as exc:
        raise HTTPException(status_code=422, detail="Invalid or insufficient aligned portfolio inputs") from exc


@app.post("/api/analytics/cad-portfolio-research")
def published_cad_research(req: PublishedPortfolioResearchRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    try:
        return cad_portfolio_research(req, _quant_dataset, market_today())
    except MarketDataError as exc:
        raise HTTPException(status_code=503, detail="Reliable published FX data unavailable") from exc
    except (RiskInputError, OptimizationError, OverflowError) as exc:
        raise HTTPException(status_code=422, detail="Invalid, insufficient or infeasible research inputs") from exc


@app.get("/api/markets/data-health")
def public_data_health(_: None = Depends(enforce_rate_limit)) -> dict:
    rows = []
    for key, label in CATALOG.items():
        entry = _archive_entry(key)
        data = entry["payload"] if entry else None
        rows.append({"series": key, "label": label,
                     "status": entry["status"] if entry else "not_recorded",
                     "lastAttempt": entry["last_attempt"] if entry else None,
                     "asOf": data["observations"][-1]["date"] if data else None,
                     "count": len(data["observations"]) if data else 0,
                     "missing": data["missing"] if data else None})
    return {"archiveConfigured": market_archive is not None, "series": rows}


@app.get("/api/markets/public-fx")
def public_fx(
    series: FxSeries = "FXUSDCAD",
    days: FxDays = "90",
    _: None = Depends(enforce_rate_limit),
) -> dict:
    """Published daily FX rates, with no synthetic fallback."""
    try:
        return public_fx_client.history(series, days)
    except MarketDataError as exc:
        raise HTTPException(status_code=503, detail="Public FX data unavailable") from exc


@app.get("/api/markets/quote", response_model=MarketQuote)
def market_quote(
    symbol: str,
    _: None = Depends(enforce_rate_limit),
) -> MarketQuote:
    try:
        data = market_client.quote(symbol)
    except (MarketDataError, ValueError) as exc:
        raise _market_error(exc) from exc
    return MarketQuote(
        symbol=symbol.strip().upper(),
        current=data.get("c", 0),
        change=data.get("d", 0),
        changePercent=data.get("dp", 0),
        high=data.get("h", 0),
        low=data.get("l", 0),
        open=data.get("o", 0),
        previousClose=data.get("pc", 0),
        timestamp=data.get("t", 0),
    )


@app.get("/api/markets/history", response_model=MarketCandle)
def market_history(
    symbol: str,
    resolution: str = "D",
    start: int = 0,
    end: int = 0,
    _: None = Depends(enforce_rate_limit),
) -> MarketCandle:
    if start <= 0 or end <= start:
        raise HTTPException(status_code=400, detail="start and end must be valid Unix timestamps")
    try:
        data = market_client.candles(symbol, resolution, start, end)
    except (MarketDataError, ValueError) as exc:
        raise _market_error(exc) from exc
    return MarketCandle(
        symbol=symbol.strip().upper(),
        resolution=resolution,
        timestamps=data.get("t", []),
        open=data.get("o", []),
        high=data.get("h", []),
        low=data.get("l", []),
        close=data.get("c", []),
        volume=data.get("v", []),
        status=data.get("s", "unknown"),
    )


@app.get("/api/markets/search", response_model=MarketSearchResponse)
def market_search(
    q: str,
    _: None = Depends(enforce_rate_limit),
) -> MarketSearchResponse:
    if not q.strip():
        raise HTTPException(status_code=400, detail="q is required")
    try:
        data = market_client.search(q)
    except MarketDataError as exc:
        raise _market_error(exc) from exc
    return MarketSearchResponse(
        results=[
            {
                "symbol": item.get("symbol", ""),
                "description": item.get("description", ""),
                "type": item.get("type", ""),
                "exchange": item.get("exchange"),
            }
            for item in data.get("result", [])
        ]
    )


_DISCLAIMER = ("Historical statistics for the prices provided. Optimized weights are fitted "
               "in sample. Not a forecast and not investment advice.")


def _base_prices(req: PriceHistoryRequest) -> dict[str, list[float]]:
    if not req.currencies:
        return req.prices
    return to_base_prices(req.prices, req.currencies, req.fxHistory or {}, req.baseCurrency)


def _constraints(model: ConstraintsModel) -> PortfolioConstraints:
    return PortfolioConstraints(min_weight=model.minWeight, max_weight=model.maxWeight,
                                groups=model.groups, group_min=model.groupMin,
                                group_max=model.groupMax)


def _quant(run) -> dict:
    """Run a deterministic analytics call and map input errors to 422."""
    try:
        report = run()
    except (RiskInputError, OptimizationError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    report["disclaimer"] = _DISCLAIMER
    return report


# The analytics routes are deterministic and stateless: nothing is stored and no
# model is called, so they are open under the per-IP rate limit like the
# market-data routes. Request sizes are bounded in the schemas.

@app.post("/api/analytics/risk")
def portfolio_risk(req: RiskRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    """Portfolio and asset risk, covariance and correlation, risk contributions,
    diversification, VaR/CVaR, drawdown and benchmark beta/alpha."""
    return _quant(lambda: {"baseCurrency": req.baseCurrency.upper(), **risk_report(
        _base_prices(req), req.weights, benchmark=req.benchmark,
        risk_free_rate=req.riskFreeRate, confidence=req.confidence,
        periods_per_year=req.periodsPerYear, covariance_method=req.covarianceMethod)})


@app.post("/api/insights/risk", response_model=InsightsResponse)
def risk_insight(req: RiskRequest, _: None = Depends(enforce_rate_limit)) -> InsightsResponse:
    """Deterministic explanation of submitted historical/scenario data, not account advice."""
    report = portfolio_risk(req, None)
    p = report["portfolio"]
    fields = [
        ("annualizedReturn", "Annualized return"),
        ("annualizedVolatility", "Annualized volatility"),
        ("maxDrawdown", "Maximum drawdown"),
        ("valueAtRisk", "Historical one-period VaR"),
        ("conditionalValueAtRisk", "Historical one-period expected shortfall"),
    ]
    citations = [Citation(kind="metric", ref="risk_report")]
    descriptions = []
    for field, label in fields:
        value = p[field]
        written = f"{value * 100:.2f}%"
        descriptions.append(f"{label}: {written}")
        citations.append(Citation(kind="figure", ref="risk_report", path=f"portfolio.{field}",
                                  value=value, text=written))
    descriptions.append(f"Tail metrics use {p['confidence']:.1%} confidence.")
    citations.append(Citation(kind="figure", ref="risk_report", path="portfolio.confidence",
                              value=p["confidence"], text=f"{p['confidence']:.1%}"))
    return InsightsResponse(
        answer="; ".join(descriptions) + " Results describe submitted observations and fixed portfolio weights, not future performance or investment advice.",
        citations=citations, model="deterministic-risk",
    )


@app.post("/api/insights/way-out", response_model=WayOutStep)
def way_out(req: WayOutRequest, request: Request, _: None = Depends(enforce_rate_limit)) -> WayOutStep:
    """The agent's next step on the example company. It takes a question, but no bill, balance or document text."""
    return next_step(req, client_address(request))


@app.post("/api/insights/currency-risk", response_model=InsightsResponse)
def currency_risk_insight(req: CurrencyRiskInsightRequest,
                          _: None = Depends(enforce_rate_limit)) -> InsightsResponse:
    """Answer a question about the published-rate drop check. Code calculates; the model only words it."""
    started = time.perf_counter()
    remembered, history = recall(req.history, req.amount, req.limit, req.days)
    scenario = read_question(req.question, remembered.amount, remembered.limit, remembered.days,
                             history[-1] if history else "")
    if isinstance(scenario, str):
        result = refuse(scenario)
    else:
        scenario = replace(scenario, changed=scenario.changed or remembered.changed)

        def currencies() -> dict:
            return fx_loss_check(published_fx_risk(scenario.days, None), scenario.amount, scenario.limit)

        result = answer_currency_question(req.question, scenario, currencies(), history)
    result.execution = InsightExecution(
        route="published_market", durationMs=round((time.perf_counter() - started) * 1000, 2),
        outcome=result.guardrail or "completed")
    return result


@app.post("/api/investment/review")
def investment_review(req: InvestmentRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    return investment_report(req)


@app.post("/api/investment/performance")
def investment_performance(req: PerformanceRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    try:
        return performance_report(req)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/analytics/optimize")
def portfolio_optimize(req: OptimizeRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    """Markowitz minimum-variance and maximum-Sharpe portfolios and the efficient
    frontier under weight and group constraints."""
    return _quant(lambda: optimization_report(
        _base_prices(req), _constraints(req.constraints), req.weights, req.riskFreeRate,
        req.covarianceMethod, req.periodsPerYear, req.frontierPoints))


@app.post("/api/analytics/backtest")
def portfolio_backtest(req: BacktestRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    """Walk-forward out-of-sample strategy backtest and VaR model backtest."""
    return _quant(lambda: backtest_report(
        _base_prices(req), req.weights, req.lookback, req.rebalanceEvery, req.costBps,
        _constraints(req.constraints), req.covarianceMethod, req.riskFreeRate,
        req.varWindow, req.varConfidence, req.periodsPerYear))


@app.post("/api/portfolio/valuation")
def portfolio_valuation(req: ValuationRequest, _: None = Depends(enforce_rate_limit)) -> dict:
    """Holdings normalized into the portfolio's base currency, with consistency checks."""
    def run():
        base = req.portfolio.baseCurrency
        fx = (FxRates.create(base, req.fxRates) if req.fxRates is not None
              else rates_from_quotes(base, req.fxQuotes))
        return value_portfolio(req.portfolio, fx)
    try:
        return run()
    except RiskInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _grounded_insight(question: str, snapshot: PortfolioSnapshot) -> InsightsResponse:
    started = time.perf_counter()
    # Existing refusal checks apply before public market research, too.
    intent = market_intent(question)
    if intent and screen_question(question, snapshot).allowed:
        def load(series, days):
            try:
                return _quant_dataset(series, days)
            except HTTPException as exc:
                if exc.status_code == 503:
                    raise MarketDataError("Published data unavailable") from exc
                raise
        result = market_answer(intent, load)
        route = 'published_market'
    else:
        result = generate_insight(question, snapshot)
        route = 'portfolio'
    result.execution = InsightExecution(route=route, durationMs=round((time.perf_counter()-started)*1000, 2), outcome=result.guardrail or 'completed')
    return result


@app.post("/api/insights", response_model=InsightsResponse)
def insights(
    req: InsightsRequest,
    authorization: str | None = Header(default=None),
    __: None = Depends(enforce_rate_limit),
) -> InsightsResponse:
    # Anyone may ask about the public demo portfolio. Any other needs the service API key.
    if authorization is not None or not is_demo_portfolio(req.portfolio):
        authorize(authorization)
    return _grounded_insight(req.question, req.portfolio)




def _metrics_access(authorization: str | None = Header(default=None)) -> None:
    if os.getenv("FINVISION_PUBLIC_METRICS", "").lower() != "true":
        authorize(authorization)


@app.get("/metrics", include_in_schema=False)
def prometheus_metrics(_: None = Depends(_metrics_access)) -> Response:
    """Prometheus exposition. Needs a credential unless FINVISION_PUBLIC_METRICS=true."""
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
