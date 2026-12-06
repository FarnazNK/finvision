# Quantitative finance methodology

[Back to FinVision](../README.md)

## Reproducible correlated market simulation
The public demo has no paid market-data feed, so prices are simulated, and they're built to pass a quant's sniff test. A year of daily history comes from **correlated geometric Brownian motion**: realistic volatility per asset (VTI 16%, AAPL 27%, BND 6%, gold 15%, cash 0), with correlations applied through a **Cholesky** factor so stocks move together and bonds mostly don't. The path ends exactly at today's prices, and each holding's day change is the last return of that same path, so the chart, the "Day's change" tile and the landing page always agree. Live ticks use a mean-reverting (**Ornstein–Uhlenbeck**) intraday model, so the day's move stays at a normal daily size however long the page is open. Everything is seeded and reproducible; the demo year comes out at +9.1% with 11% annualized volatility and a −12.5% maximum drawdown. Tests simulate ten years and check that the realized volatilities and correlations match their targets.
→ [`src/services/priceModel.ts`](../src/services/priceModel.ts), [tests](../src/services/priceModel.test.ts)

## Quantitative risk and portfolio optimization
A portfolio-risk and mean-variance optimization module built as three connected components, with every result validated against a closed form, an independent implementation or a statistical test. It is deterministic NumPy/SciPy and runs behind four API routes.

```mermaid
flowchart LR
    P["Aligned prices<br/>(any currency)"] --> FX["fx_valuation<br/>convert to base"]
    FX --> RE["risk_engine<br/>returns · covariance · risk"]
    RE --> PO["portfolio_optimizer<br/>Markowitz · frontier"]
    RE --> RB["risk_backtesting<br/>walk-forward · VaR tests"]
    PO --> RB
```

**1. Covariance and correlation** ([`risk_engine.py`](../ai-service/app/risk_engine.py))
- Three estimators: sample, RiskMetrics **EWMA** (decay 0.94) and **Ledoit-Wolf shrinkage**. With few observations per asset the sample covariance is noisy and badly conditioned, which optimizers exploit; shrinkage fixes that. The report shows the shrinkage intensity and the condition number before and after.
- **Diversification:** Euler risk decomposition into marginal, component and percentage risk contributions (they sum to portfolio volatility), the diversification ratio and the effective number of risk contributors.

**2. Mean-variance optimization** ([`portfolio_optimizer.py`](../ai-service/app/portfolio_optimizer.py))
- Markowitz **minimum-variance**, **target-return** and **maximum-Sharpe** (tangency) portfolios, and the **efficient frontier**, solved with SciPy SLSQP and analytic gradients.
- **Constraints:** fully invested, per-asset minimum and maximum weights (long-only by default) and group limits such as "at most 70% equity". Infeasible constraint sets are detected with a linear program and rejected.
- The Sharpe ratio isn't concave in the weights, so the tangency portfolio is found on the traced frontier and then polished by maximizing the Sharpe ratio directly.
- Shows where the current portfolio sits: its volatility against the frontier's volatility at the same expected return.

**3. Risk measurement** (`risk_engine.py`): annualized volatility, historical **VaR**, **CVaR** (Expected Shortfall) and Gaussian VaR, maximum drawdown with peak, trough and recovery, Sharpe and Sortino ratios, CAPM **beta** and Jensen's **alpha**, tracking error and information ratio.

**4. Out-of-sample backtesting** ([`risk_backtesting.py`](../ai-service/app/risk_backtesting.py))
- **Walk-forward:** equal weight, the current weights, minimum variance and maximum Sharpe are rebuilt at each rebalance from the trailing window only, held with price drift until the next rebalance, and charged transaction costs. Reports out-of-sample return, volatility, Sharpe, drawdown, turnover and costs.
- **Risk-model validation:** the volatility predicted at each rebalance against the volatility realized over the following holding period (bias ratio, about 1 when calibrated).
- **VaR backtest:** rolling one-day VaR forecasts with Kupiec's unconditional-coverage test, Christoffersen's independence and conditional-coverage tests, and a Basel-style traffic light.
- **No look-ahead bias:** at each date only returns up to that date are used. Tests change future prices and check that earlier weights, values and VaR forecasts don't move.

**5. Multi-currency valuation** ([`fx_valuation.py`](../ai-service/app/fx_valuation.py)): holdings and price histories normalized into a base currency, so asset and currency returns compound correctly. Pair quotes are checked for triangular consistency, a missing rate is an error rather than a silent 1:1, and every valuation checks that conversions round-trip and that base values sum to the total.

| Route | Returns |
| --- | --- |
| `POST /api/analytics/risk` | Risk metrics, covariance and correlation, risk contributions, benchmark beta and alpha |
| `POST /api/analytics/optimize` | Minimum-variance and maximum-Sharpe portfolios, efficient frontier, current portfolio vs frontier |
| `POST /api/analytics/backtest` | Walk-forward strategy comparison, predicted vs realized risk, VaR backtest |
| `POST /api/portfolio/valuation` | Holdings in the base currency with currency exposure and consistency checks |

**How it's validated** (79 tests in `test_risk_engine.py`, `test_portfolio_optimizer.py`, `test_risk_backtesting.py`, `test_fx_valuation.py` and `test_quant_api.py`):

| Check | Reference |
| --- | --- |
| Ledoit-Wolf covariance and shrinkage | Match scikit-learn to 9 significant digits |
| Unconstrained minimum-variance and tangency weights | Match the closed forms C⁻¹1 / 1'C⁻¹1 and C⁻¹(μ − r_f) / 1'C⁻¹(μ − r_f) |
| Long-only and capped maximum-Sharpe weights | Beat every portfolio in a brute-force weight grid |
| Efficient frontier | Volatility rises with return; no random portfolio sits below it |
| Risk contributions | Sum to portfolio volatility; marginal contributions match finite differences |
| Beta and alpha | Match an OLS regression |
| Kupiec test and traffic light | Match a hand calculation and the Basel 0–4 / 5–9 / 10+ zones at 99% over 250 days |
| VaR backtest | A calibrated model passes; a model fitted to a calm regime fails in a volatile one |
| Risk forecasts | Predicted and realized volatility agree within 15% on data with a fixed covariance |
| No look-ahead | Earlier weights, values and VaR forecasts are unchanged when future prices change |

Requests are bounded (20 assets, 10 years of daily prices, rebalancing every 10 days at most). At those limits the risk and optimization routes take well under a second and the backtest about 20 seconds.
