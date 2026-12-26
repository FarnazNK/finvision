/**
 * Runtime contracts for data crossing the network boundary.
 *
 * TypeScript types disappear at runtime, so a backend change or a bad proxy
 * response would otherwise flow straight into the store and the UI. Every API
 * response is parsed through one of these Zod schemas first; the exported
 * types are inferred from the schemas so the two can never drift apart.
 */
import { z } from 'zod';

/**
 * `metric` names a tool the assistant called. `figure` ties one number in the
 * answer (`text`, exactly as written) to the tool output it came from: `ref` is
 * the tool (or `portfolio_snapshot`), `path` the field and `value` the raw value.
 */
export const citationSchema = z.object({
  kind: z.enum(['holding', 'transaction', 'metric', 'document', 'figure']),
  ref: z.string(),
  text: z.string().nullish(),
  path: z.string().nullish(),
  value: z.number().nullish(),
});
export type Citation = z.infer<typeof citationSchema>;

export const insightsResponseSchema = z.object({
  answer: z.string(),
  citations: z.array(citationSchema),
  model: z.string(),
  /** Set when a code-level guardrail shaped the answer, e.g. "refused:advice". */
  guardrail: z.string().nullish(),
  /** What each agent did, in order. Written by the backend, not the model. */
  steps: z.array(z.object({ agent: z.string(), did: z.string() })).max(10).optional(),
  execution: z.object({route:z.enum(['portfolio','published_market','account']),durationMs:z.number().finite().nonnegative(),outcome:z.string()}).nullish(),
});
export type InsightsResponse = z.infer<typeof insightsResponseSchema>;

export const marketQuoteSchema = z.object({
  symbol: z.string().min(1),
  current: z.number().finite(),
  change: z.number().finite(),
  changePercent: z.number().finite(),
  high: z.number().finite(),
  low: z.number().finite(),
  open: z.number().finite(),
  previousClose: z.number().finite(),
  timestamp: z.number().int().nonnegative(),
});
export type MarketQuote = z.infer<typeof marketQuoteSchema>;

/** Raised when a response does not match its contract. */
export class ContractError extends Error {
  constructor(endpoint: string, issues: z.ZodIssue[]) {
    const where = issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    super(`Unexpected response from ${endpoint}: ${where}`);
    this.name = 'ContractError';
  }
}

/** Parse an API payload, throwing a readable ContractError on mismatch. */
export function parseResponse<T>(schema: z.ZodType<T>, data: unknown, endpoint: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ContractError(endpoint, result.error.issues);
  }
  return result.data;
}


export const publicFxSchema = z.object({
  series: z.enum(['FXUSDCAD', 'FXEURCAD', 'FXGBPCAD']),
  baseCurrency: z.enum(['USD', 'EUR', 'GBP']),
  quoteCurrency: z.literal('CAD'),
  source: z.literal('Bank of Canada'),
  sourceUrl: z.literal('https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/'),
  frequency: z.literal('daily'),
  dataMode: z.literal('published'),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fetchedAt: z.string().datetime({ offset: true }),
  ageDays: z.number().int().nonnegative(),
  freshness: z.enum(['recent', 'older_than_4_days']),
  cacheHit: z.boolean(),
  missingInFullFetch: z.number().int().nonnegative(),
  observations: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    value: z.number().finite().positive(),
  })).min(1).max(366),
}).superRefine((data, ctx) => {
  if (data.series !== 'FX' + data.baseCurrency + 'CAD' ||
      data.asOf !== data.observations[data.observations.length - 1]?.date ||
      data.observations.some((row, i) => i > 0 && row.date <= data.observations[i - 1].date) ||
      (data.ageDays > 4) !== (data.freshness === 'older_than_4_days')) {
    ctx.addIssue({ code: 'custom', message: 'Inconsistent FX provenance or observations' });
  }
});
export type PublicFxHistory = z.infer<typeof publicFxSchema>;
export type PublicFxSeries = PublicFxHistory['series'];
