/**
 * Validation for state restored from localStorage.
 *
 * localStorage is untrusted input: another script on the origin, a browser
 * extension, an old app version or plain corruption can put anything there.
 * Each saved slice is checked against these schemas (with size limits) before
 * it reaches the store; a slice that fails falls back to its defaults.
 */
import { z } from 'zod';
import type { AppData } from '@/app/store';

const uiStateSchema = z.object({
  themeMode: z.enum(['light', 'dark', 'system']),
  sidebarCollapsed: z.boolean(),
});

const SCHEMAS = {
  ui: uiStateSchema,
} as const;

/** Keep only the saved slices that pass validation. */
export function validatePersisted(parsed: unknown): Partial<AppData> {
  if (!parsed || typeof parsed !== 'object') return {};
  const raw = parsed as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(SCHEMAS)) {
    const result = schema.safeParse(raw[key]);
    if (result.success) out[key] = result.data;
  }
  return out as Partial<AppData>;
}


// Only fixed synthetic symbols; account and imported data are never saved here.
export const hypotheticalPortfolioSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(80),
  symbols: z.array(z.enum(['AAPL','MSFT','VTI','VXUS','BND','GLD'])).min(2).max(6),
  weights: z.array(z.number().min(0).max(100)).min(2).max(6),
  capital: z.number().positive().max(1e9),
  period: z.union([z.literal(126),z.literal(252)]),
  rebalance: z.union([z.literal(21),z.literal(63)]),
  cost: z.number().min(0).max(500),
}).refine(m => new Set(m.symbols).size === m.symbols.length && m.weights.length === m.symbols.length && Math.abs(m.weights.reduce((a,b)=>a+b,0)-100)<1e-6, 'Invalid allocation');
export type HypotheticalPortfolio = z.infer<typeof hypotheticalPortfolioSchema>;
export const savedHypotheticalPortfoliosSchema = z.array(hypotheticalPortfolioSchema).max(20).refine(items=>new Set(items.map(i=>i.id)).size===items.length,'Duplicate model IDs');
