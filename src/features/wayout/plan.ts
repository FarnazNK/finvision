/**
 * Checks a proposed way out against the paperwork and the calculator.
 * A model or a rule may propose a plan. Only this code can accept one.
 */
import { sameCompany, type Paper } from '@/features/ledger/workbook';
import { addDays, type Entry, type Forecast, type Scenario } from '@/features/shortfall/forecast';

export interface Plan { entryId: string; action: 'delay' | 'early'; days: number; documentId: string; quote: string }
export type Outcome = 'covered' | 'still_short' | 'wrong_item' | 'not_read' | 'newer_unread' | 'replaced' | 'quote_not_found'
  | 'not_allowed' | 'wrong_term' | 'too_many_days' | 'fee_missing' | 'fee_unclear' | 'outside_period';
export interface Accepted { plan: Plan; entry: Entry; paper: Paper; feePercent: number; newDate: string; costCents: number; result: Forecast }
export interface Facts {
  entries: Entry[]; documents: Paper[]; today: string; through: string;
  run: (entries: Entry[]) => Forecast;
  opening: number; minimum: number; period: number;
  /** The rate chart on the page. */
  rate?: { currency: string; first: number; last: number; low: number; high: number };
  /** The same entries under another what-if. */
  test: (scenario: Scenario) => Forecast;
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
/** Splits on sentence ends, but not inside a number such as 2.5. */
export const sentences = (text: string) => flat(text).match(/[^.!?]+(?:\.\d[^.!?]*)*[.!?]*/g)?.map(part => part.trim()) ?? [];
const percents = (text: string) => [...text.matchAll(/(\d+(?:\.\d+)?)\s?(?:%|per ?cent)/gi)].map(match => Number(match[1]));
const dayCounts = (text: string) => [...text.matchAll(/(\d{1,3})\s+(?:calendar\s+|extra\s+|more\s+)?days/gi)].map(match => Number(match[1]));
const REFUSES = /\b(no|not|cannot|can't|never|without)\b/i;
/** "At no charge" allows a change. It does not refuse one. */
const FREE = /\b(?:no|without(?: any| a)?) (?:extra |additional |late )?(?:charge|fee|cost|penalty|interest)\b/gi;
const TERM = {
  delay: /after (?:the|its) due date|more time|extra time|extend|extension|extra days|more days|pay later|grace period/i,
  early: /\bearly\b|before (?:the|its) due date|prompt payment/i,
};
const FIXED_FEE = /[$€£¥]\s?\d|\b(?:CAD|USD|EUR|GBP|JPY)\s?\d/i;

/** Signed papers override everything dated before them. */
export const newerSigned = (paper: Paper, documents: Paper[]) => documents.filter(other => other !== paper &&
  sameCompany(other.company, paper.company) && other.date > paper.date && (other.kind === 'amendment' || other.kind === 'contract'));

export function checkPlan(plan: Plan, read: ReadonlySet<string>, facts: Facts): { outcome: Outcome; accepted?: Accepted } {
  const entry = facts.entries.find(item => item.id === plan.entryId);
  const paper = facts.documents.find(item => item.id === plan.documentId);
  if (!entry || !paper || !sameCompany(entry.name, paper.company) || (plan.action === 'delay') !== (entry.type === 'bill') ||
      !Number.isInteger(plan.days) || plan.days < 1) return { outcome: 'wrong_item' };
  if (!read.has(paper.id)) return { outcome: 'not_read' };
  const newer = newerSigned(paper, facts.documents);
  if (newer.some(item => !read.has(item.id))) return { outcome: 'newer_unread' };
  if (newer.length) return { outcome: 'replaced' };
  const quote = flat(plan.quote);
  if (quote.length < 15 || !flat(paper.text).includes(quote)) return { outcome: 'quote_not_found' };
  if (REFUSES.test(quote.replace(FREE, ''))) return { outcome: 'not_allowed' };
  const allowed = dayCounts(quote);
  if (!TERM[plan.action].test(quote) || !allowed.length) return { outcome: 'wrong_term' };
  if (plan.days > Math.min(...allowed)) return { outcome: 'too_many_days' };
  const fees = percents(quote);
  if (FIXED_FEE.test(paper.text)) return { outcome: 'fee_unclear' };
  if (!fees.length && percents(paper.text).length) return { outcome: 'fee_missing' };
  const feePercent = Math.max(0, ...fees);
  const due = entry.due < facts.today ? facts.today : entry.due;
  const newDate = addDays(due, plan.action === 'delay' ? plan.days : -plan.days);
  if (newDate > facts.through || newDate < facts.today) return { outcome: 'outside_period' };
  const cents = Math.round(Number(entry.amount) * 100);
  const fee = Math.ceil(cents * feePercent / 100 - 1e-6);
  const changed = { ...entry, due: newDate, amount: ((cents + (plan.action === 'delay' ? fee : -fee)) / 100).toFixed(2) };
  const before = facts.run(facts.entries);
  const result = facts.run(facts.entries.map(item => item === entry ? changed : item));
  if (result.short) return { outcome: 'still_short' };
  return { outcome: 'covered', accepted: { plan: { ...plan, quote }, entry, paper, feePercent, newDate, result,
    costCents: result.moneyOut - before.moneyOut + before.moneyIn - result.moneyIn } };
}

/** The cheapest plan, and then the one that asks for the fewest days. */
export const best = (plans: Accepted[]) => [...plans].sort((a, b) => a.costCents - b.costCents || a.plan.days - b.plan.days)[0];

/** Reads every paper and tries each term it finds. Used on the visitor's own bills, and when the AI is unavailable. */
export function findByRules(facts: Facts): Accepted | undefined {
  const read = new Set(facts.documents.map(item => item.id));
  const found: Accepted[] = [];
  for (const paper of facts.documents) {
    const parts = sentences(paper.text);
    const quotes = parts.flatMap((_, i) => [1, 2, 3].map(count => parts.slice(i, i + count).join(' ')));
    for (const entry of facts.entries.filter(item => sameCompany(item.name, paper.company))) {
      const action = entry.type === 'bill' ? 'delay' : 'early';
      for (const quote of new Set(quotes)) {
        const most = Math.min(...dayCounts(quote), 120);
        if (!TERM[action].test(quote) || !dayCounts(quote).length) continue;
        const attempt = (days: number) => checkPlan({ entryId: entry.id, action, days, documentId: paper.id, quote }, read, facts);
        for (let days = 1; days <= most; days += 1) {
          const { outcome, accepted } = attempt(days);
          if (accepted) { found.push(accepted); break; }
          if (outcome !== 'still_short' && outcome !== 'outside_period') break;
        }
      }
    }
  }
  return best(found);
}
