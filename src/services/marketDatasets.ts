import { z } from 'zod';
import { API_BASE_URL } from './apiConfig';
import { parseResponse } from './schemas';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timestamp = z.string().datetime({ offset: true });
export const datasetSchema = z.object({
  series: z.string(), label: z.string(),
  source: z.enum(['Bank of Canada', 'Statistics Canada', 'U.S. Treasury', 'SEC EDGAR']),
  sourceUrl: z.enum([
    'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/',
    'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010013901',
    'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve',
    'https://www.sec.gov/search-filings/edgar-application-programming-interfaces',
  ]),
  unit: z.string(), frequency: z.enum(['daily', 'annual']), fetchedAt: timestamp,
  missing: z.number().int().nonnegative(), asOf: date, ageDays: z.number().int().nonnegative(),
  freshness: z.enum(['recent', 'older_than_expected']),
  origin: z.enum(['archive', 'provider', 'archive_fallback', 'direct_public_provider']),
  lastAttempt: timestamp.nullable(), lastStatus: z.enum(['success', 'failed']).nullable(),
  observations: z.array(z.object({
    date, value: z.number().finite(), filed: date.optional(), accession: z.string().optional(),
  })).min(1).max(366),
}).superRefine((d, ctx) => {
  if (d.asOf !== d.observations[d.observations.length - 1]?.date ||
      d.observations.some((r, i) => i > 0 && r.date <= d.observations[i - 1].date) ||
      (d.frequency === 'annual' && (d.source !== 'SEC EDGAR' || d.unit !== 'USD' ||
        d.observations.some(r => r.value <= 0 || !r.filed || !r.accession || r.filed < r.date))) ||
      (d.frequency === 'daily' && d.source === 'SEC EDGAR') ||
      ((d.ageDays > (d.frequency === 'daily' ? 4 : 550)) !== (d.freshness === 'older_than_expected'))) {
    ctx.addIssue({ code: 'custom', message: 'Inconsistent dataset' });
  }
});
export type Dataset = z.infer<typeof datasetSchema>;
const healthSchema = z.object({
  archiveConfigured: z.boolean(),
  series: z.array(z.object({
    series: z.string(), label: z.string(), status: z.enum(['success', 'failed', 'not_recorded']),
    lastAttempt: timestamp.nullable(), asOf: date.nullable(), count: z.number().int().nonnegative(),
    missing: z.number().int().nonnegative().nullable(),
  })).max(12),
});
export type DataHealth = z.infer<typeof healthSchema>;

const providerConfiguration = z.object({ configuration: z.string() });
export const pipelineSchema = z.object({
  archiveConfigured: z.boolean(),
  bankOfCanada: providerConfiguration,
  sec: providerConfiguration,
  finnhub: providerConfiguration.optional(),
  equities: providerConfiguration.optional(),
});
export type PipelineStatus = z.infer<typeof pipelineSchema>;

export async function fetchPipelineStatus(signal: AbortSignal): Promise<PipelineStatus> {
  const path = '/api/markets/pipeline-status';
  const response = await fetch(API_BASE_URL + path, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Provider configuration unavailable');
  return parseResponse(pipelineSchema, await response.json(), path);
}

export function pipelineProviderRows(pipeline: PipelineStatus): [string, string][] {
  const rows: [string, string][] = [
    ['Bank of Canada', pipeline.bankOfCanada.configuration],
    ['SEC filings', pipeline.sec.configuration],
  ];
  if (pipeline.finnhub?.configuration === 'configured') rows.push(['Finnhub', 'configured']);
  if (pipeline.equities?.configuration === 'configured') rows.push(['Historical equities', 'configured']);
  return rows;
}

export async function fetchDataHealth(signal: AbortSignal): Promise<DataHealth> {
  const path = '/api/markets/data-health';
  const response = await fetch(API_BASE_URL + path, { signal });
  if (!response.ok) throw new Error('Data health unavailable');
  return parseResponse(healthSchema, await response.json(), path);
}
