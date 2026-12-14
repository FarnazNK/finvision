import type { Holding, MarketTick, PortfolioPoint } from '@/types/domain';
import { seedMarket } from '@/services/seed';
import { applyClosingPrices, type ClosingPrices } from '@/services/closingPrices';
import type { Mutate, RootState } from '@/app/store';
import { createSelector } from '@/app/createSelector';

export interface PortfolioState {
  holdings: Holding[];
  curve: PortfolioPoint[];
  /** ISO timestamp of the last price update, used by header status pill. */
  lastUpdated: string | null;
  loading: boolean;
  error: string | null;
  /** Provider closes in use; null while holdings use simulated prices. */
  closingPrices?: ClosingPrices | null;
}

export function initialPortfolioState(): PortfolioState {
  const market = seedMarket();
  return {
    holdings: market.holdings,
    curve: market.curve,
    lastUpdated: new Date().toISOString(),
    loading: false,
    error: null,
  };
}

export interface PortfolioActions {
  holdingsRepriced: (ticks: MarketTick[]) => void;
  curvePointAppended: (point: PortfolioPoint) => void;
  /** Live value for today: updates the last daily point instead of adding one. */
  curveTodayUpdated: (value: number) => void;
  portfolioReset: () => void;
  /** Ignored unless every invested holding has provider closes. */
  closingPricesLoaded: (data: ClosingPrices) => void;
}

export function createPortfolioActions(mutate: Mutate): PortfolioActions {
  return {
    holdingsRepriced: (ticks) =>
      mutate(({ portfolio }) => {
        const bySymbol = new Map(ticks.map((t) => [t.symbol, t]));
        for (const h of portfolio.holdings) {
          const tick = bySymbol.get(h.symbol);
          if (!tick) continue;
          const dayFactor = 1 + h.dayChangePct;
          const prevDayBase = dayFactor > 0 ? h.price / dayFactor : h.price;
          h.price = tick.price;
          h.dayChangePct = (tick.price - prevDayBase) / prevDayBase;
        }
        portfolio.lastUpdated = new Date().toISOString();
      }),
    curvePointAppended: (point) =>
      mutate(({ portfolio }) => {
        portfolio.curve.push(point);
        // Keep only ~2 years of points to bound memory.
        if (portfolio.curve.length > 800) portfolio.curve.shift();
      }),
    curveTodayUpdated: (value) =>
      mutate(({ portfolio }) => {
        const last = portfolio.curve[portfolio.curve.length - 1];
        if (last) last.value = Math.round(value * 100) / 100;
      }),
    portfolioReset: () =>
      mutate(({ portfolio }) => {
        const market = seedMarket();
        portfolio.holdings = market.holdings;
        portfolio.curve = market.curve;
        portfolio.lastUpdated = new Date().toISOString();
        portfolio.error = null;
        portfolio.closingPrices = null;
      }),
    closingPricesLoaded: (data) =>
      mutate(({ portfolio, markets }) => {
        const applied = applyClosingPrices(portfolio.holdings, data);
        if (!applied) return;
        for (const h of applied.holdings) {
          const rows = data.series[h.symbol]?.observations.slice(-30);
          if (!rows) continue;
          markets.history[h.symbol] = rows.map((r, i) => ({
            symbol: h.symbol, price: r.close, t: Date.parse(r.date + 'T21:00:00Z'),
            changePct: i ? r.close / rows[i - 1].close - 1 : 0,
          }));
        }
        portfolio.holdings = applied.holdings;
        portfolio.curve = applied.curve;
        portfolio.closingPrices = data;
        portfolio.lastUpdated = new Date().toISOString();
      }),
  };
}

// ---------- Selectors ----------
// Memoized selectors keep derived computations off the render path.

export const selectHoldings = (s: RootState) => s.portfolio.holdings;
export const selectCurve = (s: RootState) => s.portfolio.curve;
export const selectLastUpdated = (s: RootState) => s.portfolio.lastUpdated;
export const selectClosingPrices = (s: RootState) => s.portfolio.closingPrices ?? null;

export const selectTotalValue = createSelector([selectHoldings], (holdings) =>
  holdings.reduce((sum, h) => sum + h.quantity * h.price, 0),
);

export const selectTotalCostBasis = createSelector([selectHoldings], (holdings) =>
  holdings.reduce((sum, h) => sum + h.quantity * h.costBasis, 0),
);

export const selectTotalGain = createSelector(
  [selectTotalValue, selectTotalCostBasis],
  (value, cost) => value - cost,
);

export const selectTotalGainPct = createSelector(
  [selectTotalGain, selectTotalCostBasis],
  (gain, cost) => (cost > 0 ? gain / cost : 0),
);

export const selectDayChange = createSelector([selectHoldings], (holdings) =>
  holdings.reduce((sum, h) => {
    const prevValue = (h.quantity * h.price) / (1 + h.dayChangePct);
    return sum + (h.quantity * h.price - prevValue);
  }, 0),
);

export const selectDayChangePct = createSelector(
  [selectDayChange, selectTotalValue],
  (dayChange, total) => {
    const previousValue = total - dayChange;
    return previousValue > 0 ? dayChange / previousValue : 0;
  },
);

/** Allocation by asset class — feeds the donut/treemap. */
export const selectAllocationByAssetClass = createSelector(
  [selectHoldings, selectTotalValue],
  (holdings, total) => {
    if (total === 0) return [];
    const buckets = new Map<string, number>();
    for (const h of holdings) {
      const v = h.quantity * h.price;
      buckets.set(h.assetClass, (buckets.get(h.assetClass) ?? 0) + v);
    }
    return Array.from(buckets.entries())
      .map(([assetClass, value]) => ({
        assetClass,
        value,
        weight: value / total,
      }))
      .sort((a, b) => b.value - a.value);
  },
);

export const selectHoldingsCount = createSelector(
  [selectHoldings],
  (holdings) => holdings.length,
);

/** Top holdings sorted by market value, capped to N. */
export const makeSelectTopHoldings = (n: number) =>
  createSelector([selectHoldings], (holdings) =>
    [...holdings]
      .sort((a, b) => b.quantity * b.price - a.quantity * a.price)
      .slice(0, n),
  );
