import { valuationInput } from './valuationInput';
const h='symbol,currency,quantity,price\nAAA,USD,2,100\nBBB,CAD,3,50';
test('builds bounded stateless valuation request with base units per currency',()=>{
  const r=valuationInput(h,'currency,rate\nUSD,1.35','CAD');
  expect(r.fxRates).toEqual({CAD:1,USD:1.35});expect(r.portfolio.holdings[0].quantity).toBe(2);
  expect(r.portfolio.transactions).toEqual([]);
});
test('rejects missing, duplicate, base override and invalid rates',()=>{
  for(const r of ['currency,rate','currency,rate\nUSD,0','currency,rate\nUSD,1\nUSD,2','currency,rate\nCAD,2\nUSD,1'])expect(()=>valuationInput(h,r,'CAD')).toThrow();
});
test('rejects invalid quantities and duplicate symbols',()=>{
  expect(()=>valuationInput(h.replace('2,100','-2,100'),'currency,rate\nUSD,1','CAD')).toThrow();
  expect(()=>valuationInput(h.replace('BBB','AAA'),'currency,rate\nUSD,1','CAD')).toThrow();
});
