import { regressFactors } from './factorMath';
import { parseFactorCsv } from './workbenchInput';
const x=Array.from({length:40},(_,i)=>(i%7-3)/100);
const z=Array.from({length:40},(_,i)=>(i%5-2)/100);
const y=x.map((v,i)=>.001+1.5*v-.4*z[i]);
test('recovers known signed exposures and intercept',()=>{
  const r=regressFactors(y,{MARKET:x,STYLE:z});
  expect(r.intercept).toBeCloseTo(.001,10);
  expect(r.factors[0].beta).toBeCloseTo(1.5,10);
  expect(r.factors[1].beta).toBeCloseTo(-.4,10);
  expect(r.rSquared).toBeCloseTo(1,10);
  expect(r.residualStdError).toBeLessThan(1e-10);
});
test('rejects collinear, constant, malformed and unaligned series',()=>{
  expect(()=>regressFactors(y,{A:x,B:x.map(v=>2*v)})).toThrow();
  expect(()=>regressFactors(y,{A:x.map(()=>1)})).toThrow();
  expect(()=>regressFactors(y,{A:x.slice(1)})).toThrow();
  expect(()=>regressFactors(y.map(()=>0),{A:x})).toThrow();
});
test('factor CSV uses signed decimal returns and exact return dates',()=>{
  const dates=x.map((_,i)=>new Date(Date.UTC(2024,0,i+2)).toISOString().slice(0,10));
  const csv=['date,MARKET,STYLE',...dates.map((d,i)=>[d,x[i],z[i]].join(','))].join('\n');
  expect(parseFactorCsv(csv,dates)).toEqual({MARKET:x,STYLE:z});
  expect(()=>parseFactorCsv(csv,dates.slice(1))).toThrow();
  expect(()=>parseFactorCsv(csv,[...dates.slice(1),'2024-03-01'])).toThrow();
});
