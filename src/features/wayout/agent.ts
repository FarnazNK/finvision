/** Runs "Find a way out" on the example company: the AI picks a step, this code carries it out. */
import { z } from 'zod';
import { API_BASE_URL } from '@/services/apiConfig';
import { best, checkPlan, type Accepted, type Facts, type Outcome } from './plan';

const MAX_STEPS = 10;
const nextSchema = z.object({
  next: z.discriminatedUnion('tool', [
    z.object({ tool: z.literal('list_items') }),
    z.object({ tool: z.literal('search_documents'), query: z.string().max(60) }),
    z.object({ tool: z.literal('read_document'), document: z.string() }),
    z.object({ tool: z.literal('test_plan'), item: z.string(), action: z.enum(['delay', 'early']), days: z.number().int(), document: z.string(), quote: z.string().max(400) }),
    z.object({ tool: z.literal('finish') }),
  ]).nullable(),
  reason: z.enum(['ai_off', 'limit', 'ai_error']).nullable(),
});
export type StopReason = 'ai_off' | 'limit' | 'ai_error';
export interface Trail { text: string; result?: string; good?: boolean }

export const OUTCOME_TEXT: Record<Outcome, string> = {
  covered: 'Accepted: every bill is covered.',
  still_short: 'Rejected: a bill would still be short.',
  wrong_item: 'Rejected: that paper does not belong to that bill or payment.',
  not_read: 'Rejected: it had not read that paper yet.',
  newer_unread: 'Rejected: a newer signed paper exists and was not read yet.',
  replaced: 'Rejected: a newer signed paper replaces this one.',
  quote_not_found: 'Rejected: the quote is not in the paper word for word.',
  not_allowed: 'Rejected: the paper refuses this change.',
  wrong_term: 'Rejected: the quote does not allow paying later or earlier by a number of days.',
  too_many_days: 'Rejected: that is more days than the paper allows.',
  fee_missing: 'Rejected: the paper mentions a percentage that was left out.',
  fee_unclear: 'Rejected: the fee is not a percentage, so it could not be checked.',
  outside_period: 'Rejected: the new date is outside the period being checked.',
};

/** Example entry ids are the server's item keys. A repeating entry adds "@date". */
const keyOf = (id: string) => id.split('@')[0];

export async function runAgent(facts: Facts, shortId: string, onStep: (trail: Trail[]) => void, signal: AbortSignal) {
  const trail: Trail[] = [];
  const taken: object[] = [];
  const read = new Set<string>();
  const accepted: Accepted[] = [];
  const show = (step: Trail) => { trail.push(step); onStep([...trail]); };
  const open = [...new Set(facts.entries.map(entry => keyOf(entry.id)))];
  let stopped: StopReason | undefined;
  while (taken.length < MAX_STEPS - 1) {
    let step: z.infer<typeof nextSchema>;
    try {
      const response = await fetch(API_BASE_URL + '/api/insights/way-out', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({ short: keyOf(shortId), open, steps: taken }),
      });
      if (response.status === 429) { stopped = 'limit'; break; }
      if (!response.ok) throw new Error();
      step = nextSchema.parse(await response.json());
    } catch (err) {
      if (signal.aborted) throw err;
      stopped = 'ai_error';
      break;
    }
    const { next } = step;
    if (!next) { stopped = step.reason ?? 'ai_error'; break; }
    if (next.tool === 'finish') break;
    const paper = 'document' in next ? facts.documents.find(item => item.id === next.document) : undefined;
    if (next.tool === 'list_items') show({ text: 'Looked at your bills and customer payments' });
    else if (next.tool === 'search_documents') show({ text: `Searched the papers for “${next.query}”` });
    else if (next.tool === 'read_document') {
      if (!paper) { stopped = 'ai_error'; break; }
      read.add(paper.id);
      show({ text: `Read “${paper.title}” (${paper.company})` });
    } else {
      // On a repeating entry, the plan is about its next date.
      const entry = facts.entries.find(item => keyOf(item.id) === next.item);
      const { outcome, accepted: plan } = checkPlan({ entryId: entry?.id ?? '', action: next.action, days: next.days,
        documentId: next.document, quote: next.quote }, read, facts);
      if (plan) accepted.push(plan);
      show({ text: `Tested: ${next.action === 'delay' ? 'pay' : 'be paid by'} ${entry?.name ?? 'an unknown company'} ${next.days} days ${next.action === 'delay' ? 'later' : 'earlier'}, using “${paper?.title ?? 'an unknown paper'}”`,
        result: OUTCOME_TEXT[outcome], good: outcome === 'covered' });
      // The quote stays here. The server gets only what was tried and how it ended.
      taken.push({ tool: next.tool, item: next.item, action: next.action, days: next.days, document: next.document, outcome });
      continue;
    }
    taken.push(next);
  }
  return { plan: best(accepted), stopped };
}
