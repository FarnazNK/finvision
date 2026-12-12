/** Deliberately narrow CSV format: unquoted ISO dates and decimal numbers. */
export interface HistoryInput {
  dates: string[];
  prices: Record<string, number[]>;
}
function rows(text: string): string[][] {
  if (text.length > 1_000_000) throw new Error('CSV must be at most 1 MB.');
  return text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(line => line.split(',').map(cell => cell.trim()));
}
function number(cell: string, positive = false): number {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(cell)) throw new Error('Every numeric cell must contain a decimal number.');
  const value = Number(cell);
  if (!Number.isFinite(value) || (positive && value <= 0)) throw new Error('Expected finite numbers and strictly positive prices or values.');
  return value;
}
function datesFor(data: string[][], width: number): string[] {
  let previous = '';
  return data.map(row => {
    if (row.length !== width) throw new Error('Every row must match the header; missing values are not filled.');
    const date = row[0];
    const stamp = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(stamp) ||
        new Date(stamp).toISOString().slice(0, 10) !== date || date <= previous)
      throw new Error('Use valid, unique YYYY-MM-DD dates in ascending order.');
    previous = date;
    return date;
  });
}
export function parsePriceCsv(text: string): HistoryInput {
  const [header, ...data] = rows(text);
  const symbols = header.slice(1).map(s => s.toUpperCase());
  if (header[0].toLowerCase() !== 'date' || symbols.length < 1 || symbols.length > 20 ||
      symbols.some(s => !/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(s)) || new Set(symbols).size !== symbols.length)
    throw new Error('Header must be date followed by 1–20 distinct ticker symbols.');
  if (data.length < 30 || data.length > 2520) throw new Error('Use 30–2520 aligned observations.');
  const dates = datesFor(data, header.length);
  return { dates, prices: Object.fromEntries(symbols.map((s, i) => [s, data.map(row => number(row[i+1], true))])) };
}
export function parseWeights(text: string, symbols: string[]): Record<string, number> {
  const values = text.trim() ? text.split(',').map(cell => number(cell.trim())) : symbols.map(() => 100 / symbols.length);
  if (values.length !== symbols.length || values.some(v => v < 0) ||
      Math.abs(values.reduce((a,b) => a+b, 0)-100) > 1e-6) throw new Error('Provide one nonnegative percentage per symbol, summing to 100.');
  return Object.fromEntries(symbols.map((s,i) => [s, values[i]/100]));
}
export function parsePerformanceCsv(text: string) {
  const [header, ...data] = rows(text);
  if (header.join(',').toLowerCase() !== 'date,value,flow' || data.length < 2 || data.length > 2520)
    throw new Error('Use date,value,flow and 2–2520 observations.');
  const dates = datesFor(data, 3);
  const values = data.map(row => number(row[1], true));
  const flows = data.map(row => number(row[2]));
  if (flows[0] !== 0) throw new Error('First flow must be zero.');
  if (values.some((v,i) => i > 0 && v - flows[i] < 0)) throw new Error('Pre-flow valuation cannot be negative.');
  return { dates, values, flows };
}

/** A benchmark is already in the portfolio base currency; no date interpolation. */
export function parseBenchmarkCsv(text:string,dates:string[]) {
  const history=parsePriceCsv(text);
  const symbols=Object.keys(history.prices);
  if(symbols.length!==1||history.dates.length!==dates.length||history.dates.some((d,i)=>d!==dates[i]))
    throw new Error('Benchmark must contain one price column and exactly the same dates as the portfolio.');
  return {symbol:symbols[0],prices:history.prices[symbols[0]]};
}

/** Signed decimal factor returns, dated at the end of each portfolio return period. */
export function parseFactorCsv(text:string,dates:string[]){
  const [header,...data]=rows(text);
  const names=header.slice(1).map(s=>s.toUpperCase());
  if(header[0].toLowerCase()!=='date'||names.length<1||names.length>5||
     names.some(s=>! /^[A-Z][A-Z0-9.-]{0,19}$/.test(s))||new Set(names).size!==names.length||
     data.length!==dates.length||data.length<29||data.length>2519)
    throw new Error('Use date and 1–5 distinct factor columns, one row per portfolio return date.');
  const aligned=datesFor(data,header.length);
  if(aligned.some((d,i)=>d!==dates[i]))throw new Error('Factor dates must match every portfolio return end date exactly.');
  const factors=Object.fromEntries(names.map((s,i)=>[s,data.map(row=>number(row[i+1]))]));
  if(Object.values(factors).some(series=>series.some(v=>Math.abs(v)>5)))throw new Error('Factor returns must be decimal fractions between -5 and 5.');
  return factors;
}

/** Exact-date FX history, units of base currency per one unit of foreign currency. */
export function parseHistoricalFx(currencyText:string,rateCsv:string,history:HistoryInput,base:string){
  const symbols=Object.keys(history.prices);
  const codes=currencyText.split(',').map(s=>s.trim().toUpperCase());
  const supported=['USD','CAD','EUR','GBP'];
  if(!supported.includes(base)||codes.length!==symbols.length||codes.some(c=>!supported.includes(c)))
    throw new Error('Enter one supported currency code per asset, in price column order.');
  const required=[...new Set(codes.filter(c=>c!==base))];
  const currencies=Object.fromEntries(symbols.map((s,i)=>[s,codes[i]]));
  if(required.length===0){
    if(rateCsv.trim())throw new Error('No foreign FX rates are needed for these currencies.');
    return {currencies,fxHistory:{} as Record<string,number[]>};
  }
  const fx=parsePriceCsv(rateCsv);
  if(fx.dates.length!==history.dates.length||fx.dates.some((d,i)=>d!==history.dates[i])||
     Object.keys(fx.prices).length!==required.length||required.some(c=>!Object.prototype.hasOwnProperty.call(fx.prices,c)))
    throw new Error('FX CSV must contain exactly the required foreign currency columns and match all price dates.');
  for(const symbol of symbols){
    const c=currencies[symbol];
    if(c!==base&&history.prices[symbol].some((v,i)=>!Number.isFinite(v*fx.prices[c][i])||v*fx.prices[c][i]<=0))
      throw new Error('Converted prices must be finite and positive.');
  }
  return {currencies,fxHistory:fx.prices};
}
