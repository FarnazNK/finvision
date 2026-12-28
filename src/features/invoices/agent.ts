import { z } from 'zod';
import { API_BASE_URL } from '@/services/apiConfig';
import { fetchDataset } from '@/services/marketDatasets';
import { cashFlow, compareReceipts, nextMonthEnd, type Check, type Plan, type Rates } from './cashFlow';
import { moneyValid, type Invoice } from './invoices';

const choice = z.object({ tool: z.enum(['coverage', 'gap', 'late', 'fx', 'compare', 'unsupported']).nullable() });
const vocabulary = new Set((
  'i have can we my what if how much many more extra cash need do enough is will cover afford everything ' +
  'pay bills invoice invoices due by next month which when does run out short shortfall deficit negative ' +
  'balance first cause causes money gap supplier suppliers customer customers pays payment payments ' +
  'receipt receipts delayed delay late later day days week weeks arrives arrive after miss change rate rates exchange ' +
  'rise increase currency dollar drops weaker falls worst case fx costs cost higher history historical ' +
  'am relying rely depend dependent biggest matters most critical compare each separately risk risky hurts ' +
  'incoming important largest affects affect creates puts at vulnerable exposed disruption ' +
  'budget left funds before impact shortage available through this the a all are on time'
).split(' '));

export function questionTerms(question: string) {
  const words = question.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.filter(word => vocabulary.has(word)).join(' ');
}

export function readInputs(question: string, plan: Plan): Plan {
  const next = { ...plan };
  if (/next month/i.test(question)) next.through = nextMonthEnd(plan.today);
  const cash = question.match(/(?:C(?:A)?\$|CAD\s*|\$)\s*(\d[\d,.]*)/i);
  if (cash) {
    const raw = cash[1].replace(/[.,]$/, '');
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw) ||
        !moneyValid(raw.replace(/,/g, ''), true) ||
        !/\b(?:have|with|available|budget|cash)\b/i.test(question) ||
        /(?:USD|US\$|EUR|GBP|€|£)/i.test(question)) {
      throw new Error('Set available CAD cash in the field and ask without an amount.');
    }
    next.opening = Math.round(Number(raw.replace(/,/g, '')) * 100);
  }
  const delay = question.match(/\b(\d+|one|two|three|four)\s*(days?|weeks?)\b/i);
  if (delay) {
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4 };
    next.delayDays = (words[delay[1].toLowerCase()] ?? Number(delay[1])) * (/week/i.test(delay[2]) ? 7 : 1);
  }
  const rest = question.replace(cash?.[0] ?? '', '').replace(delay?.[0] ?? '', '');
  if (/\d/.test(rest) || next.delayDays < 1 || next.delayDays > 365) {
    throw new Error('Use the fields for dates and cash. A delay can be 1 to 365 days.');
  }
  return next;
}

export async function chooseCheck(question: string, signal: AbortSignal) {
  const terms = questionTerms(question);
  const unsupported = 'Ask about bill coverage, cash shortages, late receipts or exchange rate increases.';
  if (!terms || /\b(buy|sell|invest|trade|recommend|ignore)\b/i.test(question)) throw new Error(unsupported);
  let tool: Check | 'compare' | undefined;
  const asksForDelay = /\b(late|delay|delayed|later)\b/.test(terms) ||
    /\b(?:customers?\s+pay(?:s)?|(?:receipts?|payments?)\s+arrive(?:s)?)\s+after\b/i.test(question);
  const mentionsReceipt = /\b(customers?|payments?|receipts?|incoming)\b/.test(terms);
  if (mentionsReceipt && /\b(rely|relying|depend|dependent|matters|most|critical|compare|separately|biggest|largest|important)\b/.test(terms)) {
    tool = 'compare';
  } else if (asksForDelay) tool = 'late';
  else if (/\b(exchange|rates?|currency|fx|weaker|historical)\b/.test(terms)) tool = 'fx';
  else if (/\b(short|shortage|shortfall|deficit|negative|gap|run out)\b/.test(terms)) tool = 'gap';
  else if (/\b(afford|cover|enough|budget|cash|balance|bills|invoices|due)\b/.test(terms)) tool = 'coverage';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  try {
    const response = await fetch(API_BASE_URL + '/api/insights/invoice-check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: terms }), signal: controller.signal,
    });
    if (response.ok) {
      const { tool: selected } = choice.parse(await response.json());
      const allowedInference = !tool && selected !== 'late' && (selected !== 'compare' || mentionsReceipt);
      if (selected && selected !== 'unsupported' && (selected === tool || allowedInference)) {
        return { tool: selected, ai: true };
      }
    }
  } catch {
    // Offline, at quota, or an invalid response: only run a locally understood check.
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
  if (!tool) throw new Error(unsupported);
  return { tool, ai: false };
}

export async function evaluate(invoices: Invoice[], plan: Plan, question: string, signal: AbortSignal) {
  const codes = new Set(invoices.filter(row => row.due <= plan.through).map(row => row.currency));
  codes.delete('CAD');
  const rates: Rates = {};
  const [selection] = await Promise.all([
    chooseCheck(question, signal),
    ...Array.from(codes, async code => {
      rates[code] = await fetchDataset('FX' + code + 'CAD', 365, signal);
    }),
  ]);
  if (selection.tool === 'late' && !invoices.some(row => row.direction === 'receipt' && row.due <= plan.through &&
      (!plan.delayedRef || row.reference === plan.delayedRef))) {
    throw new Error('Add a customer receipt due within this period to check a delay.');
  }
  const base = cashFlow(invoices, plan, rates, 'coverage');
  const comparisons = selection.tool === 'compare' ? compareReceipts(invoices, plan, rates, base) : [];
  const scenario = selection.tool === 'late' || selection.tool === 'fx'
    ? cashFlow(invoices, plan, rates, selection.tool) : base;
  return { ...selection, base, scenario, comparisons, plan, count: invoices.length };
}
export type Evaluation = Awaited<ReturnType<typeof evaluate>>;
