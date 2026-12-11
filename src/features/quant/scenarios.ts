/** Fixed-weight instantaneous shocks. Independent of historical drift. */
export function stressPortfolio(capital:number,weights:Record<string,number>,shocks:Record<string,number>) {
  const symbols=Object.keys(weights);
  if(!Number.isFinite(capital)||capital<=0||capital>1e12||symbols.length===0||
    symbols.some(s=>!Number.isFinite(weights[s])||weights[s]<0||!Number.isFinite(shocks[s])||shocks[s]<-1||shocks[s]>5)||
    Object.keys(shocks).length!==symbols.length||Math.abs(symbols.reduce((sum,s)=>sum+weights[s],0)-1)>1e-8)
    throw new Error('Use positive capital up to 1 trillion, normalized weights and one shock from -100% to +500% per asset.');
  const positions=symbols.map(symbol=>({symbol,weight:weights[symbol],shock:shocks[symbol],change:capital*weights[symbol]*shocks[symbol]}));
  const change=positions.reduce((sum,p)=>sum+p.change,0);
  return {positions,change,return:change/capital,endingValue:capital+change};
}
/** Seeded single-portfolio GBM: exact terminal distribution, no path or trade simulation. */
export function simulateTerminal(capital:number,drift:number,volatility:number,years:number,count:number,seed:number) {
  if(![capital,drift,volatility,years,count,seed].every(Number.isFinite)||capital<=0||capital>1e12||
     drift<-.9||drift>1||volatility<0||volatility>2||years<1/252||years>10||
     !Number.isInteger(count)||count<100||count>10000||!Number.isInteger(seed)||seed<0||seed>4294967295)
    throw new Error('Simulation inputs outside supported ranges.');
  let state=seed>>>0;
  function uniform(){state=(Math.imul(1664525,state)+1013904223)>>>0;return (state+.5)/4294967296;}
  const values=Array.from({length:count},()=>{
    const z=Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
    return capital*Math.exp((drift-.5*volatility*volatility)*years+volatility*Math.sqrt(years)*z);
  }).sort((a,b)=>a-b);
  const quantile=(p:number)=>{const i=(values.length-1)*p;const lo=Math.floor(i);return values[lo]+(values[Math.min(lo+1,values.length-1)]-values[lo])*(i-lo);};
  const minimum=values[0],maximum=values[values.length-1],span=maximum-minimum;
  const histogram=Array.from({length:20},(_,i)=>({lower:minimum+span*i/20,upper:minimum+span*(i+1)/20,count:0}));
  for(const value of values){const i=span===0?0:Math.min(19,Math.floor((value-minimum)/span*20));histogram[i].count++;}
  return {p05:quantile(.05),median:quantile(.5),p95:quantile(.95),mean:values.reduce((a,b)=>a+b,0)/count,lossProbability:values.filter(v=>v<capital).length/count,histogram};
}
