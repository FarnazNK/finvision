import { hypotheticalPortfolioSchema, savedHypotheticalPortfoliosSchema } from './persistedSchema';
const sample = {id:'sample',name:'Sample',symbols:['AAPL','BND'],weights:[60,40],capital:100000,period:252,rebalance:63,cost:10};
test('validates only bounded hypothetical models',()=>{
  expect(hypotheticalPortfolioSchema.safeParse(sample).success).toBe(true);
  for (const patch of [{weights:[60,30]}, {weights:[110,-10]}, {symbols:['AAPL','AAPL']}, {symbols:['AAPL','UNKNOWN']}, {capital:Infinity}, {period:10000}]) {
    expect(hypotheticalPortfolioSchema.safeParse({...sample,...patch}).success).toBe(false);
  }
  expect(savedHypotheticalPortfoliosSchema.safeParse([sample,sample]).success).toBe(false);
  expect(savedHypotheticalPortfoliosSchema.safeParse(Array.from({length:21},(_,i)=>({...sample,id:String(i)}))).success).toBe(false);
});
