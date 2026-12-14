import { makeStore } from '@/app/store';
import { selectClosingPrices, selectTotalValue } from '@/features/portfolio/portfolioSlice';
import type { Holding } from '@/types/domain';
import { adjustedHistory, applyClosingPrices, closingPricesSchema, type ClosingPrices } from './closingPrices';

const holdings: Holding[] = [
  { id: '1', symbol: 'AAA', name: 'A', assetClass: 'equity', quantity: 10, costBasis: 50, price: 1, dayChangePct: 0, currency: 'USD' },
  { id: '2', symbol: 'BBB', name: 'B', assetClass: 'fixed_income', quantity: 2, costBasis: 50, price: 1, dayChangePct: 0, currency: 'USD' },
  { id: '3', symbol: 'CASH', name: 'Cash', assetClass: 'cash', quantity: 100, costBasis: 1, price: 1, dayChangePct: 0, currency: 'USD' },
];

const series = (rows: [string, number][]) => ({
  asOf: rows[rows.length - 1][0],
  observations: rows.map(([date, close]) => ({ date, close, adjClose: close - 1 })),
});

const data: ClosingPrices = closingPricesSchema.parse({
  source: 'Tiingo', sourceUrl: 'https://www.tiingo.com/', attribution: 'End-of-day prices provided by Tiingo.',
  currency: 'USD', asOf: '2026-12-11',
  series: {
    AAA: series([['2026-12-09', 100], ['2026-12-10', 110], ['2026-12-11', 121]]),
    BBB: series([['2026-12-10', 50], ['2026-12-11', 40]]),
  },
});

test('reprices at the latest close and builds the curve from shared sessions only', () => {
  const applied = applyClosingPrices(holdings, data)!;
  expect(applied.holdings.map(h => h.price)).toEqual([121, 40, 1]);
  expect(applied.holdings[0].dayChangePct).toBeCloseTo(0.1, 10);
  expect(applied.curve.map(p => p.value)).toEqual([100 + 1100 + 100, 100 + 1210 + 80]);
});

test('never mixes provider and simulated prices', () => {
  const missing = [{ ...holdings[0], symbol: 'ZZZ' }, ...holdings.slice(1)];
  expect(applyClosingPrices(missing, data)).toBeNull();
});

test('adjusted history needs enough shared sessions', () => {
  expect(adjustedHistory(data, ['AAA', 'BBB'], 2)).toEqual({ prices: { AAA: [109, 120], BBB: [49, 39] }, end: '2026-12-11' });
  expect(adjustedHistory(data, ['AAA', 'BBB'], 3)).toBeNull();
});

test('schema rejects unordered or mislabelled data', () => {
  const bad = { ...data, series: { AAA: { asOf: '2026-12-10', observations: [...data.series.AAA.observations].reverse() } } };
  expect(closingPricesSchema.safeParse(bad).success).toBe(false);
  expect(closingPricesSchema.safeParse({ ...data, source: 'Other' }).success).toBe(false);
});

test('store applies closes only when every holding is covered', () => {
  const store = makeStore({ portfolio: { holdings, curve: [], lastUpdated: null, loading: false, error: null } });
  store.getState().closingPricesLoaded({ ...data, series: { AAA: data.series.AAA } });
  expect(selectClosingPrices(store.getState())).toBeNull();
  store.getState().closingPricesLoaded(data);
  expect(selectClosingPrices(store.getState())?.asOf).toBe('2026-12-11');
  expect(selectTotalValue(store.getState())).toBe(1210 + 80 + 100);
  expect(store.getState().markets.history.AAA.map(t => t.price)).toEqual([100, 110, 121]);
});
