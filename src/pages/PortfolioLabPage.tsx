import { useState } from 'react';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { seedHoldings } from '@/services/seed';
import { simulateHistory } from '@/services/priceModel';
import { API_BASE_URL } from '@/services/apiConfig';
import { ASSET_CLASS_LABEL, formatMoney, formatPercent } from '@/utils/format';
import { RiskDecisionPanel } from '@/features/risk/RiskDecisionPanel';
import { InvestmentReviewPanel } from '@/features/risk/InvestmentReviewPanel';
import { PerformancePanel } from '@/features/performance/PerformancePanel';
import { Workspace, WorkspaceHeader, Eyebrow, TwoColumns, Controls, Action, Field, Select, Form, TableScroll, Muted, Warning } from '@/components/layout/ResearchWorkspace';

const assets = ['AAPL', 'MSFT', 'VTI', 'BND', 'GLD'].map(symbol => seedHoldings.find(h => h.symbol === symbol)!);
const initialWeights = ['30', '25', '20', '15', '10'];
const metrics = z.object({totalReturn: z.number(), annualizedVolatility: z.number(), maxDrawdown: z.number(), sharpeRatio: z.number().nullable()});
const schema = z.object({walkForward: z.object({outOfSampleStartIndex: z.number(), strategies: z.object({fixed: z.object({metrics, costs: z.number()}), equal_weight: z.object({metrics})})})});

export function PortfolioLabPage() {
  const [weights, setWeights] = useState(initialWeights);
  const [capital, setCapital] = useState('100000');
  const [rebalance, setRebalance] = useState('63');
  const [period, setPeriod] = useState('252');
  const [cost, setCost] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{data: z.infer<typeof schema>; label: string; capital: number}>();
  const sum = weights.reduce((s, v) => s + Number(v), 0);
  const valid = weights.every(v => v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100) &&
    Math.abs(sum - 100) < 1e-6 && Number(capital) > 0 && Number(capital) <= 1e9 && cost.trim() !== '' && Number(cost) >= 0 && Number(cost) <= 500;
  function reset() { setWeights(initialWeights); setCapital('100000'); setRebalance('63'); setPeriod('252'); setCost('10'); setResult(undefined); setError(''); }
  async function run() {
    if (!valid || busy) return;
    setBusy(true); setError(''); setResult(undefined);
    const lookback = 63;
    const history = simulateHistory(assets, { days: Number(period) + lookback + 1, end: Date.UTC(2025, 11, 31) });
    const request = { prices: Object.fromEntries(assets.map((h, i) => [h.symbol, history.prices.map(row => row[i])])),
      weights: Object.fromEntries(assets.map((h, i) => [h.symbol, Number(weights[i]) / 100])), baseCurrency: 'USD',
      lookback, rebalanceEvery: Number(rebalance), costBps: Number(cost) };
    try {
      const response = await fetch(API_BASE_URL + '/api/analytics/backtest', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(request), signal: AbortSignal.timeout(30000)});
      if (!response.ok) throw new Error('Backtest unavailable');
      const data = schema.parse(await response.json());
      setResult({data, capital:Number(capital), label: Number(period) + ' out-of-sample trading periods · rebalance every ' + rebalance + ' periods · ' + cost + ' bps · synthetic ending 2025-12-31'});
    } catch { setError('Backtest unavailable. No substitute results were generated.'); }
    finally { setBusy(false); }
  }
  const fixed = result?.data.walkForward.strategies.fixed;
  const reference = result?.data.walkForward.strategies.equal_weight;
  return <Workspace>
    <WorkspaceHeader><div><Eyebrow>Portfolio Lab</Eyebrow><h1>Portfolio construction</h1><p>Hypothetical allocation · USD · not connected to an account</p></div><Controls><Action variant="secondary" disabled={busy} onClick={reset}>Reset sample</Action><Link to="/holdings">View demo holdings</Link></Controls></WorkspaceHeader>
    <Warning>All changes are hypothetical and session-only. No trades or account changes.</Warning>
    <TwoColumns>
      <Card title="Holdings & weights" description="Set target weights for this simulation.">
        <TableScroll><table><thead><tr><th>Asset</th><th>Asset class</th><th>Target weight (%)</th><th>Model value</th></tr></thead>
          <tbody>{assets.map((asset,i) => <tr key={asset.symbol}><td><strong>{asset.symbol}</strong><Muted>{asset.name}</Muted></td><td>{ASSET_CLASS_LABEL[asset.assetClass]}</td><td><Field aria-label={asset.symbol + ' weight (%)'} type="number" min="0" max="100" step="0.1" disabled={busy} value={weights[i]} onChange={e => {setWeights(old => old.map((v,j) => i === j ? e.target.value : v)); setResult(undefined);}} /></td><td>{valid ? formatMoney(Number(capital)*Number(weights[i])/100,{currency:'USD'}) : '—'}</td></tr>)}</tbody>
          <tfoot><tr><th>Total weight</th><td></td><td>{Number.isFinite(sum) ? sum.toFixed(1) + '%' : 'Invalid'}</td><td>{valid ? formatMoney(Number(capital),{currency:'USD'}) : '—'}</td></tr></tfoot></table></TableScroll>
        <Muted>{valid ? 'Weights add to 100%.' : 'Enter valid nonnegative weights totaling 100%, capital and transaction costs.'}</Muted>
      </Card>
      <Card title="Analysis settings" description="Configure before running the backtest.">
        <Form>
          <label>Initial investment (USD)<Field type="number" min="1" max="1000000000" value={capital} disabled={busy} onChange={e=>{setCapital(e.target.value);setResult(undefined);}} /></label>
          <label>Backtest period<Select value={period} disabled={busy} onChange={e=>{setPeriod(e.target.value);setResult(undefined);}}><option value="126">126 trading periods</option><option value="252">252 trading periods</option></Select></label>
          <label>Rebalancing<Select value={rebalance} disabled={busy} onChange={e=>{setRebalance(e.target.value);setResult(undefined);}}><option value="21">Every 21 trading periods</option><option value="63">Every 63 trading periods</option></Select></label>
          <label>Transaction cost (basis points)<Field type="number" min="0" max="500" value={cost} disabled={busy} onChange={e=>{setCost(e.target.value);setResult(undefined);}} /></label>
          <Muted>Reference: equal-weight strategy, same synthetic data and costs. 63-period warm-up.</Muted>
          <Action disabled={!valid || busy} onClick={()=>void run()}>{busy?'Running backtest…':'Run backtest'}</Action>
          {error && <p role="alert">{error}</p>}
        </Form>
      </Card>
    </TwoColumns>
    <Card title="Backtest results" description={result?.label ?? 'Run a backtest to see calculated results. No sample result is prefilled.'}>
      {fixed && reference && result ? <TableScroll><table><thead><tr><th>Strategy</th><th>Total return</th><th>Annual volatility</th><th>Max drawdown</th><th>Sharpe ratio</th></tr></thead><tbody>{[['Target weights',fixed.metrics],['Equal weight',reference.metrics]].map(([name,m])=>{const v=m as z.infer<typeof metrics>;return <tr key={String(name)}><td>{String(name)}</td><td>{formatPercent(v.totalReturn)}</td><td>{formatPercent(v.annualizedVolatility)}</td><td>{formatPercent(v.maxDrawdown)}</td><td>{v.sharpeRatio?.toFixed(2) ?? 'Unavailable'}</td></tr>;})}</tbody></table><Muted>Modeled ending value: {formatMoney(result.capital*(1+fixed.metrics.totalReturn),{currency:'USD'})}. Synthetic results do not predict future performance.</Muted></TableScroll> : <Muted>Results not calculated.</Muted>}
    </Card>
    <details><summary>Risk, investment review and cash-flow performance (separate fixed synthetic examples)</summary><Workspace><Muted>These existing analyses use their own fixed synthetic portfolios, not the edited weights above.</Muted><RiskDecisionPanel/><InvestmentReviewPanel/><PerformancePanel/></Workspace></details>
  </Workspace>;
}
