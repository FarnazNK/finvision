/**
 * Runs the agent on the example company. The AI picks each step and this code carries it out.
 * With a question it ends in an answer. Without one it looks for a way out of a shortfall.
 */
import { z } from 'zod';
import { API_BASE_URL } from '@/services/apiConfig';
import { BASE, type Forecast } from '@/features/shortfall/forecast';
import { formatMoney } from '@/utils/format';
import { longDay } from './email';
import { checkAnswer, type Answer, type AnswerOutcome } from './answer';
import { best, checkPlan, type Accepted, type Facts, type Outcome } from './plan';

const MAX_STEPS = 10;
const nextSchema = z.object({
  next: z.discriminatedUnion('tool', [
    z.object({ tool: z.literal('list_items') }),
    z.object({ tool: z.literal('search_documents'), query: z.string().max(60) }),
    z.object({ tool: z.literal('read_document'), document: z.string() }),
    z.object({ tool: z.literal('test_plan'), item: z.string(), action: z.enum(['delay', 'early']), days: z.number().int(), document: z.string(), quote: z.string().max(400) }),
    z.object({ tool: z.literal('test_scenario'), late_customer: z.string(), late_days: z.number().int().min(0).max(90), rate_rise_percent: z.number().min(0).max(50) }),
    z.object({ tool: z.literal('read_page') }),
    z.object({ tool: z.literal('answer'), text: z.string().max(900), document: z.string(), quote: z.string().max(400), basis: z.enum(['company', 'general']).default('company') }),
    z.object({ tool: z.literal('finish') }),
  ]).nullable(),
  reason: z.enum(['ai_off', 'limit', 'ai_error']).nullable(),
  refused: z.number().int().default(0),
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

const ANSWER_TEXT: Record<AnswerOutcome, string> = {
  nothing_checked: 'Rejected: it had not checked anything yet.',
  quote_needed: 'Rejected: it did not quote a paper.',
  not_read: OUTCOME_TEXT.not_read,
  newer_unread: OUTCOME_TEXT.newer_unread,
  replaced: OUTCOME_TEXT.replaced,
  quote_not_found: OUTCOME_TEXT.quote_not_found,
  wrong_date: 'Rejected: it gave the wrong date for the lowest point or the shortfall.',
  test_left_out: 'Rejected: it did not report what the what-if showed.',
  placeholder_named: 'Rejected: it did not write the amount.',
  advice: 'Rejected: it gave advice on buying or selling.',
  cannot_act: 'Rejected: it did not say that it cannot do this.',
  plan_untested: 'Rejected: it recommended a change that was not tested.',
  only_claim: 'Rejected: it said nothing else could change, without proof.',
  number_not_found: 'Rejected: it used a number it was not given.',
};

const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });
/** What the calculator says, written by code. */
export const outcomeOf = ({ short, lowest }: Forecast) => short
  ? `Short by ${cad(short.by)} on ${longDay(short.date)}${short.entry ? `, when paying ${short.entry.name}` : ''}.`
  : `Every bill is covered. The lowest balance is ${cad(lowest.balance)} on ${longDay(lowest.date)}.`;

const EVEN_WITHOUT = /\b(?:already|even without|either way|regardless|anyway)\b/i;
/** One line for every change the calculator accepted, cheapest first. */
const plansText = (plans: Accepted[]) => {
  const perEntry = [...new Set(plans.map(plan => plan.entry))].map(entry => best(plans.filter(plan => plan.entry === entry))).sort((a, b) => a.costCents - b.costCents);
  return `Every bill is covered ${perEntry.map(({ plan, entry, feePercent }) => plan.action === 'delay'
    ? `if you pay ${entry.name} ${plan.days} days later${feePercent ? ` for a ${feePercent}% fee` : ''}`
    : `if ${entry.name} pays ${plan.days} days early${feePercent ? ` for a ${feePercent}% discount` : ''}`).join(', or ')}.`;
};

/** Example entry ids are the server's item keys. A repeating entry adds "@date". */
const keyOf = (id: string) => id.split('@')[0];

export interface Turn { question: string; answer: string }
export interface Calculation { title: string; result: string }
export interface AgentResult { plan?: Accepted; answer?: Answer; calculations: Calculation[]; stopped?: StopReason }

export async function runAgent(facts: Facts, goal: { shortId?: string; question?: string; earlier?: Turn[] }, onStep: (trail: Trail[]) => void, signal: AbortSignal): Promise<AgentResult> {
  const { shortId, question, earlier = [] } = goal;
  const fill: Record<string, string> = {};
  const calculations: Calculation[] = [];
  const said = [question ?? '', ...earlier.flatMap(turn => [turn.question, turn.answer]), ...facts.entries.map(entry => String(Math.round((Date.parse(entry.due) - Date.parse(facts.today)) / 86400000)))];
  let answer: Answer | undefined;
  let quoteAsked = false;
  let sameShort = ''; // Set when the last what-if ends short on a bill that is short anyway.
  let lastTest = '';
  let tests = 0;
  let test: { prefix: string; bill?: string } | undefined;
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
        body: JSON.stringify({ ...(shortId && { short: keyOf(shortId) }), ...(question && { question, earlier }), open, steps: taken }),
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
    for (let i = 0; i < step.refused; i++) show({ text: 'The AI chose a step', result: 'Rejected: it was not one valid step, or it repeated an earlier one.', good: false });
    if (!next) { stopped = step.reason ?? 'ai_error'; break; }
    if (next.tool === 'finish') break;
    if (next.tool === 'answer') {
      const checked = checkAnswer(next, { companies: facts.entries.map(entry => entry.name), documents: facts.documents, read, steps: taken.length, quoteAsked, said, fill, test,
        question: question ?? '', plans: accepted.map(plan => plan.entry.name) });
      if ('answer' in checked) {
        answer = { ...checked.answer, text: checked.answer.text + (sameShort && !EVEN_WITHOUT.test(checked.answer.text) ? ` ${sameShort}` : '') };
        break;
      }
      quoteAsked ||= checked.outcome === 'quote_needed';
      show({ text: 'Wrote an answer', result: ANSWER_TEXT[checked.outcome] });
      taken.push({ tool: 'answer', outcome: checked.outcome });
      continue;
    }
    if (next.tool === 'read_page') {
      const now = facts.run(facts.entries);
      const { lowest, short } = now;
      const inDays = (iso: string) => Math.round((Date.parse(iso) - Date.parse(facts.today)) / 86400000);
      Object.assign(fill, { start: cad(facts.opening), minimum: cad(facts.minimum), lowest: cad(lowest.balance), lowest_date: longDay(lowest.date), end: cad(now.end),
        ...(short?.entry && { short_by: cad(short.by), short_date: longDay(short.date) }) });
      said.push('30 60 90', String(facts.period), ...now.rows.map(row => longDay(row.date)));
      calculations.push({ title: 'as things stand', result: outcomeOf(now) });
      show({ text: 'Looked at the page and the balance chart' });
      // Keys and days only. The balances stay here, and code puts them into the answer.
      taken.push({ tool: 'read_page', today: facts.today, period: facts.period, short: short?.entry ? keyOf(short.entry.id) : null,
        short_day: short?.entry ? inDays(short.date) : null, lowest_day: inDays(lowest.date), lowest: lowest.after ? keyOf(lowest.after.id) : null,
        chart: now.rows.slice(0, 60).map(row => ({ item: keyOf(row.entry.id), day: inDays(row.date), below: row.balance < facts.minimum })) });
      continue;
    }
    if (next.tool === 'test_scenario') {
      const { late_customer: late, late_days: days, rate_rise_percent: percent } = next;
      const isLate = days > 0 && late !== 'none';
      const result = facts.test({ ...BASE, lateDays: isLate ? days : 0, lateId: isLate && late !== 'all' ? late : '', rates: percent ? 'custom' : 'latest', percent });
      const who = late === 'all' ? 'every customer' : facts.entries.find(item => keyOf(item.id) === late)?.name ?? late;
      const title = [isLate && `${who} pays ${days} days late`, percent > 0 && `exchange rates rise ${percent}%`].filter(Boolean).join(' and ') || 'things as they stand';
      said.push(String(days), String(percent));
      const { short, lowest } = result;
      test = { prefix: `test${++tests}_`, bill: short?.entry?.name };
      Object.assign(fill, { [`${test.prefix}lowest`]: cad(lowest.balance), [`${test.prefix}lowest_date`]: longDay(lowest.date),
        ...(short?.entry && { [`${test.prefix}short_by`]: cad(short.by), [`${test.prefix}short_date`]: longDay(short.date) }) });
      const base = facts.test(BASE).short?.entry;
      sameShort = (isLate || percent > 0) && base && short?.entry?.id === base.id ? `${base.name} leaves you short even without this change.` : '';
      lastTest = `${isLate || percent > 0 ? `If ${title}` : 'As things stand'}: ${outcomeOf(result)}${sameShort && ` ${sameShort}`}`;
      calculations.push({ title, result: outcomeOf(result) });
      show({ text: `Ran the calculator: ${title}`, result: outcomeOf(result), good: !result.short });
      taken.push({ ...next, short: short?.entry ? keyOf(short.entry.id) : null });
      continue;
    }
    const paper = 'document' in next ? facts.documents.find(item => item.id === next.document) : undefined;
    if (next.tool === 'list_items') {
      // Each amount stays here too. The AI gets a name for it, such as {osaka_cad}.
      for (const row of facts.test(BASE).rows) fill[`${keyOf(row.entry.id)}_cad`] ??= cad(Math.abs(row.cents));
      show({ text: 'Looked at your bills and customer payments' });
    }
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
      said.push(String(next.days));
      show({ text: `Tested: ${next.action === 'delay' ? 'pay' : 'be paid by'} ${entry?.name ?? 'an unknown company'} ${next.days} days ${next.action === 'delay' ? 'later' : 'earlier'}, using “${paper?.title ?? 'an unknown paper'}”`,
        result: OUTCOME_TEXT[outcome], good: outcome === 'covered' });
      // The quote stays here. The server gets only what was tried and how it ended.
      taken.push({ tool: next.tool, item: next.item, action: next.action, days: next.days, document: next.document, outcome });
      continue;
    }
    taken.push(next);
  }
  if (question && !answer) {
    const text = accepted.length ? plansText(accepted) : lastTest;
    if (text) answer = { text, byCode: true };
  }
  return { plan: best(accepted), answer, calculations, stopped };
}
