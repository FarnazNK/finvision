/** Checks an answer from the agent. The words are the model's; the facts have to be in the papers. */
import type { Paper } from '@/features/ledger/workbook';
import { newerSigned, sentences } from './plan';

export type AnswerOutcome = 'nothing_checked' | 'quote_needed' | 'not_read' | 'newer_unread' | 'replaced' | 'quote_not_found' | 'number_not_found' | 'wrong_date';
export interface Answer {
  text: string; paper?: Paper; quote?: string;
  /** The fee or discount in the same paper, added by code when the model left it out. */
  fee?: string;
  /** From the model's own knowledge, not from the papers or the calculator. */
  general?: boolean;
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const percent = /\d\s?(?:%|per ?cent)/i;
const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map(value => String(Number(value.replace(/,/g, ''))));

const DATE = /\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})\b/g;
/** A sentence about the lowest point or the shortfall may only name those two dates. */
const wrongDate = (text: string, fill: Record<string, string>) => Boolean(fill.lowest_date) && sentences(text).some(part =>
  /\b(lowest|short|shortfall|below|first time)\b/i.test(part) &&
  [...part.matchAll(DATE)].some(([day]) => ![fill.lowest_date, fill.short_date].some(right => right?.startsWith(`${day},`))));

export function checkAnswer(raw: { text: string; document: string; quote: string; basis: 'company' | 'general' }, known: {
  companies: string[]; documents: Paper[]; read: ReadonlySet<string>; steps: number; quoteAsked: boolean;
  /** Text whose numbers the answer may repeat: the question, and what the tests used. */
  said: string[];
  /** Amounts and dates that code writes, once the agent has read the page. */
  fill: Record<string, string>;
}): { outcome: AnswerOutcome } | { answer: Answer } {
  const draft = flat(raw.text);
  let unknown = false;
  const text = draft.replace(/\{(\w+)\}/g, (_, key: string) => known.fill[key] ?? (unknown = true, ''));
  if (raw.basis === 'general') {
    // Nothing here was looked up, so it may not make claims about the company.
    const named = known.companies.some(name => new RegExp(`\\b${name.split(' ')[0]}\\b`, 'i').test(text));
    return named || unknown ? { outcome: 'nothing_checked' } : { answer: { text, general: true } };
  }
  if (!known.steps) return { outcome: 'nothing_checked' };
  const paper = known.documents.find(item => item.id === raw.document);
  const quote = flat(raw.quote).replace(/^["“]|["”]$/g, '');
  if (paper) {
    if (!known.read.has(paper.id)) return { outcome: 'not_read' };
    const newer = newerSigned(paper, known.documents);
    if (newer.some(item => !known.read.has(item.id))) return { outcome: 'newer_unread' };
    if (newer.length) return { outcome: 'replaced' };
    if (quote.length < 10 || !flat(paper.text).includes(quote)) return { outcome: 'quote_not_found' };
  } else if (known.read.size && !known.quoteAsked) return { outcome: 'quote_needed' };
  const allowed = new Set(numbers([...known.said, ...known.documents.filter(item => known.read.has(item.id)).map(item => item.text)].join(' ')));
  if (unknown || numbers(draft.replace(/\{\w+\}/g, ' ')).some(value => !allowed.has(value))) return { outcome: 'number_not_found' };
  if (wrongDate(text, known.fill)) return { outcome: 'wrong_date' };
  if (!paper) return { answer: { text } };
  // Days without the fee would mislead, so code adds that sentence. Asking the model again only repeated the answer.
  const left = /\d+ days/i.test(quote) && !(percent.test(quote) && percent.test(text))
    ? sentences(paper.text).filter(part => percent.test(part) && !quote.includes(part)).join(' ') : '';
  return { answer: { text, paper, quote, ...(left && { fee: left }) } };
}
