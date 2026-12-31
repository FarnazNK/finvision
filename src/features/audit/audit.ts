/**
 * The audit trail: every run of "Ask the AI agent" and "Find a way out", every step in it,
 * and who approved or rejected the plan. It is kept where the workbook is kept, in this
 * browser. A shared store can implement AuditStore without changing any page.
 */
import { z } from 'zod';

const text = (max: number) => z.string().transform(value => value.slice(0, max));
const runSchema = z.object({
  id: z.string(),
  at: z.string(),
  by: z.enum(['ai', 'rules']),
  company: z.enum(['example', 'own']),
  question: text(200).optional(),
  steps: z.array(z.object({ text: text(300), result: text(400).optional(), good: z.boolean().optional() })).max(60),
  ended: text(400),
  answer: z.object({ text: text(1500), checked: z.boolean(), paper: text(200).optional(), quote: text(400).optional() }).optional(),
  plan: z.object({ text: text(300), costCents: z.number(), paper: text(200), quote: text(400) }).optional(),
  decision: z.object({ choice: z.enum(['approved', 'rejected']), by: text(80), at: z.string() }).optional(),
});
export type AuditRun = z.infer<typeof runSchema>;
export type Decision = NonNullable<AuditRun['decision']>;

export interface AuditStore {
  /** Newest first. */
  list(): AuditRun[];
  /** Adds a run, or updates it while it is still going. False when it could not be saved. */
  save(run: AuditRun): boolean;
  /** A decision is written once and never changed. False when it was not recorded. */
  decide(id: string, decision: Decision): boolean;
  clear(): void;
}

export const KEEP = 500;
const KEY = 'finvision.audit.v1';

function write(runs: AuditRun[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(runs.slice(0, KEEP)));
    return true;
  } catch { return false; }
}

export const browserAudit: AuditStore = {
  list() {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      return Array.isArray(saved) ? saved.flatMap(item => { const run = runSchema.safeParse(item); return run.success ? [run.data] : []; }) : [];
    } catch { return []; }
  },
  save(run) {
    const runs = this.list();
    const old = runs.find(item => item.id === run.id);
    if (old?.decision) return false;
    return write(old ? runs.map(item => item.id === run.id ? run : item) : [run, ...runs]);
  },
  decide(id, decision) {
    const runs = this.list();
    const run = runs.find(item => item.id === id);
    if (!run?.plan || run.decision || !decision.by.trim()) return false;
    return write(runs.map(item => item.id === id ? { ...item, decision } : item));
  },
  clear() { try { localStorage.removeItem(KEY); } catch { /* Storage is blocked, so nothing was saved. */ } },
};
