import { z } from 'zod';
import { API_BASE_URL } from './apiConfig';
import { parseResponse } from './schemas';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timestamp = z.string().datetime({ offset: true });
export const datasetSchema = z.object({
  series: z.string(), label: z.string(),
  source: z.enum(['Bank of Canada', 'SEC EDGAR']),
  sourceUrl: z.enum([
    'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/',
    'https://www.bankofcanada.ca/rates/interest-rates/canadian-bonds/',
    'https://www.sec.gov/search-filings/edgar-application-programming-interfaces',
  ]),
  unit: z.string(), frequency: z.enum(['daily', 'annual']), fetchedAt: timestamp,
  missing: z.number().int().nonnegative(), asOf: date, ageDays: z.number().int().nonnegative(),
  freshness: z.enum(['recent', 'older_than_expected']),
  origin: z.enum(['archive', 'provider', 'archive_fallback']),
  lastAttempt: timestamp.nullable(), lastStatus: z.enum(['success', 'failed']).nullable(),
  observations: z.array(z.object({
    date, value: z.number().finite(), filed: date.optional(), accession: z.string().optional(),
  })).min(1).max(366),
}).superRefine((d, ctx) => {
  if (d.asOf !== d.observations[d.observations.length - 1]?.date ||
      d.observations.some((r, i) => i > 0 && r.date <= d.observations[i - 1].date) ||
      (d.frequency === 'annual' && (d.source !== 'SEC EDGAR' || d.unit !== 'USD' ||
        d.observations.some(r => r.value <= 0 || !r.filed || !r.accession || r.filed < r.date))) ||
      (d.frequency === 'daily' && d.source !== 'Bank of Canada') ||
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
  })).max(9),
});
export type DataHealth = z.infer<typeof healthSchema>;

export async function fetchDataset(series: string, days: number, signal: AbortSignal): Promise<Dataset> {
  const path = '/api/markets/dataset';
  const response = await fetch(API_BASE_URL + path + '?series=' + encodeURIComponent(series) + '&days=' + days, { signal });
  if (!response.ok) throw new Error('Dataset unavailable');
  const data = parseResponse(datasetSchema, await response.json(), path);
  if (data.series !== series) throw new Error('Unexpected dataset');
  return data;
}

export async function fetchDataHealth(signal: AbortSignal): Promise<DataHealth> {
  const path = '/api/markets/data-health';
  const response = await fetch(API_BASE_URL + path, { signal });
  if (!response.ok) throw new Error('Data health unavailable');
  return parseResponse(healthSchema, await response.json(), path);
}

export function parseClosingPrices(text: string): { date: string; value: number }[] {
  if (text.length > 524288) throw new Error('File exceeds 512 KiB');
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  if (lines[0]?.trim().toLowerCase() !== 'date,close' || lines.length < 2 || lines.length > 5001) {
    throw new Error('Use date,close with 1–5,000 rows');
  }
  const seen = new Set<string>();
  return lines.slice(1).map(line => {
    const parts = line.split(',').map(x => x.trim());
    const [day, raw] = parts;
    if (parts.length !== 2 || !day || !raw || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !/^\d+(?:\.\d+)?$/.test(raw) || seen.has(day)) throw new Error('Invalid or duplicate row');
    const dateValue = new Date(day + 'T00:00:00Z');
    if (!Number.isFinite(dateValue.valueOf()) || dateValue.toISOString().slice(0, 10) !== day ||
        day > new Date().toISOString().slice(0, 10)) throw new Error('Invalid or future date');
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) throw new Error('Invalid closing price');
    seen.add(day);
    return { date: day, value };
  }).sort((a, b) => a.date.localeCompare(b.date));
}
