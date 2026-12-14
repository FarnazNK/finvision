// Vite's import.meta.env is unavailable in Jest's CommonJS runtime.
jest.mock('./apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));

import { datasetSchema, parseClosingPrices, normalizePublicValet } from './marketDatasets';

describe('local historical prices', () => {
  it('sorts valid prices', () => expect(parseClosingPrices('date,close\n2025-01-03,2\n2025-01-02,1.5')).toEqual([
    { date: '2025-01-02', value: 1.5 }, { date: '2025-01-03', value: 2 },
  ]));
  it.each(['date,close\n2025-02-30,2', 'date,close\n2025-01-01,0', 'date,close\n2025-01-01,1\n2025-01-01,2', 'date,close\n2025-01-01,Infinity', 'date,close\n2099-01-01,3'])('rejects invalid input', input => {
    expect(() => parseClosingPrices(input)).toThrow();
  });
});

it('validates provenance and permits negative government yields', () => {
  const dataset = {
    series: 'V39055', label: '10-year yield', source: 'Statistics Canada',
    sourceUrl: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010013901',
    unit: '%', frequency: 'daily', fetchedAt: '2025-01-04T00:00:00Z',
    missing: 0, asOf: '2025-01-03', ageDays: 1, freshness: 'recent', origin: 'provider',
    lastAttempt: null, lastStatus: null, observations: [{ date: '2025-01-03', value: -0.1 }],
  };
  expect(datasetSchema.safeParse(dataset).success).toBe(true);
  expect(datasetSchema.safeParse({ ...dataset, ageDays: 5 }).success).toBe(true);
  expect(datasetSchema.safeParse({ ...dataset, ageDays: 7 }).success).toBe(false);
  expect(datasetSchema.safeParse({ ...dataset, ageDays: 7, freshness: 'older_than_expected' }).success).toBe(true);
  expect(datasetSchema.safeParse({ ...dataset, ageDays: 5, source: 'U.S. Treasury', series: 'UST10Y',
    sourceUrl: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve' }).success).toBe(false);
  expect(datasetSchema.safeParse({ ...dataset, asOf: '2025-01-01' }).success).toBe(false);
  expect(datasetSchema.safeParse({ ...dataset, series: 'UST10Y', source: 'U.S. Treasury',
    sourceUrl: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve' }).success).toBe(true);
  expect(datasetSchema.safeParse({ ...dataset, source: 'SEC EDGAR' }).success).toBe(false);
});

describe('direct official data fallback', () => {
  const now = new Date('2025-01-04T12:00:00Z');
  const row = (d: string, v: unknown) => ({d, FXUSDCAD:{v}});
  it('validates source, date and actual observed values', () => {
    const result = normalizePublicValet('FXUSDCAD',30,{observations:[row('2025-01-03','1.40'),row('2025-01-02','1.41'),row('2025-01-01',null)]},now);
    expect(result.origin).toBe('direct_public_provider');
    expect(result.asOf).toBe('2025-01-03');
    expect(result.ageDays).toBe(1);
    expect(result.missing).toBe(1);
    expect(result.observations).toEqual([{date:'2025-01-02',value:1.41},{date:'2025-01-03',value:1.4}]);
  });
  it.each([0, -1, 'Infinity', 'NaN', true, ' ', '0x10'])('rejects malformed FX value %s', v => {
    expect(()=>normalizePublicValet('FXUSDCAD',30,{observations:[row('2025-01-03',v)]},now)).toThrow();
  });
  it('rejects duplicates and future dates',()=>{
    expect(()=>normalizePublicValet('FXUSDCAD',30,{observations:[row('2025-01-03',1),row('2025-01-03',1)]},now)).toThrow();
    expect(()=>normalizePublicValet('FXUSDCAD',30,{observations:[row('2025-01-05',1)]},now)).toThrow();
  });
  it('labels an older observation rather than calling it current',()=>{
    expect(normalizePublicValet('FXUSDCAD',30,{observations:[row('2024-12-20',1.4)]},now).freshness).toBe('older_than_expected');
  });
});
