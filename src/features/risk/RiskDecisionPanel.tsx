import { useState } from 'react';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { seedHoldings } from '@/services/seed';
import { simulateHistory } from '@/services/priceModel';
import { API_BASE_URL } from '@/services/apiConfig';

const metrics = z.object({
  annualizedReturn: z.number(), annualizedVolatility: z.number(),
  maxDrawdown: z.number(), valueAtRisk: z.number(), conditionalValueAtRisk: z.number(),
  sharpeRatio: z.number().nullable(),
});
const riskSchema = z.object({
  portfolio: metrics,
  riskContributions: z.object({ percent: z.record(z.string(), z.number()) }),
});
const point = z.object({ expectedReturn: z.number(), volatility: z.number() });
const optimizeSchema = z.object({ minVariance: point, maxSharpe: point, frontier: z.array(point) });
const percent = (v: number) => (v * 100).toFixed(2) + '%';
const money = (v: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);

export function RiskDecisionPanel() {
  const [risk, setRisk] = useState<z.infer<typeof riskSchema>>();
  const [optimization, setOptimization] = useState<z.infer<typeof optimizeSchema>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shock, setShock] = useState(-20);
  const [limit, setLimit] = useState(30);
  const total = seedHoldings.reduce((s, h) => s + h.quantity * h.price, 0);
  const equity = seedHoldings.filter(h => h.assetClass === 'equity').reduce((s, h) => s + h.quantity * h.price, 0);
  const breaches = seedHoldings.filter(h => h.quantity * h.price / total > limit / 100);
  async function calculate() {
    setBusy(true); setError(''); setRisk(undefined); setOptimization(undefined);
    try {
      const history = simulateHistory(seedHoldings);
      const prices = Object.fromEntries(seedHoldings.map((h, i) => [h.symbol, history.prices.map(row => row[i])]));
      const weights = Object.fromEntries(seedHoldings.map(h => [h.symbol, h.quantity * h.price / total]));
      const request = async (route: string) => {
        const res = await fetch(API_BASE_URL + route, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prices, weights, baseCurrency: 'USD' }),
        });
        if (!res.ok) throw new Error('Analytics request failed');
        return res.json();
      };
      setRisk(riskSchema.parse(await request('/api/analytics/risk')));
      setOptimization(optimizeSchema.parse(await request('/api/analytics/optimize')));
    } catch {
      setError('Some analytics are unavailable. Try again; no results are estimated in their place.');
    } finally { setBusy(false); }
  }
  return <Card padded>
    <h2>Investment risk and decision support</h2>
    <p>Fixed synthetic USD portfolio; simulated prices, not market forecasts. No investment advice.</p>
    <button type="button" disabled={busy} onClick={() => { void calculate(); }}>{busy ? 'Calculating…' : 'Calculate risk and efficient frontier'}</button>
    {error && <p role="alert">{error}</p>}
    {risk && <><h3>Risk report (95% one-day historical loss metrics)</h3>
      <dl>{Object.entries(risk.portfolio).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value === null ? 'Unavailable' : key === 'sharpeRatio' ? value.toFixed(2) : percent(value)}</dd></div>)}</dl>
      <h3>Share of modeled volatility by position</h3>
      <ul>{Object.entries(risk.riskContributions.percent).map(([symbol, value]) => <li key={symbol}>{symbol}: {percent(value)}</li>)}</ul>
    </>}
    {optimization && <><h3>In-sample optimization (not a recommendation)</h3>
      <p>Minimum variance: {percent(optimization.minVariance.volatility)} modeled volatility; maximum Sharpe: {percent(optimization.maxSharpe.volatility)} modeled volatility.</p>
      <details><summary>Efficient frontier points</summary><table><thead><tr><th>Modeled return</th><th>Volatility</th></tr></thead><tbody>{optimization.frontier.map((p, i) => <tr key={i}><td>{percent(p.expectedReturn)}</td><td>{percent(p.volatility)}</td></tr>)}</tbody></table></details>
    </>}
    <h3>Equity market stress scenario</h3>
    <label>Equity price shock (%) <input type="range" min="-50" max="0" value={shock} onChange={e => setShock(Number(e.target.value))} /> {shock}%</label>
    <p>Estimated immediate change: {money(equity * shock / 100)} ({percent(equity * shock / 100 / total)}). Other prices and FX held constant.</p>
    <h3>Illustrative investment policy</h3>
    <label>Maximum individual position weight (%) <input type="range" min="5" max="100" value={limit} onChange={e => setLimit(Number(e.target.value))} /> {limit}%</label>
    <p>{breaches.length ? 'Above threshold: ' + breaches.map(h => h.symbol).join(', ') : 'No positions above threshold.'} Illustrative policy, not a regulatory test.</p>
  </Card>;
}
