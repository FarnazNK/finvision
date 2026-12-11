import { useState } from 'react';
import styled from 'styled-components';
import { Card } from '@/components/primitives';
import { discountedCashFlow, statementRatios, type DcfInput, type StatementInput } from './companyMath';
const dcfFields: [keyof DcfInput,string,string][]=[['cashFlow','Base-year free cash flow to firm','100'],['growth','Forecast growth (%)','5'],['discount','Discount rate / WACC (%)','10'],['terminalGrowth','Terminal growth (%)','2'],['years','Forecast years','5'],['cash','Cash','20'],['debt','Debt','50'],['shares','Shares outstanding (same scale)','10']];
const statementFields:[keyof StatementInput,string,string][]=[['revenue','Revenue','100'],['grossProfit','Gross profit','50'],['operatingIncome','Operating income','20'],['netIncome','Net income','10'],['operatingCashFlow','Operating cash flow','18'],['capex','Capital expenditure (positive outflow)','6'],['assets','Ending assets','200'],['liabilities','Ending total liabilities','120'],['equity','Ending equity','80'],['currentAssets','Current assets','60'],['currentLiabilities','Current liabilities','30']];
const initial=<K extends string>(fields:[K,string,string][])=>Object.fromEntries(fields.map(([key,,v])=>[key,v])) as Record<K,string>;
function values<K extends string>(fields:Record<K,string>){
  return Object.fromEntries(Object.entries<string>(fields).map(([key,v])=>{
    if(!v.trim()||!Number.isFinite(Number(v)))throw new Error('Every field must be a finite number.');
    return [key,Number(v)];
  })) as Record<K,number>;
}
const fmt=(v:number)=>v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(v:number|null)=>v===null?'Unavailable':fmt(v*100)+'%';
const ratio=(v:number|null)=>v===null?'Unavailable':fmt(v)+'×';
export function CompanyLab(){
  const [dcf,setDcf]=useState(initial(dcfFields)),[statement,setStatement]=useState(initial(statementFields));
  const [d,setD]=useState<ReturnType<typeof discountedCashFlow>>(),[r,setR]=useState<ReturnType<typeof statementRatios>>();
  const [de,setDe]=useState(''),[re,setRe]=useState('');
  function runDcf(){setD(undefined);setDe('');try{
    const x=values(dcf);setD(discountedCashFlow({...x,growth:x.growth/100,discount:x.discount/100,terminalGrowth:x.terminalGrowth/100}));
  }catch(e){setDe(e instanceof Error?e.message:'Invalid assumptions.');}}
  function runRatios(){setR(undefined);setRe('');try{setR(statementRatios(values(statement)));}catch(e){setRe(e instanceof Error?e.message:'Invalid statement.');}}
  return <Card title="Company fundamentals and DCF" description="Local educational models with illustrative inputs, not issuer financial statements or investment recommendations. Use one currency and scale throughout.">
    <Panel><h3>Discounted cash flow (FCFF)</h3><p>Constant forecast growth, year-end discounting and Gordon terminal value. Equity bridge assumes no other claims or non-operating assets. Enter shares in the same scale as amounts (e.g. millions).</p>
    <Fields>{dcfFields.map(([k,label])=><label key={k}>{label}<input type="number" step="any" value={dcf[k]} onChange={e=>{setDcf({...dcf,[k]:e.target.value});setD(undefined);}}/></label>)}</Fields>
    <button onClick={runDcf}>Calculate DCF</button>{de&&<p role="alert">{de}</p>}
    {d&&<section aria-label="DCF result"><p>Modeled enterprise value: {fmt(d.enterpriseValue)} · Equity value: {fmt(d.equityValue)} · Modeled value per share: {fmt(d.perShare)}</p><p>PV of forecast: {fmt(d.presentForecast)} · PV of terminal value: {fmt(d.presentTerminal)} ({pct(d.terminalShare)} of enterprise value). A high terminal share indicates sensitivity to assumptions.</p>
    <Scroll><table><thead><tr><th>Year</th><th>FCFF</th><th>Present value</th></tr></thead><tbody>{d.forecast.map(x=><tr key={x.year}><td>{x.year}</td><td>{fmt(x.cashFlow)}</td><td>{fmt(x.presentValue)}</td></tr>)}</tbody></table></Scroll>
    <p>EV = sum of discounted FCFF + discounted terminal FCFF / (WACC − g). Equity = EV + cash − debt.</p></section>}
    <h3>Financial statement ratios</h3><p>Single-period income/cash-flow statement and ending balance sheet; not average-balance ROA/ROE. Liabilities-to-equity includes all liabilities, not only debt.</p>
    <Fields>{statementFields.map(([k,label])=><label key={k}>{label}<input type="number" step="any" value={statement[k]} onChange={e=>{setStatement({...statement,[k]:e.target.value});setR(undefined);}}/></label>)}</Fields>
    <button onClick={runRatios}>Calculate statement ratios</button>{re&&<p role="alert">{re}</p>}
    {r&&<section aria-label="Statement ratio result"><Scroll><table><thead><tr><th>Metric</th><th>Result</th></tr></thead><tbody>{[['Gross margin',pct(r.grossMargin)],['Operating margin',pct(r.operatingMargin)],['Net margin',pct(r.netMargin)],['Free cash flow (CFO − capex)',fmt(r.freeCashFlow)],['FCF margin',pct(r.freeCashFlowMargin)],['Return on ending assets',pct(r.returnOnEndingAssets)],['Return on ending equity',pct(r.returnOnEndingEquity)],['Current ratio',ratio(r.currentRatio)],['Liabilities to equity',ratio(r.liabilitiesToEquity)]].map(([name,v])=><tr key={name}><th>{name}</th><td>{v}</td></tr>)}</tbody></table></Scroll></section>}
    </Panel></Card>;
}
const Panel=styled.div`display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;label{display:grid;grid-template-columns:minmax(0,1fr);gap:4px;min-width:0;overflow-wrap:anywhere;}input,button{font:inherit;color:inherit;background:${({theme})=>theme.color.surfaceAlt};border:1px solid ${({theme})=>theme.color.border};border-radius:8px;padding:8px;min-width:0;max-width:100%;}section{min-width:0;overflow-wrap:anywhere;}`;
const Fields=styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:8px;`;
const Scroll=styled.div`max-width:100%;min-width:0;overflow:auto;table{width:100%;border-collapse:collapse;}th,td{padding:8px;text-align:left;border-bottom:1px solid ${({theme})=>theme.color.border};}`;
