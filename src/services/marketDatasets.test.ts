// Vite's import.meta.env is unavailable in Jest's CommonJS runtime.
jest.mock('./apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));

import { datasetSchema, pipelineSchema, pipelineProviderRows } from './marketDatasets';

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


describe('optional market providers', () => {
  const basic = {
    archiveConfigured: false,
    bankOfCanada: { configuration: 'key_free' },
    sec: { configuration: 'contact_required' },
  };
  it('hides unavailable optional providers and SEC choices', () => {
    const pipeline = pipelineSchema.parse(basic);
    expect(pipelineProviderRows(pipeline).map(([name]) => name)).toEqual(['Bank of Canada', 'SEC filings']);
  });
  it('shows optional providers only when configured, including legacy status responses', () => {
    const legacy = pipelineSchema.parse({ ...basic, finnhub: { configuration: 'key_required' },
      equities: { configuration: 'operator_import_required' } });
    expect(pipelineProviderRows(legacy)).toEqual(pipelineProviderRows(pipelineSchema.parse(basic)));
    const enabled = pipelineSchema.parse({ ...basic, sec: { configuration: 'configured' },
      finnhub: { configuration: 'configured' }, equities: { configuration: 'configured' } });
    expect(pipelineProviderRows(enabled).map(([name]) => name)).toContain('Finnhub');
    expect(pipelineProviderRows(enabled).map(([name]) => name)).toContain('Historical equities');
  });
});
