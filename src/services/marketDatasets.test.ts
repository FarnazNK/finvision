// Vite's import.meta.env is unavailable in Jest's CommonJS runtime.
jest.mock('./apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));

import { datasetSchema, parseClosingPrices, normalizePublicValet, pipelineSchema, isDatasetAvailable, pipelineProviderRows } from './marketDatasets';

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


describe('optional market providers', () => {
  const basic = {
    archiveConfigured: false,
    bankOfCanada: { configuration: 'key_free' },
    sec: { configuration: 'contact_required' },
  };
  it('hides unavailable optional providers and SEC choices', () => {
    const pipeline = pipelineSchema.parse(basic);
    expect(pipelineProviderRows(pipeline).map(([name]) => name)).toEqual(['Bank of Canada', 'SEC filings']);
    for (const series of ['SEC_AAPL', 'SEC_MSFT', 'SEC_NVDA']) {
      expect(isDatasetAvailable(series)).toBe(false);
      expect(isDatasetAvailable(series, pipeline)).toBe(false);
    }
    expect(isDatasetAvailable('V39055', pipeline)).toBe(true);
  });
  it('shows optional providers only when configured, including legacy status responses', () => {
    const legacy = pipelineSchema.parse({ ...basic, finnhub: { configuration: 'key_required' },
      equities: { configuration: 'operator_import_required' } });
    expect(pipelineProviderRows(legacy)).toEqual(pipelineProviderRows(pipelineSchema.parse(basic)));
    const enabled = pipelineSchema.parse({ ...basic, sec: { configuration: 'configured' },
      finnhub: { configuration: 'configured' }, equities: { configuration: 'configured' } });
    expect(isDatasetAvailable('SEC_AAPL', enabled)).toBe(true);
    expect(pipelineProviderRows(enabled).map(([name]) => name)).toContain('Finnhub');
    expect(pipelineProviderRows(enabled).map(([name]) => name)).toContain('Historical equities');
  });
});
