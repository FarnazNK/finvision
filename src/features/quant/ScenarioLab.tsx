import { useState } from 'react';
import styled from 'styled-components';
import { Card } from '@/components/primitives';
import { parsePriceCsv, parseWeights } from './workbenchInput';
import { stressPortfolio, simulateTerminal } from './scenarios';

function decimal(s:string){if(!s.trim()||!Number.isFinite(Number(s)))throw new Error('Enter valid numeric assumptions.');return Number(s);}
const pct=(v:number)=>(100*v).toFixed(2)+'%';
const fmt=(v:number)=>v.toLocaleString(undefined,{maximumFractionDigits:2,minimumFractionDigits:2});
export function ScenarioLab({csv,weights,currency}:{csv:string;weights:string;currency:string}){
  const [capital,setCapital]=useState('100000');
  const [shocks,setShocks]=useState('');
  const [drift,setDrift]=useState('6');
  const [vol,setVol]=useState('20');
  const [years,setYears]=useState('1');
  const [count,setCount]=useState('5000');
  const [seed,setSeed]=useState('42');
  const [error,setError]=useState('');
  const [stress,setStress]=useState<{data:ReturnType<typeof stressPortfolio>;currency:string;capital:number}>();
  const [simulation,setSimulation]=useState<{data:ReturnType<typeof simulateTerminal>;currency:string;assumptions:string}>();
  function runStress(){
    setError('');setStress(undefined);
    try{
      const history=parsePriceCsv(csv);const symbols=Object.keys(history.prices);
      const allocation=parseWeights(weights,symbols);
      const input=shocks.split(',').map(decimal);
      if(input.length!==symbols.length)throw new Error('Enter one shock percentage per historical CSV asset, in column order.');
      const initial=decimal(capital);
      setStress({data:stressPortfolio(initial,allocation,Object.fromEntries(symbols.map((s,i)=>[s,input[i]/100]))),currency,capital:initial});
    }catch(e){setError(e instanceof Error?e.message:'Invalid scenario.');}
  }
  function runSimulation(){
    setError('');setSimulation(undefined);
    try{
      setSimulation({data:simulateTerminal(decimal(capital),decimal(drift)/100,decimal(vol)/100,decimal(years),decimal(count),decimal(seed)),currency,assumptions:capital+' initial; '+drift+'% drift; '+vol+'% volatility; '+years+' years; '+count+' draws; seed '+seed});
    }catch(e){setError(e instanceof Error?e.message:'Invalid simulation.');}
  }
  return <Card title="Scenario and Monte Carlo lab" description="Hypothetical calculations on your device. No model API, provider or account access. Not forecasts.">
    <Panel><label>Hypothetical initial capital ({currency})<input type="number" min="1" value={capital} onChange={e=>setCapital(e.target.value)}/></label>
    <h3>Instantaneous portfolio stress</h3><p>Uses weights and asset order from the historical CSV above. Other effects (FX changes, trading costs, nonlinear exposures) are excluded.</p>
    <label>Asset shock percentages, in CSV column order<input value={shocks} placeholder="-20,5" onChange={e=>setShocks(e.target.value)}/></label>
    <button onClick={runStress}>Run stress scenario</button>
    {stress&&<section aria-label="Stress scenario result"><p>Initial capital: {fmt(stress.capital)} {stress.currency} · Change: {fmt(stress.data.change)} ({pct(stress.data.return)}) · Ending value: {fmt(stress.data.endingValue)} {stress.currency}</p><Scroll><table><thead><tr><th>Asset</th><th>Weight</th><th>Shock</th><th>Change</th></tr></thead><tbody>{stress.data.positions.map(p=><tr key={p.symbol}><td>{p.symbol}</td><td>{pct(p.weight)}</td><td>{pct(p.shock)}</td><td>{fmt(p.change)}</td></tr>)}</tbody></table></Scroll><p>Formula: ΔV = V × Σ(weight × shock).</p></section>}
    <h3>Seeded Monte Carlo terminal values</h3><p>Single-portfolio geometric Brownian motion using manually entered annual drift and volatility. No rebalancing, path-dependent loss or estimated market parameters.</p>
    <Fields><label>Annual drift (%)<input type="number" value={drift} onChange={e=>setDrift(e.target.value)}/></label><label>Annual volatility (%)<input type="number" value={vol} onChange={e=>setVol(e.target.value)}/></label><label>Horizon (years)<input type="number" value={years} onChange={e=>setYears(e.target.value)}/></label><label>Simulations (100–10,000)<input type="number" value={count} onChange={e=>setCount(e.target.value)}/></label><label>Random seed<input type="number" value={seed} onChange={e=>setSeed(e.target.value)}/></label></Fields>
    <button onClick={runSimulation}>Run Monte Carlo</button>
    {simulation&&<section aria-label="Monte Carlo result"><p>{simulation.assumptions} · {simulation.currency}</p><p>5th percentile: {fmt(simulation.data.p05)} · Median: {fmt(simulation.data.median)} · 95th percentile: {fmt(simulation.data.p95)} · Mean: {fmt(simulation.data.mean)} · Modeled probability of loss: {pct(simulation.data.lossProbability)}</p><p>Formula: V(T) = V(0) exp[(μ − σ²/2)T + σ√T Z], with Z standard normal.</p><h4>Terminal value distribution</h4><Scroll><table><thead><tr><th>Lower</th><th>Upper</th><th>Frequency</th></tr></thead><tbody>{simulation.data.histogram.map((bin,i)=><tr key={i}><td>{fmt(bin.lower)}</td><td>{fmt(bin.upper)}</td><td>{bin.count}</td></tr>)}</tbody></table></Scroll></section>}
    {error&&<p role="alert">{error}</p>}</Panel>
  </Card>;
}
const Panel=styled.div`display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;label{display:grid;grid-template-columns:minmax(0,1fr);gap:4px;}input,button{font:inherit;color:inherit;background:${({theme})=>theme.color.surfaceAlt};border:1px solid ${({theme})=>theme.color.border};border-radius:8px;padding:8px;min-width:0;max-width:100%;}button{cursor:pointer;}section{min-width:0;overflow-wrap:anywhere;}`;
const Fields=styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:8px;`;
const Scroll=styled.div`max-width:100%;min-width:0;overflow:auto;table{border-collapse:collapse;width:100%;}th,td{padding:6px;border-bottom:1px solid ${({theme})=>theme.color.border};text-align:left;white-space:nowrap;}`;
