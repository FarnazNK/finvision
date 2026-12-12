import { parsePriceCsv, parseWeights, parsePerformanceCsv, parseBenchmarkCsv, parseHistoricalFx } from './workbenchInput';

const history = ['date,AAA,BBB', ...Array.from({length:30}, (_,i) =>
  new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10)+','+(100+i)+','+(200+i))].join('\n');

test('parses aligned historical prices with explicit dates', () => {
  const result = parsePriceCsv(history);
  expect(result.dates).toHaveLength(30);
  expect(result.prices.AAA[29]).toBe(129);
  expect(result.prices.BBB[0]).toBe(200);
});
test.each([
  history.replace('2024-01-02','2024-01-01'),
  history.replace('2024-01-02','2024-02-30'),
  history.replace('101,201','101,'),
  history.replace('101,201','-101,201'),
  history.replace('AAA,BBB','AAA,AAA'),
  history.replace('101,201','Infinity,201'),
])('rejects invalid history', input => expect(() => parsePriceCsv(input)).toThrow());
test('validates explicit and equal portfolio weights', () => {
  expect(parseWeights('60,40',['AAA','BBB'])).toEqual({AAA:.6,BBB:.4});
  expect(parseWeights('',['AAA','BBB'])).toEqual({AAA:.5,BBB:.5});
  expect(() => parseWeights('60,30',['AAA','BBB'])).toThrow();
  expect(() => parseWeights('120,-20',['AAA','BBB'])).toThrow();
});
test('parses actual dated valuations and external flows', () => {
  expect(parsePerformanceCsv('date,value,flow\n2024-01-01,100,0\n2024-02-01,130,20')).toEqual({
    dates:['2024-01-01','2024-02-01'], values:[100,130], flows:[0,20],
  });
  expect(() => parsePerformanceCsv('date,value,flow\n2024-01-01,100,1\n2024-02-01,130,20')).toThrow();
});

test('benchmark requires exact dates and one price column',()=>{
  const csv=history.split('\n').map((row,i)=>i===0?'date,INDEX':row.split(',').slice(0,2).join(',')).join('\n');
  const dates=parsePriceCsv(history).dates;
  expect(parseBenchmarkCsv(csv,dates)).toEqual({symbol:'INDEX',prices:Array.from({length:30},(_,i)=>100+i)});
  expect(()=>parseBenchmarkCsv(history,dates)).toThrow();
  expect(()=>parseBenchmarkCsv(csv,dates.slice(1))).toThrow();
  expect(()=>parseBenchmarkCsv(csv,[...dates.slice(0,-1),'2024-01-31'])).toThrow();
});

test('mixed-currency FX history requires exact dates and currency coverage',()=>{
  const h=parsePriceCsv(history);
  const rates=['date,USD',...h.dates.map(d=>d+',1.35')].join('\n');
  expect(parseHistoricalFx('USD,CAD',rates,h,'CAD')).toEqual({currencies:{AAA:'USD',BBB:'CAD'},fxHistory:{USD:Array(30).fill(1.35)}});
  expect(()=>parseHistoricalFx('USD,EUR',rates,h,'CAD')).toThrow();
  expect(()=>parseHistoricalFx('USD,CAD',rates.replace('2024-01-01','2023-12-31'),h,'CAD')).toThrow();
  expect(()=>parseHistoricalFx('USD,CAD',rates.replace('1.35','0'),h,'CAD')).toThrow();
  expect(()=>parseHistoricalFx('USD',rates,h,'CAD')).toThrow();
  expect(()=>parseHistoricalFx('CAD,CAD',rates,h,'CAD')).toThrow();
});
