import { useState } from 'react';
import styled from 'styled-components';
import { Card } from '@/components/primitives';
import { parsePriceCsv,parseWeights,parseFactorCsv } from './workbenchInput';
import { regressFactors } from './factorMath';
export function FactorLab({csv,weights,currency}:{csv:string;weights:string;currency:string}){
  const [input,setInput]=useState(''),[error,setError]=useState('');
  const [result,setResult]=useState<{report:ReturnType<typeof regressFactors>;source:string}>();
  function run(){
    setError('');setResult(undefined);
    try{
      const history=parsePriceCsv(csv),symbols=Object.keys(history.prices);
      const allocation=parseWeights(weights,symbols),dates=history.dates.slice(1);
      const factors=parseFactorCsv(input,dates);
      const returns=dates.map((_,i)=>symbols.reduce((sum,s)=>sum+allocation[s]*(history.prices[s][i+1]/history.prices[s][i]-1),0));
      setResult({report:regressFactors(returns,factors),source:dates[0]+' to '+dates[dates.length-1]+' · '+currency+' · '+symbols.map(s=>s+' '+(allocation[s]*100).toFixed(2)+'%').join(', ')});
    }catch(e){setError(e instanceof Error?e.message:'Invalid regression inputs.');}
  }
  const fmt=(v:number)=>v.toFixed(4);
  return <Card title="Historical factor regression" description="Local descriptive multiple regression, using user-supplied factor returns. No model or provider calls.">
    <Panel><p>Uses fixed-weight simple portfolio returns from the price CSV above. Factor returns are decimal fractions (0.01 = 1%), with the same interval and currency convention as portfolio returns. Supply the return end dates, omitting the first price date.</p>
    <label>Factor return CSV<textarea rows={5} value={input} onChange={e=>{setInput(e.target.value);setResult(undefined);}} placeholder={'date,MARKET,STYLE\nYYYY-MM-DD,0.01,-0.002'}/></label>
    <button onClick={run}>Fit factor regression</button>{error&&<p role="alert">{error}</p>}
    {result&&<section aria-label="Factor regression result"><p>{result.source}</p><p>Observations: {result.report.observations} · R-squared: {fmt(result.report.rSquared)} · Adjusted R-squared: {fmt(result.report.adjustedRSquared)}</p><p>Intercept per period: {fmt(result.report.intercept*100)}% · Residual standard error: {fmt(result.report.residualStdError*100)}%</p>
    <table><thead><tr><th>Factor</th><th>Exposure (beta)</th></tr></thead><tbody>{result.report.factors.map(x=><tr key={x.name}><th>{x.name}</th><td>{fmt(x.beta)}</td></tr>)}</tbody></table>
    <p>OLS: portfolio return = intercept + Σ(beta × factor return) + residual. Historical total-return regression, not a risk-free-adjusted CAPM alpha, prediction or causal attribution. No significance tests.</p></section>}</Panel></Card>;
}
const Panel=styled.div`display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;label{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;}textarea,button{font:inherit;color:inherit;background:${({theme})=>theme.color.surfaceAlt};border:1px solid ${({theme})=>theme.color.border};border-radius:8px;padding:8px;min-width:0;max-width:100%;}section{min-width:0;overflow-wrap:anywhere;}table{width:100%;border-collapse:collapse;}th,td{padding:8px;text-align:left;border-bottom:1px solid ${({theme})=>theme.color.border};}`;
