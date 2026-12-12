// Vite's import.meta.env is unavailable in Jest's CommonJS runtime.
jest.mock('./apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));

import { datasetSchema, parseClosingPrices } from './marketDatasets';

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
    series: 'V39055', label: '10-year yield', source: 'Bank of Canada',
    sourceUrl: 'https://www.bankofcanada.ca/rates/interest-rates/canadian-bonds/',
    unit: '%', frequency: 'daily', fetchedAt: '2025-01-04T00:00:00Z',
    missing: 0, asOf: '2025-01-03', ageDays: 1, freshness: 'recent', origin: 'provider',
    lastAttempt: null, lastStatus: null, observations: [{ date: '2025-01-03', value: -0.1 }],
  };
  expect(datasetSchema.safeParse(dataset).success).toBe(true);
  expect(datasetSchema.safeParse({ ...dataset, asOf: '2025-01-01' }).success).toBe(false);
});
