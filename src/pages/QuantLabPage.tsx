import { useState } from 'react';
import styled from 'styled-components';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { API_BASE_URL } from '@/services/apiConfig';
import { FactorLab } from '@/features/quant/FactorLab';
import { CompanyLab } from '@/features/quant/CompanyLab';
import { ValuationLab } from '@/features/quant/ValuationLab';
import { ScenarioLab } from '@/features/quant/ScenarioLab';
import { QuantResults, riskResult, optimizationResult, backtestResult, performanceResult } from '@/features/quant/QuantResults';
import { insightsResponseSchema } from '@/services/schemas';
import { parsePriceCsv, parseWeights, parsePerformanceCsv, parseBenchmarkCsv, parseHistoricalFx } from '@/features/quant/workbenchInput';

const fx = z.object({ source:z.literal('Bank of Canada Valet'), observations:z.array(z.object({date:z.string(),USD:z.number().positive(),EUR:z.number().positive()})).min(30) });
const models = {
  risk: {path:'/api/analytics/risk', schema:riskResult, formula:'Portfolio variance = wᵀΣw; volatility = square root of variance. Historical VaR and expected shortfall use the selected confidence.'},
  optimize: {path:'/api/analytics/optimize', schema:optimizationResult, formula:'Minimize wᵀΣw subject to sum(w)=1 and weight bounds; maximum Sharpe uses estimated excess return divided by volatility.'},
  backtest: {path:'/api/analytics/backtest', schema:backtestResult, formula:'Fit allocations only on trailing observations, rebalance forward, and subtract transaction costs.'},
  explain: {path:'/api/insights/risk', schema:insightsResponseSchema, formula:'The deterministic explanation cites results from the same risk engine. No language model is called.'},
  performance: {path:'/api/investment/performance', schema:performanceResult, formula:'TWR = product of (1 + period return) − 1; period return = (post-flow value − flow) / previous value − 1. XIRR solves discounted cash flows for a zero NPV.'},
};
type Model = keyof typeof models;
export function QuantLabPage() {
  const [csv,setCsv] = useState('');
  const [benchmarkCsv,setBenchmarkCsv] = useState('');
  const [flowCsv,setFlowCsv] = useState('');
  const [weights,setWeights] = useState('');
  const [currency,setCurrency] = useState('USD');
  const [mixed,setMixed] = useState(false);
  const [assetCurrencies,setAssetCurrencies] = useState('');
  const [fxCsv,setFxCsv] = useState('');
  const [source,setSource] = useState('User-provided history (not independently verified)');
  const [rate,setRate] = useState('3');
  const [confidence,setConfidence] = useState('95');
  const [maxWeight,setMaxWeight] = useState('100');
  const [lookback,setLookback] = useState('126');
  const [cost,setCost] = useState('10');
  const [covariance,setCovariance] = useState('ledoit_wolf');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [result,setResult] = useState<{model:Model; report:unknown; evidence:string; inputs:unknown}>();
  async function loadFx() {
    setBusy(true); setError(''); setResult(undefined);
    try {
      const res = await fetch(API_BASE_URL+'/api/markets/public-fx', {signal:AbortSignal.timeout(15000)});
      if (!res.ok) throw new Error('Bank of Canada data unavailable ('+res.status+'). No simulated fallback.');
      const data = fx.parse(await res.json());
      const input = ['date,USD,EUR',...data.observations.map(row => [row.date,row.USD,row.EUR].join(','))].join('\n');
      parsePriceCsv(input);
      setCsv(input); setMixed(false); setAssetCurrencies(''); setFxCsv(''); setBenchmarkCsv(''); setCurrency('CAD'); setWeights(''); setSource(data.source+' — daily CAD per USD/EUR; aligned published dates');
    } catch (e) { setError(e instanceof Error ? e.message : 'FX data unavailable.'); }
    finally { setBusy(false); }
  }
  async function loadAlignedFx() {
    setBusy(true); setError(''); setResult(undefined);
    try {
      if(currency!=='CAD')throw new Error('Published FX import currently supports CAD base only.');
      const history=parsePriceCsv(csv),codes=assetCurrencies.split(',').map(v=>v.trim().toUpperCase());
      if(codes.length!==Object.keys(history.prices).length||codes.some(c=>!['CAD','USD','EUR'].includes(c)))
        throw new Error('Enter CAD, USD or EUR for each asset.');
      const needed=[...new Set(codes.filter(c=>c!=='CAD'))];
      if(!needed.length)throw new Error('No foreign exchange rates are needed.');
      const res=await fetch(API_BASE_URL+'/api/markets/public-fx',{signal:AbortSignal.timeout(15000)});
      if(!res.ok)throw new Error('Bank of Canada FX data unavailable. No simulated fallback.');
      const data=fx.parse(await res.json()),byDate=new Map(data.observations.map(row=>[row.date,row]));
      const aligned=['date,'+needed.join(','),...history.dates.map(date=>{
        const row=byDate.get(date);
        if(!row)throw new Error('No published observation for '+date+'. Use exact matching dates or manual FX history.');
        return [date,...needed.map(c=>c==='USD'?row.USD:row.EUR)].join(',');
      })].join('\n');
      parseHistoricalFx(assetCurrencies,aligned,history,currency);setFxCsv(aligned);
    }catch(e){setError(e instanceof Error?e.message:'FX history unavailable.');}
    finally{setBusy(false);}
  }
  async function run(model:Model) {
    setBusy(true); setError(''); setResult(undefined);
    try {
      let payload:unknown;
      let evidence:string;
      let inputs:unknown;
      if (model === 'performance') {
        payload = parsePerformanceCsv(flowCsv);
        inputs = payload;
        evidence = 'User-submitted dated post-flow valuations; unverified; single currency.';
      } else {
        const history = parsePriceCsv(csv);
        const symbols = Object.keys(history.prices);
        const allocation = parseWeights(weights,symbols);
        const riskFreeRate = Number(rate)/100, conf = Number(confidence)/100, max = Number(maxWeight)/100;
        const window = Number(lookback), costBps = Number(cost);
        if (!rate.trim() || !confidence.trim() || !maxWeight.trim() || !lookback.trim() || !cost.trim() ||
            !Number.isFinite(riskFreeRate) || riskFreeRate < -.05 || riskFreeRate > .25 ||
            !Number.isFinite(conf) || conf < .8 || conf > .995 ||
            !Number.isFinite(max) || max <= 0 || max > 1 ||
            !Number.isInteger(window) || window < 20 || window > 1260 ||
            !Number.isFinite(costBps) || costBps < 0 || costBps > 500) throw new Error('Check the parameter ranges.');
        if (model === 'optimize' && (symbols.length < 2 || max*symbols.length < 1-1e-9)) throw new Error('Optimization needs at least two assets and feasible weight bounds.');
        if (model === 'backtest' && (window >= history.dates.length-1 || max*symbols.length < 1-1e-9)) throw new Error('Backtesting requires observations after the lookback window and feasible weight bounds.');
        const conversion = mixed ? parseHistoricalFx(assetCurrencies,fxCsv,history,currency) : {};
        const base = {prices:history.prices,weights:allocation,baseCurrency:currency,periodsPerYear:252,riskFreeRate,covarianceMethod:covariance,...conversion};
        const benchmark = model === 'risk' && benchmarkCsv.trim() ? parseBenchmarkCsv(benchmarkCsv,history.dates) : undefined;
        payload = model === 'risk' || model === 'explain' ? {...base,confidence:conf,...(benchmark ? {benchmark:benchmark.prices} : {})} :
          model === 'optimize' ? {...base,constraints:{maxWeight:max}} :
          {...base,constraints:{maxWeight:max},lookback:window,costBps};
        inputs = {dates:history.dates, ...base, parameters:payload, ...(benchmark ? {benchmarkSymbol:benchmark.symbol} : {})};
        evidence = source+' | '+history.dates[0]+' to '+history.dates[history.dates.length-1]+' | '+history.dates.length+' observations | '+currency+(mixed ? ' | Converted using supplied exact-date FX history (not independently verified)' : '')+(benchmark ? ' | Benchmark: '+benchmark.symbol+' (user-provided, same currency and dates)' : '');
      }
      const response = await fetch(API_BASE_URL+models[model].path,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error('Calculation unavailable (HTTP '+response.status+'). Check observations and parameters; no values substituted.');
      const report = models[model].schema.parse(await response.json());
      setResult({model,report,evidence,inputs});
    } catch (e) { setError(e instanceof Error ? e.message : 'Calculation unavailable.'); }
    finally { setBusy(false); }
  }
  return <Page>
    <header><h1>Quantitative finance lab</h1><p>Run the existing deterministic Python analytics on your own data or published exchange-rate observations. Historical research, not investment advice.</p></header>
    <Card title="Historical data" description="No market subscription or paid model required. Data is sent to the FinVision API only when you run a calculation. Do not upload identifiers or brokerage credentials.">
      <Controls>
        <button disabled={busy} onClick={() => { void loadFx(); }}>Load real Bank of Canada USD/EUR rates</button>
        <p><a href="https://www.bankofcanada.ca/valet/docs/" target="_blank" rel="noreferrer">Bank of Canada Valet source</a>. Daily indicative CAD exchange rates, not live stock prices.</p>
        <label>Import aligned CSV file<input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e => {
          const file=e.target.files?.[0]; if (!file) return;
          if (file.size>1_000_000) {setError('CSV must be at most 1 MB.');return;}
          try {const text=await file.text();parsePriceCsv(text);setCsv(text);setSource('User-provided history (not independently verified)');setResult(undefined);setError('');} catch(err){setError(err instanceof Error?err.message:'Unable to read file.');}
        }}/></label>
        <label>Historical CSV (date,AAA,BBB; 30–2520 aligned dates)<textarea rows={8} value={csv} disabled={busy} placeholder={'date,AAA,BBB\nYYYY-MM-DD,price,price'} onChange={e=>{setCsv(e.target.value);setSource('User-provided history (not independently verified)');setResult(undefined);}}/></label>
        <p>Source: {source}. Use consistently adjusted closes for return calculations; Use the selected base currency for all columns, or enable mixed-currency conversion below. Missing dates are never forward-filled.</p>
        <label>Analysis base currency<select value={currency} disabled={busy||source.startsWith('Bank of Canada')} onChange={e=>setCurrency(e.target.value)}><option>USD</option><option>CAD</option><option>EUR</option><option>GBP</option></select></label>
        <label><span><input type="checkbox" checked={mixed} disabled={busy||source.startsWith('Bank of Canada')} onChange={e=>{setMixed(e.target.checked);setResult(undefined);}}/> Mixed-currency historical prices</span></label>
        {mixed&&<>
          <label>Asset currencies, in price column order<input value={assetCurrencies} disabled={busy} placeholder="USD,CAD" onChange={e=>{setAssetCurrencies(e.target.value);setResult(undefined);}}/></label>
          <label>Historical FX CSV<textarea rows={5} value={fxCsv} disabled={busy} placeholder={'date,USD\nYYYY-MM-DD,1.35'} onChange={e=>{setFxCsv(e.target.value);setResult(undefined);}}/></label>
          <p>FX rates mean units of {currency} per foreign currency unit, one row per price date. The Python engine converts before risk, optimization and backtesting. Do not include the base currency column.</p>
          <button disabled={busy||currency!=='CAD'} onClick={()=>{void loadAlignedFx();}}>Import matching Bank of Canada FX dates</button>
          <p>Published import supports CAD base and USD/EUR assets within available history. Missing dates are rejected. Imported values are editable; the input snapshot records the rates actually used.</p>
        </>}
        <label>Portfolio weights, percentages in column order (blank = equal weights)<input value={weights} disabled={busy} onChange={e=>setWeights(e.target.value)} placeholder="60,40"/></label>
        <label>Optional benchmark CSV (risk calculation only)<textarea rows={4} value={benchmarkCsv} disabled={busy} placeholder={'date,INDEX\nYYYY-MM-DD,price'} onChange={e=>{setBenchmarkCsv(e.target.value);setResult(undefined);}}/></label>
        <p>Benchmark prices must already be in the selected common currency and match every portfolio date exactly. No interpolation or automatic FX conversion.</p>
        <Grid>
          <label>Annual risk-free rate (%)<input type="number" min="-5" max="25" step=".1" value={rate} disabled={busy} onChange={e=>setRate(e.target.value)}/></label>
          <label>VaR confidence (%)<input type="number" min="80" max="99.5" step=".5" value={confidence} disabled={busy} onChange={e=>setConfidence(e.target.value)}/></label>
          <label>Maximum optimized weight (%)<input type="number" min="1" max="100" value={maxWeight} disabled={busy} onChange={e=>setMaxWeight(e.target.value)}/></label>
          <label>Covariance estimator<select value={covariance} disabled={busy} onChange={e=>setCovariance(e.target.value)}><option value="ledoit_wolf">Ledoit–Wolf</option><option value="sample">Sample</option><option value="ewma">EWMA</option></select></label>
          <label>Backtest lookback (observations)<input type="number" min="20" max="1260" value={lookback} disabled={busy} onChange={e=>setLookback(e.target.value)}/></label>
          <label>Transaction costs (basis points)<input type="number" min="0" max="500" value={cost} disabled={busy} onChange={e=>setCost(e.target.value)}/></label>
        </Grid>
        <Buttons>{(['risk','optimize','backtest','explain'] as const).map(model=><button key={model} disabled={busy} onClick={()=>{void run(model);}}>{{risk:'Calculate risk',optimize:'Optimize portfolio',backtest:'Run backtest',explain:'Explain risk (deterministic)'}[model]}</button>)}</Buttons>
      </Controls>
    </Card>
    <Card title="Cash-flow performance" description="Enter actual account valuations after each external cash flow. Positive deposits, negative withdrawals, first flow zero. All values must share one currency.">
      <Controls><label>CSV: date,value,flow<textarea rows={5} disabled={busy} value={flowCsv} placeholder={'date,value,flow\nYYYY-MM-DD,valuation,0'} onChange={e=>{setFlowCsv(e.target.value);setResult(undefined);}}/></label>
      <button disabled={busy} onClick={()=>{void run('performance');}}>Calculate TWR and XIRR</button></Controls>
    </Card>
    <ValuationLab/>
    <CompanyLab/>
    {!mixed?<FactorLab csv={csv} weights={weights} currency={currency}/>:<p>Local factor regression requires a common-currency price CSV. Disable mixed-currency mode only after supplying already converted prices.</p>}
    <ScenarioLab csv={csv} weights={weights} currency={currency}/>
    {busy && <p role="status">Working…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <Card title={result.model+' results'} description={result.evidence}>
      <Controls><p>{models[result.model].formula}</p><p>Returns, volatility and weights in the raw report are decimal fractions, not percentages. Analytics use 252 observations per year; backtesting uses the API's default 21-observation rebalance schedule.</p>
      <QuantResults model={result.model} report={result.report}/>
      <details><summary>Raw analytical report</summary><pre>{JSON.stringify(result.report,null,2)}</pre></details>
      <details><summary>Calculation input snapshot</summary><pre>{JSON.stringify(result.inputs,null,2)}</pre></details></Controls>
    </Card>}
  </Page>;
}
const Page=styled.div`display:grid;grid-template-columns:minmax(0,1fr);gap:20px;min-width:0;`;
const Controls=styled.div`
  display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;
  label{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;min-width:0;overflow-wrap:anywhere;}
  input,textarea,select,button{font:inherit;color:inherit;background:${({theme})=>theme.color.surfaceAlt};border:1px solid ${({theme})=>theme.color.border};border-radius:8px;padding:8px;min-width:0;max-width:100%;}
  button{cursor:pointer;} button:disabled{opacity:.6;cursor:wait;}
  pre{min-width:0;max-width:100%;overflow:auto;max-height:440px;padding:12px;background:${({theme})=>theme.color.surfaceAlt};font-size:12px;white-space:pre;}
`;
const Grid=styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px;`;
const Buttons=styled.div`display:flex;gap:8px;flex-wrap:wrap;`;
