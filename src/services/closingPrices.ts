import { z } from 'zod';
import type { Holding, PortfolioPoint } from '@/types/domain';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const price = z.number().finite().positive();
const series = z.object({
  asOf: date,
  observations: z.array(z.object({ date, close: price, adjClose: price })).min(2).max(520),
}).refine(s => s.asOf === s.observations[s.observations.length - 1].date &&
  s.observations.every((r, i) => i === 0 || r.date > s.observations[i - 1].date), 'Inconsistent series');

export const closingPricesSchema = z.object({
  source: z.literal('Tiingo'),
  sourceUrl: z.literal('https://www.tiingo.com/'),
  attribution: z.string().max(200),
  currency: z.literal('USD'),
  asOf: date,
  series: z.record(z.string().max(10), series),
});
export type ClosingPrices = z.infer<typeof closingPricesSchema>;

/** Sessions where every symbol has a close, oldest first; empty if any symbol is missing. */
export function commonSessions(data: ClosingPrices, symbols: string[]): string[] {
  if (symbols.length === 0 || symbols.some(s => !data.series[s])) return [];
  const sets = symbols.map(s => new Set(data.series[s].observations.map(r => r.date)));
  return data.series[symbols[0]].observations.map(r => r.date).filter(d => sets.every(set => set.has(d)));
}

/**
 * Reprices holdings at their latest provider close and rebuilds the value curve from
 * shared sessions. Returns null unless every non-cash holding has provider data, so
 * provider and simulated prices are never mixed.
 */
export function applyClosingPrices(holdings: Holding[], data: ClosingPrices):
  { holdings: Holding[]; curve: PortfolioPoint[] } | null {
  const invested = holdings.filter(h => h.assetClass !== 'cash');
  const sessions = commonSessions(data, invested.map(h => h.symbol));
  if (sessions.length < 2) return null;
  const closes = new Map(invested.map(h => [h.symbol, new Map(data.series[h.symbol].observations.map(r => [r.date, r.close]))]));
  const cash = holdings.filter(h => h.assetClass === 'cash').reduce((sum, h) => sum + h.quantity * h.price, 0);
  const curve = sessions.map(d => ({
    t: Date.parse(d + 'T21:00:00Z'),
    value: Math.round((cash + invested.reduce((sum, h) => sum + h.quantity * closes.get(h.symbol)!.get(d)!, 0)) * 100) / 100,
  }));
  return {
    holdings: holdings.map(h => {
      if (h.assetClass === 'cash') return h;
      const rows = data.series[h.symbol].observations;
      const last = rows[rows.length - 1].close;
      const prior = rows[rows.length - 2].close;
      return { ...h, price: last, dayChangePct: last / prior - 1 };
    }),
    curve,
  };
}

/** Adjusted closes for the last `count` shared sessions, or null if any symbol lacks them. */
export function adjustedHistory(data: ClosingPrices, symbols: string[], count: number):
  { prices: Record<string, number[]>; end: string } | null {
  const sessions = commonSessions(data, symbols).slice(-count);
  if (sessions.length < count) return null;
  const prices = Object.fromEntries(symbols.map(s => {
    const adj = new Map(data.series[s].observations.map(r => [r.date, r.adjClose]));
    return [s, sessions.map(d => adj.get(d)!)];
  }));
  return { prices, end: sessions[sessions.length - 1] };
}
