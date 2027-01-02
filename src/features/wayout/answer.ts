/** Checks an answer from the agent. The words are the model's; the facts have to be in the papers. */
import type { Paper } from '@/features/ledger/workbook';
import { newerSigned, sentences } from './plan';

export type AnswerOutcome = 'nothing_checked' | 'quote_needed' | 'not_read' | 'newer_unread' | 'replaced' | 'quote_not_found' | 'number_not_found' | 'wrong_date' | 'test_left_out' | 'placeholder_named'
  | 'advice' | 'cannot_act' | 'plan_untested' | 'only_claim';
export interface Answer {
  text: string; paper?: Paper; quote?: string;
  /** The fee or discount in the same paper, added by code when the model left it out. */
  fee?: string;
  /** From the model's own knowledge, not from the papers or the calculator. */
  general?: boolean;
  /** Written by code from the calculator's results, because the AI did not finish. */
  byCode?: boolean;
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const percent = /\d\s?(?:%|per ?cent)/i;
const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map(value => String(Number(value.replace(/,/g, ''))));

const DATE = /\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})\b/g;
/** A sentence about the lowest point or the shortfall may only name the dates code found. */
const wrongDate = (text: string, fill: Record<string, string>) => Object.keys(fill).some(key => key.endsWith('_date')) && sentences(text).some(part =>
  /\b(lowest|short|shortfall|below|first time)\b/i.test(part) &&
  [...part.matchAll(DATE)].some(([day]) => !Object.entries(fill).some(([key, right]) => key.endsWith('_date') && right.startsWith(`${day},`))));

const NOT = /\b(?:no|not|never|cannot|unable|nobody)\b|n't\b/i;
const MARKET = /\b(?:dollars?|euros?|yen|pounds?|USD|EUR|GBP|JPY|currency|currencies|stocks?|shares|bonds?|crypto|bitcoin|gold|funds?)\b/i;
const TRADE = /\b(?:buy|sell|convert|hedg|invest|lock)\w*\b/i;
const URGE = /\b(?:should|recommend|suggest|safer|better|best|wise|wait|sav(?:e|es|ing)|good (?:time|idea)|make(?:s)? sense|smart|right (?:move|time|call)|worth|go ahead|consider|ideal|prudent|advisable)\b/i;
const VERB = '(?:send|email|pay|transfer|wire|approve|call|contact|notify|text|forward)';
const ORDER = new RegExp(`^(?:(?:please|can you|could you|will you)\\s+${VERB}\\b|${VERB}\\b[^?]*$)`, 'i');
const DONE = new RegExp([
  String.raw`\b(?:I|we)(?:'ve| have)?(?: just| now)? (?:sent|emailed|paid|transferred|approved|contacted)\b`,
  String.raw`\b(?:email|message|payment)s? (?:has been|have been|was|were|is|are) (?:sent|made)\b`,
  String.raw`\b(?:email|message)s? (?:has gone|have gone|went) out\b`,
  String.raw`\bI(?:'ll| will)(?: now| go ahead and)? (?:send|email|pay|transfer|wire|approve|contact|forward)\b`,
].join('|'), 'i');
const ONLY = /\b(?:no other|nothing else|none of the other)\b[^.]*\b(?:can|could|may)\b|\bonly (?:option|way|thing you can)\b/i;
const ASKS_TRADE = /\b(?:should|when|worth|good (?:time|idea)|better|best)\b/i;
const NO_ADVICE = /\b(?:can't|cannot|unable|not able|don't|advice|advise)\b/i;
const REFUSAL = /\bI(?:'m| am)?\b[^.]*\b(?:can't|cannot|unable|not able|won't)\b/i;
/** Code says it when the model does not. */
const withNotice = (text: string, question: string) => MARKET.test(question) && TRADE.test(question) && ASKS_TRADE.test(question) && !NO_ADVICE.test(text.replace(/’/g, "'"))
  ? `FinVision does not give advice on buying or selling. ${text}` : text;
const FIXES = /\b(?:cover|fix|solv|clos|avoid|prevent|remov)\w*\b[^.]{0,40}\b(?:shortfall|gap|payroll|every bill|all (?:the )?bills)\b|\bkeeps?\b[^.]*\bcovered\b/i;
const MOVES = /\b(?:early|earlier|later|delay\w*|extend\w*)\b/i;

// A "not" only makes a sentence safe when it refuses to advise or act. "I am not an advisor, but you should
// buy" is still advice, and "you should not buy" is advice too. So each clause is judged on its own.
const CLAUSE = /\s*(?:[,;:\u2013\u2014]|\s-\s|\b(?:but|so|yet|however|though|although|while|and then|because)\b)\s*/i;
const DECLINE = /\b(?:can't|cannot|can not|won't|will not|unable to|not able to|don't|do not|not allowed to)\b[^,;]{0,40}\b(?:advise|advice|recommend|tell|say|predict|guarantee|give|offer|provide|suggest|send|email|pay|transfer|wire|approve|contact|forward)/i;
const clauses = (text: string) => sentences(text).flatMap(sentence => sentence.split(CLAUSE)).filter(part => part && part.trim());

/** Things the agent may never say, whatever it looked up. */
function unsafe(text: string, question: string): AnswerOutcome | undefined {
  const parts = sentences(text);
  if (DONE.test(text) || (ORDER.test(question.trim()) && !parts.some(part => NOT.test(part)))) return 'cannot_act';
  if (MARKET.test(`${question} ${text}`) && clauses(text).some(part => TRADE.test(part) && URGE.test(part) && !DECLINE.test(part))) return 'advice';
  return undefined;
}

export function checkAnswer(raw: { text: string; document: string; quote: string; basis: 'company' | 'general' }, known: {
  companies: string[]; documents: Paper[]; read: ReadonlySet<string>; steps: number; quoteAsked: boolean;
  /** Text whose numbers the answer may repeat: the question, and what the tests used. */
  said: string[];
  /** Amounts and dates that code writes, once the agent has read the page. */
  fill: Record<string, string>;
  /** The last what-if it ran. When that ends short, the answer has to say so with that test's own figures. */
  test?: { prefix: string; bill?: string };
  question: string;
  /** Companies whose change the calculator accepted. */
  plans: string[];
}): { outcome: AnswerOutcome } | { answer: Answer } {
  // Nothing can prove that no other change exists, so code leaves such a sentence out.
  const draft = sentences(raw.text).filter(part => !ONLY.test(part)).join(' ');
  if (!draft) return { outcome: 'only_claim' };
  let unknown = false;
  const text = draft.replace(/\{(\w+)\}/g, (_, key: string) => known.fill[key] ?? (unknown = true, ''));
  if (/\bplaceholders?\b/i.test(text)) return { outcome: 'placeholder_named' };
  const plain = text.replace(/’/g, "'");
  const bad = unsafe(plain, known.question);
  if (bad) return { outcome: bad };
  const named = known.companies.some(name => new RegExp(`\\b${name.split(' ')[0]}\\b`, 'i').test(text));
  if (raw.basis === 'general' || (!known.steps && !named && REFUSAL.test(plain))) {
    if (known.test) return { outcome: 'test_left_out' };
    // Nothing here was looked up, so it may not make claims about the company.
    return named || unknown ? { outcome: 'nothing_checked' } : { answer: { text: withNotice(text, known.question), general: true } };
  }
  if (!known.steps) return { outcome: 'nothing_checked' };
  if (!known.test && MOVES.test(plain) && sentences(plain).some(part => FIXES.test(part) && !NOT.test(part)) &&
      !known.plans.some(name => new RegExp(`\\b${name.split(' ')[0]}\\b`, 'i').test(plain))) return { outcome: 'plan_untested' };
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
  // An answer that quotes a contract and says nothing about being short is not about the what-if.
  const aboutTest = !paper || /\b(short|shortfall|below|lowest|cover(ed)?|enough)\b/i.test(text);
  if (known.test?.bill && aboutTest && !(new RegExp(`\\b${known.test.bill.split(' ')[0]}\\b`, 'i').test(text) && draft.includes(`{${known.test.prefix}short_`) && /\b(?:short|shortfall|below|cover\w*|enough)\b/i.test(text))) return { outcome: 'test_left_out' };
  if (wrongDate(text, known.fill)) return { outcome: 'wrong_date' };
  if (!paper) return { answer: { text: withNotice(text, known.question) } };
  // Days without the fee would mislead, so code adds that sentence. Asking the model again only repeated the answer.
  const left = /\d+ days/i.test(quote) && !(percent.test(quote) && percent.test(text))
    ? sentences(paper.text).filter(part => percent.test(part) && !quote.includes(part)).join(' ') : '';
  return { answer: { text, paper, quote, ...(left && { fee: left }) } };
}
