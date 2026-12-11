import { stressPortfolio, simulateTerminal } from './scenarios';

test('weighted shock reconciles position and portfolio changes',()=>{
  const r=stressPortfolio(100000,{AAA:.4,BBB:.6},{AAA:-.2,BBB:0});
  expect(r.change).toBeCloseTo(-8000);expect(r.return).toBeCloseTo(-.08);expect(r.endingValue).toBeCloseTo(92000);
});
test('stress refuses incomplete or impossible assumptions',()=>{
  expect(()=>stressPortfolio(100,{AAA:1},{})).toThrow();
  expect(()=>stressPortfolio(1e308,{AAA:1},{AAA:5})).toThrow();
  expect(()=>stressPortfolio(100,{AAA:1},{AAA:-1.1})).toThrow();
  expect(()=>stressPortfolio(100,{AAA:.5},{AAA:0})).toThrow();
});
test('zero volatility matches analytical terminal value',()=>{
  const r=simulateTerminal(100,.05,0,2,1000,42);
  expect(r.median).toBeCloseTo(100*Math.exp(.1),10);
  expect(r.p05).toBeCloseTo(r.p95,10);
  expect(r.histogram.reduce((s,b)=>s+b.count,0)).toBe(1000);
});
test('seeded simulation is reproducible and bounded',()=>{
  const r=simulateTerminal(100,.06,.2,1,10000,42);
  expect(r).toEqual(simulateTerminal(100,.06,.2,1,10000,42));
  expect(r.mean).toBeCloseTo(100*Math.exp(.06),0);
  expect(r.p05).toBeLessThan(r.median);expect(r.p95).toBeGreaterThan(r.median);
  expect(r.lossProbability).toBeGreaterThan(0);expect(r.lossProbability).toBeLessThan(1);
  expect(()=>simulateTerminal(100,.06,.2,1,10001,42)).toThrow();
});
