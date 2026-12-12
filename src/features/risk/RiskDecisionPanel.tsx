import { useState } from 'react';
import { z } from 'zod';
import styled from 'styled-components';
import { insightsResponseSchema, type InsightsResponse } from '@/services/schemas';
import { CitedAnswer } from '@/features/insights/CitedAnswer';
import { ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Card } from '@/components/primitives';
import { useAppStore } from '@/app/hooks';
import { selectHoldings } from '@/features/portfolio/portfolioSlice';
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
const optimizeSchema = z.object({ minVariance: point, maxSharpe: point, frontier: z.array(point), current: point.nullable().optional() });
const percent = (v: number) => (v * 100).toFixed(2) + '%';
const money = (v: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);

export function RiskDecisionPanel() {
  const [explanation, setExplanation] = useState<InsightsResponse>();
  const [risk, setRisk] = useState<z.infer<typeof riskSchema>>();
  const [optimization, setOptimization] = useState<z.infer<typeof optimizeSchema>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shock, setShock] = useState(-20);
  const [limit, setLimit] = useState(30);
  const holdings = useAppStore(selectHoldings);
  const total = holdings.reduce((s, h) => s + h.quantity * h.price, 0);
  const equity = holdings.filter(h => h.assetClass === 'equity').reduce((s, h) => s + h.quantity * h.price, 0);
  const breaches = holdings.filter(h => h.quantity * h.price / total > limit / 100);
  async function calculate() {
    setBusy(true); setError(''); setRisk(undefined); setOptimization(undefined); setExplanation(undefined);
    try {
      if (total <= 0 || !holdings.length) throw new Error('No holdings');
      const history = simulateHistory(holdings);
      const prices = Object.fromEntries(holdings.map((h, i) => [h.symbol, history.prices.map(row => row[i])]));
      const weights = Object.fromEntries(holdings.map(h => [h.symbol, h.quantity * h.price / total]));
      const request = async (route: string, series = prices, allocation = weights) => {
        const res = await fetch(API_BASE_URL + route, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prices: series, weights: allocation, baseCurrency: 'USD' }),
        });
        if (!res.ok) throw new Error('Analytics request failed');
        return res.json();
      };
      setRisk(riskSchema.parse(await request('/api/analytics/risk')));
      const invested = holdings.filter(h => h.assetClass !== 'cash');
      const investedValue = invested.reduce((sum, h) => sum + h.quantity * h.price, 0);
      if (invested.length >= 2 && investedValue > 0) {
        const investedPrices = Object.fromEntries(invested.map(h => [h.symbol, prices[h.symbol]]));
        const investedWeights = Object.fromEntries(invested.map(h => [h.symbol, h.quantity * h.price / investedValue]));
        setOptimization(optimizeSchema.parse(await request('/api/analytics/optimize', investedPrices, investedWeights)));
      }
      setExplanation(insightsResponseSchema.parse(await request('/api/insights/risk')));
    } catch {
      setError('Some analytics are unavailable. Try again; no results are estimated in their place.');
    } finally { setBusy(false); }
  }
  return <Card title="Investment risk and decision support" description="Demo USD holdings at current simulated marks · historical paths are simulated · not investment advice">
    <Panel>
    <RunButton type="button" disabled={busy} onClick={() => { void calculate(); }}>{busy ? 'Calculating…' : 'Calculate risk and efficient frontier'}</RunButton>
    {error && <p role="alert">{error}</p>}
    {risk && <><h3>Risk report (95% one-day historical loss metrics)</h3>
      <Metrics>{Object.entries(risk.portfolio).map(([key, value]) => <div key={key}><dt>{({ annualizedReturn: 'Annualized return', annualizedVolatility: 'Annualized volatility', maxDrawdown: 'Maximum drawdown', valueAtRisk: 'Historical VaR', conditionalValueAtRisk: 'Expected shortfall', sharpeRatio: 'Sharpe ratio' } as Record<string, string>)[key]}</dt><dd>{value === null ? 'Unavailable' : key === 'sharpeRatio' ? value.toFixed(2) : percent(value)}</dd></div>)}</Metrics>
      <h3>Share of modeled volatility by position</h3>
      <ul>{Object.entries(risk.riskContributions.percent).map(([symbol, value]) => <li key={symbol}>{symbol}: {percent(value)}</li>)}</ul>
    </>}
    {optimization && <><h3>Invested assets only — in-sample optimization</h3><p>Cash is excluded and invested weights are normalized for this frontier. Full portfolio risk includes cash. Results reflect marks at calculation time.</p>
      <p>Minimum variance: {percent(optimization.minVariance.volatility)} modeled volatility; maximum Sharpe: {percent(optimization.maxSharpe.volatility)} modeled volatility.</p>
      <ChartArea aria-label="Efficient frontier chart"><ResponsiveContainer width="100%" height={260}><ScatterChart margin={{ top: 12, right: 20, bottom: 20, left: 0 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" dataKey="volatility" name="Volatility" tickFormatter={percent} label={{ value: 'Risk (volatility)', position: 'insideBottom', offset: -12 }} /><YAxis type="number" dataKey="expectedReturn" name="Expected return" tickFormatter={percent} width={82} /><Tooltip formatter={(value: number) => percent(value)} /><Scatter name="Efficient frontier" data={optimization.frontier} fill="#169b76" line /><Scatter name="Minimum variance" data={[optimization.minVariance]} fill="#3479f6" /><Scatter name="Maximum Sharpe" data={[optimization.maxSharpe]} fill="#e5a43d" />{optimization.current && <Scatter name="Current invested allocation" data={[optimization.current]} fill="#8b5cf6" />}</ScatterChart></ResponsiveContainer></ChartArea>
      <details><summary>Efficient frontier points</summary><table><thead><tr><th>Modeled return</th><th>Volatility</th></tr></thead><tbody>{optimization.frontier.map((p, i) => <tr key={i}><td>{percent(p.expectedReturn)}</td><td>{percent(p.volatility)}</td></tr>)}</tbody></table></details>
    </>}
    {explanation && <><h3>Portfolio risk insights</h3><p>Deterministic explanation, with cited quantitative results.</p><CitedAnswer result={explanation} /></>}
    <h3>Equity market stress scenario</h3>
    <label>Equity price shock (%) <input type="range" min="-50" max="0" value={shock} onChange={e => setShock(Number(e.target.value))} /> {shock}%</label>
    <p>Estimated immediate change: {money(equity * shock / 100)} ({percent(total > 0 ? equity * shock / 100 / total : 0)}). Other prices and FX held constant.</p>
    <h3>Illustrative investment policy</h3>
    <label>Maximum individual position weight (%) <input type="range" min="5" max="100" value={limit} onChange={e => setLimit(Number(e.target.value))} /> {limit}%</label>
    <p>{breaches.length ? 'Above threshold: ' + breaches.map(h => h.symbol).join(', ') + '.' : 'No positions above threshold.'} Illustrative policy, not a regulatory test.</p>
    </Panel>
  </Card>;
}

const Panel = styled.div`
  display: grid;
  gap: 14px;
  h3 { margin-top: 8px; font-weight: 600; }
  p, label { color: ${({ theme }) => theme.color.textMuted}; font-size: 14px; }
  ul { padding-left: 20px; }
  table { width: 100%; font-size: 13px; border-collapse: collapse; }
  th, td { padding: 6px; text-align: right; border-bottom: 1px solid ${({ theme }) => theme.color.border}; }
`;
const Metrics = styled.dl`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
  gap: 10px;
  div { padding: 12px; border: 1px solid ${({ theme }) => theme.color.border}; border-radius: 10px; }
  dt { font-size: 12px; color: ${({ theme }) => theme.color.textMuted}; }
  dd { margin: 4px 0 0; font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
`;
const RunButton = styled.button`
  justify-self: start;
  background: ${({ theme }) => theme.color.primary};
  color: ${({ theme }) => theme.color.primaryText};
  padding: 10px 16px;
  border: 0;
  border-radius: 8px;
  cursor: pointer;
  &:disabled { opacity: .6; cursor: wait; }
`;
const ChartArea = styled.div`min-width: 0; width: 100%;`;
