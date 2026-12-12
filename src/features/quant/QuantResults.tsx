import { z } from 'zod';
import styled from 'styled-components';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { insightsResponseSchema } from '@/services/schemas';
import { CitedAnswer } from '@/features/insights/CitedAnswer';

const percent=(v:number)=>(v*100).toFixed(2)+'%';
const point=z.object({expectedReturn:z.number(),volatility:z.number(),weights:z.record(z.string(),z.number())});
const benchmarkResult=z.object({beta:z.number(),alpha:z.number(),correlation:z.number(),rSquared:z.number(),trackingError:z.number(),informationRatio:z.number().nullable(),portfolioTotalReturn:z.number(),benchmarkTotalReturn:z.number(),excessTotalReturn:z.number()});
export const riskResult=z.object({portfolio:z.object({annualizedReturn:z.number(),annualizedVolatility:z.number(),valueAtRisk:z.number(),conditionalValueAtRisk:z.number(),sharpeRatio:z.number().nullable()}),symbols:z.array(z.string()).min(1),covariance:z.object({method:z.string(),matrix:z.array(z.array(z.number())),correlation:z.array(z.array(z.number()))}),riskContributions:z.object({percent:z.record(z.string(),z.number())}),benchmark:benchmarkResult.nullable().optional()}).passthrough();
export const optimizationResult=z.object({minVariance:point,maxSharpe:point,frontier:z.array(point)}).passthrough();
export const backtestResult=z.object({walkForward:z.object({outOfSampleStartIndex:z.number().int().nonnegative(),strategies:z.record(z.string(),z.object({values:z.array(z.number()),metrics:z.object({totalReturn:z.number(),maxDrawdown:z.number(),sharpeRatio:z.number().nullable()})}))}),varBacktest:z.record(z.string(),z.unknown()).nullable()}).passthrough();
export const performanceResult=z.object({timeWeightedReturn:z.number(),moneyWeightedAnnualReturn:z.number().nullable(),xirrUnavailableReason:z.string().nullable()}).passthrough();
const palette=['#3479f6','#169b76','#d18b20','#a36ce0'];
function Metric({label,value}:{label:string;value:string}){return <div><dt>{label}</dt><dd>{value}</dd></div>;}
export function QuantResults({model,report}:{model:string;report:unknown}){
  if(model==='risk'){
    const {portfolio:p,riskContributions:c,symbols,covariance,benchmark}=riskResult.parse(report);
    const data=Object.entries(c.percent).map(([symbol,value])=>({symbol,value}));
    return <Panel><Metrics><Metric label="Annualized return" value={percent(p.annualizedReturn)}/><Metric label="Annualized volatility" value={percent(p.annualizedVolatility)}/><Metric label="Historical VaR" value={percent(p.valueAtRisk)}/><Metric label="Expected shortfall" value={percent(p.conditionalValueAtRisk)}/><Metric label="Sharpe ratio" value={p.sharpeRatio===null?'Unavailable':p.sharpeRatio.toFixed(2)}/></Metrics>
      {benchmark&&<><h3>Historical benchmark comparison</h3><Metrics><Metric label="Portfolio total return" value={percent(benchmark.portfolioTotalReturn)}/><Metric label="Benchmark total return" value={percent(benchmark.benchmarkTotalReturn)}/><Metric label="Excess total return" value={percent(benchmark.excessTotalReturn)}/><Metric label="Beta" value={benchmark.beta.toFixed(3)}/><Metric label="Annualized Jensen alpha" value={percent(benchmark.alpha)}/><Metric label="Annualized tracking error" value={percent(benchmark.trackingError)}/><Metric label="Information ratio" value={benchmark.informationRatio===null?'Unavailable':benchmark.informationRatio.toFixed(3)}/><Metric label="R squared" value={benchmark.rSquared.toFixed(3)}/><Metric label="Correlation" value={benchmark.correlation.toFixed(3)}/></Metrics><p>Historical fixed-weight portfolio returns versus the submitted benchmark; beta is covariance divided by benchmark variance. Alpha is the annualized excess-return regression intercept. Tracking error is annualized active-return volatility.</p></>}
      <h3>Share of modeled risk</h3><Chart><ResponsiveContainer width="100%" height={260}><BarChart data={data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="symbol"/><YAxis tickFormatter={percent}/><Tooltip formatter={(v:number)=>percent(v)}/><Bar dataKey="value" fill={palette[0]}/></BarChart></ResponsiveContainer></Chart>
      <TableWrap><table><thead><tr><th>Asset</th><th>Risk contribution</th></tr></thead><tbody>{data.map(r=><tr key={r.symbol}><td>{r.symbol}</td><td>{percent(r.value)}</td></tr>)}</tbody></table></TableWrap>
      <h3>Modeled correlation matrix</h3><p>Estimator: {covariance.method}. Correlations range from −1 to +1; annualized covariance is expressed in squared return units.</p>
      <Matrix symbols={symbols} values={covariance.correlation} correlation/>
      <details><summary>Annualized covariance matrix</summary><Matrix symbols={symbols} values={covariance.matrix}/></details></Panel>;
  }
  if(model==='optimize'){
    const r=optimizationResult.parse(report);
    return <Panel><h3>Efficient frontier — in-sample estimates</h3><Chart><ResponsiveContainer width="100%" height={270}><ScatterChart margin={{left:10,right:12,bottom:12}}><CartesianGrid strokeDasharray="3 3"/><XAxis type="number" dataKey="volatility" name="Risk" tickFormatter={percent}/><YAxis type="number" dataKey="expectedReturn" name="Return" tickFormatter={percent}/><Tooltip formatter={(v:number)=>percent(v)}/><Scatter name="Frontier" data={r.frontier} fill={palette[0]} line/><Scatter name="Minimum variance" data={[r.minVariance]} fill={palette[1]}/><Scatter name="Maximum Sharpe" data={[r.maxSharpe]} fill={palette[2]}/></ScatterChart></ResponsiveContainer></Chart>
      <Metrics><Metric label="Minimum modeled volatility" value={percent(r.minVariance.volatility)}/><Metric label="Max-Sharpe modeled return" value={percent(r.maxSharpe.expectedReturn)}/></Metrics>
      <TableWrap><table><thead><tr><th>Asset</th><th>Minimum variance</th><th>Maximum Sharpe</th></tr></thead><tbody>{Object.entries(r.minVariance.weights).map(([symbol,w])=><tr key={symbol}><td>{symbol}</td><td>{percent(w)}</td><td>{percent(r.maxSharpe.weights[symbol])}</td></tr>)}</tbody></table></TableWrap>
      <details><summary>Frontier data</summary><TableWrap><table><thead><tr><th>Volatility</th><th>Expected return</th></tr></thead><tbody>{r.frontier.map((p,i)=><tr key={i}><td>{percent(p.volatility)}</td><td>{percent(p.expectedReturn)}</td></tr>)}</tbody></table></TableWrap></details></Panel>;
  }
  if(model==='backtest'){
    const {walkForward:r}=backtestResult.parse(report);
    const strategies=Object.entries(r.strategies);
    const n=Math.max(0,...strategies.map(([,s])=>s.values.length));
    const data=Array.from({length:n},(_,i)=>({observation:r.outOfSampleStartIndex+i,...Object.fromEntries(strategies.map(([name,s])=>[name,s.values[i]]))}));
    return <Panel><h3>Out-of-sample strategy values</h3><p>Normalized strategy values from the Python engine, after modeled trading costs. Observation index, not a calendar axis.</p>
      <Chart><ResponsiveContainer width="100%" height={270}><LineChart data={data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="observation"/><YAxis/><Tooltip/>{strategies.map(([name],i)=><Line key={name} dataKey={name} stroke={palette[i%palette.length]} dot={false} isAnimationActive={false}/>)}</LineChart></ResponsiveContainer></Chart>
      <TableWrap><table><thead><tr><th>Strategy</th><th>Total return</th><th>Max drawdown</th><th>Sharpe</th></tr></thead><tbody>{strategies.map(([name,s])=><tr key={name}><td>{name}</td><td>{percent(s.metrics.totalReturn)}</td><td>{percent(s.metrics.maxDrawdown)}</td><td>{s.metrics.sharpeRatio===null?'Unavailable':s.metrics.sharpeRatio.toFixed(2)}</td></tr>)}</tbody></table></TableWrap></Panel>;
  }
  if(model==='performance'){
    const r=performanceResult.parse(report);
    return <Panel><Metrics><Metric label="Time-weighted return" value={percent(r.timeWeightedReturn)}/><Metric label="Annualized money-weighted return" value={r.moneyWeightedAnnualReturn===null?'Unavailable':percent(r.moneyWeightedAnnualReturn)}/></Metrics>{r.xirrUnavailableReason&&<p>{r.xirrUnavailableReason}</p>}</Panel>;
  }
  if(model==='explain')return <CitedAnswer result={insightsResponseSchema.parse(report)}/>;
  return null;
}
function Matrix({symbols,values,correlation=false}:{symbols:string[];values:number[][];correlation?:boolean}){
  if(values.length!==symbols.length||values.some(row=>row.length!==symbols.length))return <p role="alert">Matrix dimensions do not match asset labels.</p>;
  return <TableWrap><table aria-label={correlation?'Correlation matrix':'Annualized covariance matrix'}><thead><tr><th scope="col">Asset</th>{symbols.map(s=><th scope="col" key={s}>{s}</th>)}</tr></thead><tbody>{values.map((row,i)=><tr key={symbols[i]}><th scope="row">{symbols[i]}</th>{row.map((v,j)=><td key={symbols[j]} style={correlation?{backgroundColor:v<0?'rgba(220,90,80,'+Math.min(0.25,Math.abs(v)*0.25)+')':'rgba(40,160,120,'+Math.min(0.25,Math.abs(v)*0.25)+')'}:undefined}>{correlation?v.toFixed(3):v.toExponential(3)}</td>)}</tr>)}</tbody></table></TableWrap>;
}
const Panel=styled.div`display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;`;
const Chart=styled.div`min-width:0;width:100%;`;
const Metrics=styled.dl`display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:8px;div{padding:12px;border:1px solid ${({theme})=>theme.color.border};border-radius:8px;min-width:0;}dt{font-size:12px;color:${({theme})=>theme.color.textMuted};}dd{font-size:20px;margin:4px 0;overflow-wrap:anywhere;}`;
const TableWrap=styled.div`min-width:0;max-width:100%;overflow:auto;table{width:100%;border-collapse:collapse;}th,td{text-align:left;padding:8px;border-bottom:1px solid ${({theme})=>theme.color.border};white-space:nowrap;}`;
