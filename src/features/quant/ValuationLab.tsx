import { useState } from 'react';
import styled from 'styled-components';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { API_BASE_URL } from '@/services/apiConfig';
import { valuationInput } from './valuationInput';
const schema=z.object({baseCurrency:z.string(),totalValue:z.number().finite(),holdings:z.array(z.object({symbol:z.string(),currency:z.string(),localValue:z.number().finite(),rate:z.number().positive(),baseValue:z.number().finite(),weight:z.number().finite()})),currencyExposure:z.record(z.string(),z.object({baseValue:z.number().finite(),weight:z.number().finite()})),checks:z.object({componentsSumToTotal:z.literal(true),weightsSumToOne:z.literal(true),roundTrip:z.literal(true)})});
const fmt=(n:number)=>n.toLocaleString(undefined,{maximumFractionDigits:2,minimumFractionDigits:2});
export function ValuationLab(){
  const [base,setBase]=useState('CAD'),[holdings,setHoldings]=useState(''),[rates,setRates]=useState('currency,rate');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [result,setResult]=useState<z.infer<typeof schema>>();
  async function run(){
    setBusy(true);setError('');setResult(undefined);
    try{
      const payload=valuationInput(holdings,rates,base);
      const response=await fetch(API_BASE_URL+'/api/portfolio/valuation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('Valuation unavailable (HTTP '+response.status+').');
      const report=schema.parse(await response.json());
      if(report.baseCurrency!==base)throw new Error('Unexpected valuation currency.');
      setResult(report);
    }catch(e){setError(e instanceof Error?e.message:'Valuation unavailable.');}finally{setBusy(false);}
  }
  return <Card title="Multi-currency valuation" description="Manual snapshot, not live prices. Uses the existing Python FX engine; data is sent to the FinVision API only on calculation. No brokerage identifiers or credentials.">
    <Panel><label>Valuation base currency<select disabled={busy} value={base} onChange={e=>{setBase(e.target.value);setResult(undefined);}}>{['CAD','USD','EUR','GBP'].map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Holdings CSV (symbol,currency,quantity,price)<textarea rows={5} disabled={busy} value={holdings} placeholder={'symbol,currency,quantity,price\nAAA,USD,2,100'} onChange={e=>{setHoldings(e.target.value);setResult(undefined);}}/></label>
    <label>FX rates CSV (currency,rate)<textarea rows={4} disabled={busy} value={rates} onChange={e=>{setRates(e.target.value);setResult(undefined);}}/></label>
    <p>Rate means units of {base} per one unit of foreign currency. Omit the base currency (rate 1). Enter prices and rates from the same valuation date; the app cannot verify their provenance.</p>
    <button disabled={busy} onClick={()=>{void run();}}>Calculate currency valuation</button>
    {busy&&<p role="status">Calculating valuation…</p>}{error&&<p role="alert">{error}</p>}
    {result&&<section aria-label="Currency valuation result"><h3>Total value: {fmt(result.totalValue)} {result.baseCurrency}</h3><p>Local value = quantity × price; base value = local value × FX rate. Server reconciliation and round-trip checks passed.</p>
    <Scroll><table><thead><tr><th>Asset</th><th>Local value</th><th>FX rate</th><th>Base value</th><th>Weight</th></tr></thead><tbody>{result.holdings.map(h=><tr key={h.symbol}><td>{h.symbol}</td><td>{fmt(h.localValue)} {h.currency}</td><td>{h.rate}</td><td>{fmt(h.baseValue)}</td><td>{fmt(h.weight*100)}%</td></tr>)}</tbody></table></Scroll>
    <h3>Currency exposure</h3><Scroll><table><thead><tr><th>Currency</th><th>Base value</th><th>Weight</th></tr></thead><tbody>{Object.entries(result.currencyExposure).map(([c,v])=><tr key={c}><td>{c}</td><td>{fmt(v.baseValue)}</td><td>{fmt(v.weight*100)}%</td></tr>)}</tbody></table></Scroll></section>}</Panel>
  </Card>;
}
const Panel=styled.div`display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;label{display:grid;grid-template-columns:minmax(0,1fr);gap:4px;}textarea,select,button{font:inherit;color:inherit;background:${({theme})=>theme.color.surfaceAlt};border:1px solid ${({theme})=>theme.color.border};border-radius:8px;padding:8px;min-width:0;max-width:100%;}section{min-width:0;overflow-wrap:anywhere;}`;
const Scroll=styled.div`max-width:100%;min-width:0;overflow:auto;table{width:100%;border-collapse:collapse;}th,td{padding:8px;text-align:left;white-space:nowrap;border-bottom:1px solid ${({theme})=>theme.color.border};}`;
