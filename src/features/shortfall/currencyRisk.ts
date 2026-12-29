/** Drop, rise and volatility for one rate history. The same formulas as market_lab/q/crosscheck.q. */
export interface RiskFigures { latest: number; change: number; drop: number; rise: number; vol: number; n: number }

export function riskFigures(values: number[]): RiskFigures {
  let high = values[0];
  let low = values[0];
  let drop = 0;
  let rise = 0;
  for (const value of values) {
    high = Math.max(high, value);
    low = Math.min(low, value);
    drop = Math.max(drop, 1 - value / high);
    rise = Math.max(rise, value / low - 1);
  }
  const returns = values.slice(1).map((value, i) => value / values[i] - 1);
  const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  const variance = returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (returns.length - 1);
  const latest = values[values.length - 1];
  return { latest, change: latest / values[0] - 1, drop, rise, vol: Math.sqrt(252 * variance), n: returns.length };
}

export interface QResult { cur: string; n: number; vol: number; drop: number; rise: number }

export function parseQ(text: string): QResult[] {
  let rows: unknown;
  try { rows = JSON.parse(text.trim()); } catch { throw new Error('Paste the whole line q printed, from [ to ].'); }
  const ok = Array.isArray(rows) && rows.length > 0 && rows.length <= 50 && rows.every(row => row && typeof row.cur === 'string' &&
    ['n', 'vol', 'drop', 'rise'].every(key => Number.isFinite(row[key])));
  if (!ok) throw new Error('That is not the line crosscheck.q prints. Copy it again.');
  return rows as QResult[];
}

/** Agreement to one part in a million, over the same number of returns. */
export function agrees(ours: RiskFigures, q: QResult) {
  const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1e-9);
  return ours.n === q.n && close(ours.vol, q.vol) && close(ours.drop, q.drop) && close(ours.rise, q.rise);
}
