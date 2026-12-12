import { publicFxSchema } from './schemas';

const valid = {
  series: 'FXUSDCAD', baseCurrency: 'USD', quoteCurrency: 'CAD',
  source: 'Bank of Canada', sourceUrl: 'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/',
  frequency: 'daily', dataMode: 'published', asOf: '2025-01-03',
  fetchedAt: '2025-01-04T00:00:00+00:00', ageDays: 1, freshness: 'recent',
  cacheHit: false, missingInFullFetch: 0,
  observations: [{ date: '2025-01-02', value: 1.4 }, { date: '2025-01-03', value: 1.45 }],
};

describe('public FX contract', () => {
  it('accepts published data', () => expect(publicFxSchema.safeParse(valid).success).toBe(true));
  it('rejects simulated data and nonpositive values', () => {
    expect(publicFxSchema.safeParse({ ...valid, dataMode: 'simulated' }).success).toBe(false);
    expect(publicFxSchema.safeParse({ ...valid, observations: [{ date: valid.asOf, value: 0 }] }).success).toBe(false);
  });
  it('rejects inconsistent metadata and duplicate dates', () => {
    expect(publicFxSchema.safeParse({ ...valid, baseCurrency: 'EUR' }).success).toBe(false);
    expect(publicFxSchema.safeParse({ ...valid, ageDays: 10 }).success).toBe(false);
    expect(publicFxSchema.safeParse({ ...valid, observations: [valid.observations[1], valid.observations[1]] }).success).toBe(false);
  });
});
