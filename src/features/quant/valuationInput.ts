function positive(raw:string){
  if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw))throw new Error('Use positive decimal quantities, prices and rates.');
  const n=Number(raw);if(!Number.isFinite(n)||n<=0||n>1e9)throw new Error('Values must be positive and at most one billion.');return n;
}
function rows(text:string,header:string,max:number){
  if(text.length>50000)throw new Error('Input too large.');
  const [h,...r]=text.trim().split(/\r?\n/).map(l=>l.split(',').map(c=>c.trim()));
  if(h.join(',').toLowerCase()!==header||r.length>max)throw new Error('Check CSV header and row limit.');
  return r;
}
export function valuationInput(holdings:string,rates:string,base:string){
  if(!/^[A-Z]{3}$/.test(base))throw new Error('Invalid base currency.');
  const seen=new Set<string>();
  const hs=rows(holdings,'symbol,currency,quantity,price',100).map((r,i)=>{
    const [symbol,currency,q,p]=r;
    if(r.length!==4||! /^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol)||! /^[A-Z]{3}$/.test(currency)||seen.has(symbol))throw new Error('Use distinct uppercase symbols and three-letter currencies.');
    seen.add(symbol);return {id:String(i),symbol,name:symbol,assetClass:'equity',currency,quantity:positive(q),price:positive(p),costBasis:0,dayChangePct:0};
  });
  if(!hs.length)throw new Error('Enter at least one holding.');
  const fxRates:Record<string,number>={[base]:1};
  for(const r of rows(rates,'currency,rate',49)){
    const [ccy,rate]=r;
    if(r.length!==2||! /^[A-Z]{3}$/.test(ccy)||Object.prototype.hasOwnProperty.call(fxRates,ccy))throw new Error('Use unique non-base currency rates.');
    fxRates[ccy]=positive(rate);
  }
  if(hs.some(h=>!Object.prototype.hasOwnProperty.call(fxRates,h.currency)))throw new Error('Missing exchange rate for a holding currency.');
  return {portfolio:{baseCurrency:base,holdings:hs,transactions:[]},fxRates};
}
