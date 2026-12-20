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

export function isDatasetAvailable(series: string, pipeline?: PipelineStatus): boolean {
  return !series.startsWith('SEC_') || pipeline?.sec.configuration === 'configured';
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

const publicSeries = {
  FXUSDCAD: { label: 'USD/CAD', unit: 'CAD per USD' },
  FXEURCAD: { label: 'EUR/CAD', unit: 'CAD per EUR' },
  FXGBPCAD: { label: 'GBP/CAD', unit: 'CAD per GBP' },
} as const;
type PublicSeries = keyof typeof publicSeries;
function isPublicSeries(series: string): series is PublicSeries {
  return Object.prototype.hasOwnProperty.call(publicSeries, series);
}
const rawValet = z.object({
  observations: z.array(z.object({ d: date }).passthrough()).max(366),
});
const rawValue = z.object({ v: z.union([z.string(), z.number(), z.null()]) });
function marketDay(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Toronto', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value;
  return [get('year'), get('month'), get('day')].join('-');
}
function subtractDays(day: string, days: number): string {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0,10);
}
export function normalizePublicValet(series: PublicSeries, days: number, payload: unknown, now: Date): Dataset {
  if (![30,90,365].includes(days)) throw new Error('Unsupported range');
  const end = marketDay(now);
  const start = subtractDays(end, days-1);
  const seen = new Set<string>();
  const observations: {date:string;value:number}[] = [];
  let missing = 0;
  for (const row of rawValet.parse(payload).observations) {
    const day = row.d;
    const parsed = new Date(day + 'T00:00:00Z');
    if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0,10) !== day ||
        day < start || day > end || seen.has(day)) throw new Error('Invalid observation date');
    seen.add(day);
    const raw = rawValue.parse(row[series]).v;
    if (raw === null || raw === '') { missing++; continue; }
    if (typeof raw === 'string' && !/^[+-]?\d+(?:\.\d+)?$/.test(raw)) throw new Error('Invalid observation value');
    const value = Number(raw);
    if (!Number.isFinite(value) || (series.startsWith('FX') && value <= 0)) throw new Error('Invalid observation value');
    observations.push({date:day,value});
  }
  observations.sort((a,b)=>a.date.localeCompare(b.date));
  const asOf = observations[observations.length-1]?.date;
  if (!asOf) throw new Error('No published observations');
  const ageDays = (Date.parse(end+'T00:00:00Z')-Date.parse(asOf+'T00:00:00Z'))/86400000;
  return datasetSchema.parse({series,...publicSeries[series],source:'Bank of Canada',
    sourceUrl: 'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/',
    frequency:'daily',fetchedAt:now.toISOString(),missing,asOf,ageDays,
    freshness:ageDays>4?'older_than_expected':'recent',origin:'direct_public_provider',
    lastAttempt:null,lastStatus:null,observations});
}

async function boundedFetch(url: string, signal: AbortSignal, timeout: number): Promise<Response> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort, {once:true});
  const timer = setTimeout(abort, timeout);
  try {
    const response = await fetch(url, {signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    // Read under the timeout, not after releasing the abort listener.
    const body = await response.text();
    if (body.length > 512000) throw new Error('Dataset response too large');
    return new Response(body, {status:response.status,headers:response.headers});
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
async function fetchFromFinVision(series: string, days: number, signal: AbortSignal): Promise<Dataset> {
  const path = '/api/markets/dataset';
  const response = await boundedFetch(API_BASE_URL + path + '?series=' + encodeURIComponent(series) + '&days=' + days, signal, 10000);
  if (!response.ok) throw new Error('Dataset unavailable');
  const data = parseResponse(datasetSchema, await response.json(), path);
  if (data.series !== series) throw new Error('Unexpected dataset');
  return data;
}

export async function fetchDataset(series: string, days: number, signal: AbortSignal): Promise<Dataset> {
  let archived: Dataset | undefined;
  try {
    const data = await fetchFromFinVision(series, days, signal);
    if (!isPublicSeries(series) || data.freshness === 'recent' && data.origin !== 'archive_fallback') return data;
    archived = data;
  } catch (error) {
    if (signal.aborted || !isPublicSeries(series) || ![30,90,365].includes(days)) throw error;
  }
  if (!isPublicSeries(series) || signal.aborted) throw new Error('Dataset unavailable');
  // Only fixed public series and calendar dates are sent. Never send portfolio data or credentials.
  const now = new Date();
  const end = marketDay(now);
  const url = 'https://www.bankofcanada.ca/valet/observations/' + series + '/json?start_date=' +
    subtractDays(end, days-1) + '&end_date=' + end;
  try {
    const response = await boundedFetch(url, signal, 8000);
    if (!response.ok) throw new Error('Published data unavailable');
    return normalizePublicValet(series, days, await response.json(), now);
  } catch (error) {
    if (!signal.aborted && archived) return archived;
    throw error;
  }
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
