import { useState } from 'react';
import { hypotheticalPortfolioSchema, savedHypotheticalPortfoliosSchema, type HypotheticalPortfolio } from '@/app/persistedSchema';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Button, Card } from '@/components/primitives';
import { seedHoldings } from '@/services/seed';
import { simulateHistory } from '@/services/priceModel';
import { API_BASE_URL } from '@/services/apiConfig';
import { adjustedHistory } from '@/services/closingPrices';
import { useAppStore } from '@/app/hooks';
import { selectClosingPrices } from '@/features/portfolio/portfolioSlice';
import { ASSET_CLASS_LABEL, formatMoney, formatPercent } from '@/utils/format';
import { RiskDecisionPanel } from '@/features/risk/RiskDecisionPanel';
import { InvestmentReviewPanel } from '@/features/risk/InvestmentReviewPanel';
import { PerformancePanel } from '@/features/performance/PerformancePanel';
import { Workspace, WorkspaceHeader, Eyebrow, TwoColumns, Controls, Action, Field, Select, Form, TableScroll, Muted, Warning } from '@/components/layout/ResearchWorkspace';

const catalog = seedHoldings.filter(h => h.assetClass !== 'cash');
const initialSymbols = ['AAPL', 'MSFT', 'VTI', 'BND', 'GLD'];
const initialWeights = ['30', '25', '20', '15', '10'];
const storageKey = 'finvision:hypothetical-portfolios:v1';
function readSaved(): HypotheticalPortfolio[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw || raw.length > 32000) return [];
    return savedHypotheticalPortfoliosSchema.parse(JSON.parse(raw));
  } catch { return []; }
}
function downloadModel(value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url; link.download = 'finvision-hypothetical-portfolio.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const metrics = z.object({totalReturn: z.number(), annualizedVolatility: z.number(), maxDrawdown: z.number(), sharpeRatio: z.number().nullable()});
const schema = z.object({walkForward: z.object({outOfSampleStartIndex: z.number(), strategies: z.object({fixed: z.object({metrics, costs: z.number()}), equal_weight: z.object({metrics})})})});

export function PortfolioLabPage() {
  const [weights, setWeights] = useState(initialWeights);
  const [symbols, setSymbols] = useState(initialSymbols);
  const [saved, setSaved] = useState(readSaved);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('Sample portfolio');
  const [saveMessage, setSaveMessage] = useState('');
  const [addSymbol, setAddSymbol] = useState('');
  const assets = symbols.map(symbol => catalog.find(h => h.symbol === symbol)!);
  const closing = useAppStore(selectClosingPrices);
  const [capital, setCapital] = useState('100000');
  const [rebalance, setRebalance] = useState('63');
  const [period, setPeriod] = useState('252');
  const [cost, setCost] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{data: z.infer<typeof schema>; label: string; capital: number}>();
  const sum = weights.reduce((s, v) => s + Number(v), 0);
  const valid = symbols.length >= 2 && weights.length === symbols.length && weights.every(v => v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100) &&
    Math.abs(sum - 100) < 1e-6 && Number(capital) > 0 && Number(capital) <= 1e9 && cost.trim() !== '' && Number(cost) >= 0 && Number(cost) <= 500;
  function reset() { setSymbols(initialSymbols); setWeights(initialWeights); setCapital('100000'); setRebalance('63'); setPeriod('252'); setCost('10'); setSelected(''); setName('Sample portfolio'); setResult(undefined); setError(''); setSaveMessage(''); }
  function model(id: string, title: string): HypotheticalPortfolio {
    return hypotheticalPortfolioSchema.parse({id, name:title.trim(), symbols, weights:weights.map(Number), capital:Number(capital), period:Number(period), rebalance:Number(rebalance), cost:Number(cost)});
  }
  function writeSaved(next: HypotheticalPortfolio[], message: string) {
    try {
      const checked = savedHypotheticalPortfoliosSchema.parse(next);
      localStorage.setItem(storageKey, JSON.stringify(checked));
      setSaved(checked); setSaveMessage(message); return true;
    } catch { setSaveMessage('Could not save in this browser. No saved model was changed.'); return false; }
  }
  function save(duplicate = false) {
    if (!valid || !name.trim() || busy) return;
    try {
      const id = !duplicate && selected ? selected : (globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + '-' + Math.random().toString(36).slice(2));
      const title = duplicate ? (name.trim().slice(0, 74) + ' copy') : name.trim();
      const record = model(id, title);
      const next = [...saved.filter(item => item.id !== id), record];
      if (writeSaved(next, 'Saved locally in this browser.')) { setSelected(id); setName(title); }
    } catch { setSaveMessage('Invalid model. Check weights and settings.'); }
  }
  function load(id: string) {
    if (!id) { reset(); return; }
    const record = saved.find(item => item.id === id);
    if (!record) return;
    setSelected(id); setName(record.name); setSymbols(record.symbols); setWeights(record.weights.map(String));
    setCapital(String(record.capital)); setPeriod(String(record.period)); setRebalance(String(record.rebalance)); setCost(String(record.cost)); setResult(undefined); setError(''); setSaveMessage('Loaded saved hypothetical portfolio.');
  }
  function removeSaved() {
    if (selected && writeSaved(saved.filter(item => item.id !== selected), 'Deleted saved hypothetical portfolio.')) {
      setSelected(''); setSaveMessage('Deleted saved copy. Current unsaved model retained.');
    }
  }
  function addAsset() {
    if (!catalog.some(h=>h.symbol===addSymbol) || symbols.includes(addSymbol)) return;
    setSymbols(old=>[...old,addSymbol]); setWeights(old=>[...old,'0']); setAddSymbol(''); setResult(undefined); setSaveMessage('');
  }
  function removeAsset(index: number) {
    if (symbols.length <= 2) return;
    setSymbols(old=>old.filter((_,i)=>i!==index)); setWeights(old=>old.filter((_,i)=>i!==index)); setResult(undefined); setSaveMessage('');
  }
  async function run() {
    if (!valid || busy) return;
    setBusy(true); setError(''); setResult(undefined);
    const lookback = 63;
    const sessions = Number(period) + lookback + 1;
    const provider = closing ? adjustedHistory(closing, symbols, sessions) : null;
    const history = provider ? null : simulateHistory(assets, { days: sessions, end: Date.UTC(2025, 11, 31) });
    const prices = provider?.prices ?? Object.fromEntries(assets.map((h, i) => [h.symbol, history!.prices.map(row => row[i])]));
    const priceLabel = provider ? 'Tiingo adjusted closes to ' + provider.end : 'simulated prices to 2025-12-31';
    const request = { prices,
      weights: Object.fromEntries(assets.map((h, i) => [h.symbol, Number(weights[i]) / 100])), baseCurrency: 'USD',
      lookback, rebalanceEvery: Number(rebalance), costBps: Number(cost) };
    try {
      const response = await fetch(API_BASE_URL + '/api/analytics/backtest', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(request), signal: AbortSignal.timeout(30000)});
      if (!response.ok) throw new Error('Backtest unavailable');
      const data = schema.parse(await response.json());
      setResult({data, capital:Number(capital), label: Number(period) + ' trading days · rebalanced every ' + rebalance + ' days · ' + cost + ' bps costs · ' + priceLabel});
    } catch { setError('Backtest unavailable. No substitute results were generated.'); }
    finally { setBusy(false); }
  }
  const fixed = result?.data.walkForward.strategies.fixed;
  const reference = result?.data.walkForward.strategies.equal_weight;
  return <Workspace>
    <WorkspaceHeader><div><Eyebrow>Research</Eyebrow><h1>Portfolio Lab</h1><p>Build a hypothetical allocation, backtest it and save it in this browser · USD · not connected to an account</p></div><Controls><Action variant="secondary" disabled={busy} onClick={reset}>Reset sample</Action><Action variant="secondary" disabled={busy || !valid || !name.trim()} onClick={()=>save(true)}>Duplicate</Action><Button disabled={busy || !valid || !name.trim()} onClick={()=>save()}>Save changes</Button><Action variant="secondary" disabled={busy || !valid || !name.trim()} onClick={()=>downloadModel({mode:'synthetic',currency:'USD',portfolio:model(selected || 'export',name),backtest:result ?? null})}>Export</Action><Link to="/holdings">View demo holdings</Link></Controls></WorkspaceHeader>
    <Warning>All changes are hypothetical. Saved models stay in this browser, not in an account. No trades or account changes.</Warning>
    <Card title="Sample portfolio" description="Choose a saved hypothetical model, or edit the current model.">
      <Form>
        <div><label htmlFor="saved-model">Saved portfolios</label><Select id="saved-model" disabled={busy} value={selected} onChange={e=>load(e.target.value)}><option value="">Sample / unsaved</option>{saved.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</Select></div>
        <div><label htmlFor="model-name">Portfolio name</label><Field id="model-name" maxLength={80} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></div>
        {selected && <Action variant="secondary" disabled={busy} onClick={removeSaved}>Delete saved portfolio</Action>}
        {saveMessage && <p role="status">{saveMessage}</p>}
      </Form>
    </Card>
    <TwoColumns>
      <Card title="Holdings & weights" description="Set target weights for this simulation.">
        <Controls><Select aria-label="Asset to add" value={addSymbol} disabled={busy} onChange={e=>setAddSymbol(e.target.value)}><option value="">Choose an asset</option>{catalog.filter(h=>!symbols.includes(h.symbol)).map(h=><option key={h.symbol} value={h.symbol}>{h.symbol} · {h.name}</option>)}</Select><Action variant="secondary" disabled={busy || !addSymbol || symbols.includes(addSymbol)} onClick={addAsset}>Add asset</Action></Controls>
        <Muted>Scroll the holdings table horizontally on narrow screens.</Muted>
        <TableScroll $minWidth={600} tabIndex={0} role="region" aria-label="Editable allocation table"><table><thead><tr><th>Asset</th><th>Asset class</th><th>Target weight (%)</th><th>Model value</th><th>Remove</th></tr></thead>
          <tbody>{assets.map((asset,i) => <tr key={asset.symbol}><td><strong>{asset.symbol}</strong><Muted>{asset.name}</Muted></td><td>{ASSET_CLASS_LABEL[asset.assetClass]}</td><td><Field style={{minWidth:72}} aria-label={asset.symbol + ' weight (%)'} type="number" min="0" max="100" step="0.1" disabled={busy} value={weights[i]} onChange={e => {setWeights(old => old.map((v,j) => i === j ? e.target.value : v)); setResult(undefined);}} /></td><td>{valid ? formatMoney(Number(capital)*Number(weights[i])/100,{currency:'USD'}) : '—'}</td><td><Action variant="secondary" size="sm" aria-label={'Remove '+asset.symbol} disabled={busy || symbols.length<=2} onClick={()=>removeAsset(i)}>×</Action></td></tr>)}</tbody>
          <tfoot><tr><th>Total weight</th><td></td><td>{Number.isFinite(sum) ? sum.toFixed(1) + '%' : 'Invalid'}</td><td>{valid ? formatMoney(Number(capital),{currency:'USD'}) : '—'}</td><td></td></tr></tfoot></table></TableScroll>
        <Muted>{valid ? 'Weights add to 100%.' : 'Enter valid nonnegative weights totaling 100%, capital and transaction costs.'}</Muted>
      </Card>
      <Card title="Analysis settings" description="Configure before running the backtest.">
        <Form>
          <label htmlFor="lab-capital">Initial investment (USD)<Field id="lab-capital" type="number" min="1" max="1000000000" value={capital} disabled={busy} onChange={e=>{setCapital(e.target.value);setResult(undefined);}} /></label>
          <label htmlFor="lab-period">Backtest period<Select id="lab-period" value={period} disabled={busy} onChange={e=>{setPeriod(e.target.value);setResult(undefined);}}><option value="126">6 months (126 trading days)</option><option value="252">1 year (252 trading days)</option></Select></label>
          <label htmlFor="lab-rebalance">Rebalancing<Select id="lab-rebalance" value={rebalance} disabled={busy} onChange={e=>{setRebalance(e.target.value);setResult(undefined);}}><option value="21">Monthly (every 21 trading days)</option><option value="63">Quarterly (every 63 trading days)</option></Select></label>
          <label htmlFor="lab-cost">Transaction cost (basis points)<Field id="lab-cost" type="number" min="0" max="500" value={cost} disabled={busy} onChange={e=>{setCost(e.target.value);setResult(undefined);}} /></label>
          <Muted>Compared with an equal-weight portfolio using the same prices and costs. {closing ? 'Uses Tiingo adjusted closing prices.' : 'Uses simulated prices.'}</Muted>
          <Action disabled={!valid || busy} onClick={()=>void run()}>{busy?'Running backtest…':'Run backtest'}</Action>
          {error && <p role="alert">{error}</p>}
        </Form>
      </Card>
    </TwoColumns>
    <Card title="Backtest results" description={result?.label ?? 'Run a backtest to see calculated results. No sample result is prefilled.'}>
      {fixed && reference && result ? <TableScroll><table><thead><tr><th>Strategy</th><th>Total return</th><th>Annual volatility</th><th>Max drawdown</th><th>Sharpe ratio</th></tr></thead><tbody>{[['Target weights',fixed.metrics],['Equal weight',reference.metrics]].map(([name,m])=>{const v=m as z.infer<typeof metrics>;return <tr key={String(name)}><td>{String(name)}</td><td>{formatPercent(v.totalReturn)}</td><td>{formatPercent(v.annualizedVolatility)}</td><td>{formatPercent(v.maxDrawdown)}</td><td>{v.sharpeRatio?.toFixed(2) ?? 'Unavailable'}</td></tr>;})}</tbody></table><Muted>Modeled ending value: {formatMoney(result.capital*(1+fixed.metrics.totalReturn),{currency:'USD'})}. Past results do not predict future performance.</Muted></TableScroll> : <Muted>Results not calculated.</Muted>}
    </Card>
    <details><summary>More analyses: risk, investment review and cash-flow performance (fixed synthetic examples)</summary><Workspace><Muted>These existing analyses use their own fixed synthetic portfolios, not the edited weights above.</Muted><RiskDecisionPanel/><InvestmentReviewPanel/><PerformancePanel/></Workspace></details>
  </Workspace>;
}
