import { discountedCashFlow, statementRatios } from './companyMath';
const dcf={cashFlow:100,growth:0,discount:.1,terminalGrowth:0,years:5,cash:20,debt:50,shares:10};
test('constant cash-flow DCF reconciles to a perpetuity and equity bridge',()=>{
  const r=discountedCashFlow(dcf);
  expect(r.enterpriseValue).toBeCloseTo(1000,8);
  expect(r.equityValue).toBeCloseTo(970,8);
  expect(r.perShare).toBeCloseTo(97,8);
  expect(r.presentForecast+r.presentTerminal).toBeCloseTo(r.enterpriseValue);
});
test('rejects undefined terminal value, excessive horizon and nonfinite assumptions',()=>{
  expect(()=>discountedCashFlow({...dcf,terminalGrowth:.1})).toThrow();
  expect(()=>discountedCashFlow({...dcf,years:21})).toThrow();
  expect(()=>discountedCashFlow({...dcf,cashFlow:Infinity})).toThrow();
});
const statement={revenue:100,grossProfit:50,operatingIncome:20,netIncome:10,operatingCashFlow:18,capex:6,assets:200,liabilities:120,equity:80,currentAssets:60,currentLiabilities:30};
test('statement ratios preserve units and reconcile cash flow',()=>{
  const r=statementRatios(statement);
  expect(r.grossMargin).toBe(.5);expect(r.freeCashFlow).toBe(12);
  expect(r.currentRatio).toBe(2);expect(r.returnOnEndingEquity).toBe(.125);
  expect(r.liabilitiesToEquity).toBe(1.5);
});
test('undefined ratios are null; unbalanced statements rejected',()=>{
  expect(statementRatios({...statement,liabilities:200,equity:0,currentLiabilities:0}).currentRatio).toBeNull();
  expect(statementRatios({...statement,liabilities:200,equity:0}).returnOnEndingEquity).toBeNull();
  expect(()=>statementRatios({...statement,equity:81})).toThrow();
});
