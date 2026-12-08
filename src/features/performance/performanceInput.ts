import type { PortfolioPoint } from '@/types/domain';

export interface ExternalFlow {
  /** Index into the sampled valuation dates; 0 is not allowed (initial flow must be zero). */
  period: number;
  /** Positive deposit, negative withdrawal, applied at the end of the period. */
  amount: number;
}

export interface PerformanceInput {
  dates: string[];
  values: number[];
  flows: number[];
}

/** Synthetic deposits and withdrawals used by the public demo. */
export const DEMO_FLOWS: ExternalFlow[] = [
  { period: 3, amount: 10_000 },
  { period: 8, amount: -5_000 },
];

/**
 * Build post-flow account valuations from a market-only value curve: each period the
 * account grows with the curve, then the external flow is added. The time-weighted return
 * therefore equals the curve's market return, while the money-weighted return reflects timing.
 */
export function buildPerformanceInput(
  curve: PortfolioPoint[],
  flows: ExternalFlow[] = DEMO_FLOWS,
  step = 21,
): PerformanceInput {
  if (curve.length < 2) throw new Error('At least two valuations are required');
  const idx: number[] = [];
  for (let i = 0; i < curve.length; i += step) idx.push(i);
  if (idx[idx.length - 1] !== curve.length - 1) idx.push(curve.length - 1);
  const sampled = idx.map((i) => curve[i]);
  const flowByPeriod = new Map<number, number>();
  for (const f of flows) {
    if (f.period > 0 && f.period < sampled.length) {
      flowByPeriod.set(f.period, (flowByPeriod.get(f.period) ?? 0) + f.amount);
    }
  }
  const values: number[] = [sampled[0].value];
  const flowSeries: number[] = [0];
  for (let k = 1; k < sampled.length; k++) {
    const flow = flowByPeriod.get(k) ?? 0;
    values.push(values[k - 1] * (sampled[k].value / sampled[k - 1].value) + flow);
    flowSeries.push(flow);
  }
  return {
    dates: sampled.map((p) => new Date(p.t).toISOString().slice(0, 10)),
    values,
    flows: flowSeries,
  };
}
