/** Local research calculations. All monetary inputs use one currency and scale. */
export interface DcfInput {
  cashFlow:number; growth:number; discount:number; terminalGrowth:number;
  years:number; cash:number; debt:number; shares:number;
}
export function discountedCashFlow(a:DcfInput){
  if(!Object.values(a).every(Number.isFinite)||a.cashFlow<=0||a.cashFlow>1e12||
     a.cash<0||a.cash>1e12||a.debt<0||a.debt>1e12||a.shares<1||a.shares>1e12||
     a.growth<-.9||a.growth>1||a.discount<=0||a.discount>.5||
     a.terminalGrowth<-.1||a.terminalGrowth>.1||a.discount-a.terminalGrowth<.005||
     !Number.isInteger(a.years)||a.years<1||a.years>20)
    throw new Error('Check ranges: positive cash flow and shares, nonnegative cash/debt, 1–20 years, discount rate at least 0.5 percentage points above terminal growth.');
  const forecast=Array.from({length:a.years},(_,i)=>{
    const year=i+1;const cashFlow=a.cashFlow*(1+a.growth)**year;
    return {year,cashFlow,presentValue:cashFlow/(1+a.discount)**year};
  });
  const presentForecast=forecast.reduce((s,r)=>s+r.presentValue,0);
  const terminalValue=forecast[forecast.length-1].cashFlow*(1+a.terminalGrowth)/(a.discount-a.terminalGrowth);
  const presentTerminal=terminalValue/(1+a.discount)**a.years;
  const enterpriseValue=presentForecast+presentTerminal;
  const equityValue=enterpriseValue+a.cash-a.debt;
  return {forecast,presentForecast,terminalValue,presentTerminal,enterpriseValue,equityValue,perShare:equityValue/a.shares,terminalShare:presentTerminal/enterpriseValue};
}
export interface StatementInput {
  revenue:number; grossProfit:number; operatingIncome:number; netIncome:number;
  operatingCashFlow:number; capex:number; assets:number; liabilities:number;
  equity:number; currentAssets:number; currentLiabilities:number;
}
export function statementRatios(a:StatementInput){
  if(!Object.values(a).every(n=>Number.isFinite(n)&&Math.abs(n)<=1e12)||
      a.revenue<=0||a.assets<=0||a.liabilities<0||a.currentAssets<0||
      a.currentLiabilities<0||a.capex<0||a.currentAssets>a.assets||a.currentLiabilities>a.liabilities||
      Math.abs(a.assets-a.liabilities-a.equity)>Math.max(1e-6,a.assets*1e-6))
    throw new Error('Use consistent statement amounts, positive revenue/assets, nonnegative liabilities/capex, and assets = liabilities + equity.');
  return {grossMargin:a.grossProfit/a.revenue,operatingMargin:a.operatingIncome/a.revenue,
    netMargin:a.netIncome/a.revenue,freeCashFlow:a.operatingCashFlow-a.capex,
    freeCashFlowMargin:(a.operatingCashFlow-a.capex)/a.revenue,
    returnOnEndingAssets:a.netIncome/a.assets,returnOnEndingEquity:a.equity>0?a.netIncome/a.equity:null,
    currentRatio:a.currentLiabilities>0?a.currentAssets/a.currentLiabilities:null,
    liabilitiesToEquity:a.equity>0?a.liabilities/a.equity:null};
}
