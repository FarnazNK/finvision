/**
 * The investigating agent, in the browser. It picks a check, reads the outcome and picks the next.
 * automation/agent.py is the self-hosted version of the same loop.
 *
 * Code lists the checks allowed at each step, does the maths and writes the findings. The model
 * only sees aliases (B1, R2) and words such as "covered": never a reference, amount or date.
 */
import { z } from 'zod';
import { API_BASE_URL } from '@/services/apiConfig';
import { fetchDataset } from '@/services/marketDatasets';
import { formatMoney } from '@/utils/format';
import { cashFlow, isoDay, type Plan, type Rates } from './cashFlow';
import type { Invoice } from './invoices';

const DAYS = 14;
const MAX_STEPS = 8;
// The free AI allowance is shared by every visitor, so code finishes a long investigation.
const MAX_AI_CALLS = 4;
const reply = z.object({ action: z.string().max(20).nullable() });

type Flow = ReturnType<typeof cashFlow>;
export interface Step { action: string; label: string; by: 'AI' | 'Code'; outcome: string }
export interface Report { status: 'ok' | 'at_risk' | 'short'; findings: string[]; proposal: string | null; steps: Step[] }
/** Returns one of `actions`, or null when the model is off, out of quota or unavailable. */
export type Choose = (done: Pick<Step, 'action' | 'outcome'>[], actions: string[], signal: AbortSignal) => Promise<string | null>;

const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });

export const askModel: Choose = async (done, actions, signal) => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 10000);
  signal.addEventListener('abort', abort);
  try {
    const response = await fetch(API_BASE_URL + '/api/insights/invoice-next', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ done, actions }), signal: controller.signal,
    });
    return response.ok ? reply.parse(await response.json()).action : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
};

export async function investigate(
  invoices: Invoice[], plan: Plan, signal: AbortSignal, onStep: (steps: Step[]) => void = () => {}, choose: Choose = askModel,
): Promise<Report> {
  const rows = invoices.filter(row => row.due <= plan.through);
  const bills = rows.filter(row => row.direction === 'bill');
  const receipts = rows.filter(row => row.direction === 'receipt');
  const alias = new Map<string, Invoice>([
    ...bills.map((row, i) => [`B${i + 1}`, row] as const),
    ...receipts.map((row, i) => [`R${i + 1}`, row] as const),
  ]);
  const foreign = bills.some(row => row.currency !== 'CAD');
  const rates: Rates = {};
  await Promise.all([...new Set(rows.map(row => row.currency))].filter(code => code !== 'CAD').map(async code => {
    rates[code] = await fetchDataset('FX' + code + 'CAD', 365, signal);
  }));

  const results = new Map<string, Flow | null>();
  const steps: Step[] = [];
  const short = (name: string) => Boolean(results.get(name)?.buffer);

  function required() {
    if (!results.has('check_plan')) return ['check_plan'];
    const needed = [];
    if (!short('check_plan') && receipts.length) needed.push('late_all');
    if (foreign) needed.push('rates_rise');
    return needed.filter(name => !results.has(name));
  }

  function allowed() {
    if (!results.has('check_plan')) return ['check_plan'];
    const menu: string[] = [];
    if (short('check_plan')) {
      // A bill moved past the end of the plan would look fixed only because it left the sum.
      const last = isoDay(Date.parse(plan.through) - DAYS * 86400000);
      bills.forEach((row, i) => { if (row.due <= last) menu.push(`extend_B${i + 1}`); });
    } else {
      if (receipts.length) menu.push('late_all');
      if (short('late_all') && receipts.length > 1) receipts.forEach((_, i) => menu.push(`late_R${i + 1}`));
    }
    if (foreign) menu.push('rates_rise');
    const open = menu.filter(name => !results.has(name));
    return required().length ? open : [...open, 'finish'];
  }

  function byCode(menu: string[]) {
    const fixed = [...results].some(([name, flow]) => name.startsWith('extend_') && flow && !flow.buffer);
    return required()[0] ?? (fixed ? 'finish' : menu[0]);
  }

  const target = (action: string) => alias.get(action.split('_')[1]) as Invoice;

  function label(action: string) {
    if (action === 'check_plan') return 'Everything on time';
    if (action === 'late_all') return `All customers ${DAYS} days late`;
    if (action === 'rates_rise') return 'Exchange rates rise';
    if (action === 'finish') return 'Enough checked';
    return `${target(action).reference} ${action.startsWith('late_') ? 'arrives' : 'paid'} ${DAYS} days later`;
  }

  function run(action: string): Flow | null {
    if (action === 'rates_rise') {
      try {
        return cashFlow(rows, plan, rates, 'fx');
      } catch {
        return null; // Reported as not checked, never as fine.
      }
    }
    if (action.startsWith('late_')) {
      const delayedRef = action === 'late_all' ? '' : target(action).reference;
      return cashFlow(rows, { ...plan, delayDays: DAYS, delayedRef }, rates, 'late');
    }
    const moved = action.startsWith('extend_') ? target(action) : undefined;
    return cashFlow(rows.map(row => row === moved
      ? { ...row, due: isoDay(Date.parse(row.due) + DAYS * 86400000) } : row), plan, rates, 'coverage');
  }

  function words(flow: Flow | null) {
    if (!flow) return 'could not be checked';
    if (!flow.buffer) return 'covered';
    const first = [...alias].find(([, row]) => row.reference === flow.firstGap?.invoice.reference);
    return first ? `short, first at ${first[0]}` : 'short';
  }

  let calls = 0;
  let modelOn = true;
  while (steps.length < MAX_STEPS) {
    const menu = allowed();
    if (menu.length === 1 && menu[0] === 'finish') break;
    let picked: string | null = null;
    if (menu.length > 1 && modelOn && calls < MAX_AI_CALLS) {
      calls++;
      picked = await choose(steps.map(({ action, outcome }) => ({ action, outcome })), menu, signal);
      if (picked === null) modelOn = false;
    }
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
    let by: Step['by'] = 'AI';
    if (picked === null || !menu.includes(picked)) {
      picked = byCode(menu);
      by = 'Code';
    }
    // Leave room for the checks a report must have.
    const must = required();
    if (must.length && !must.includes(picked) && MAX_STEPS - steps.length <= must.length) {
      picked = must[0];
      by = 'Code';
    }
    if (picked === 'finish') {
      steps.push({ action: picked, label: label(picked), by, outcome: 'stopped' });
      onStep([...steps]);
      break;
    }
    const flow = run(picked);
    results.set(picked, flow);
    steps.push({ action: picked, label: label(picked), by, outcome: words(flow) });
    onStep([...steps]);
  }
  return { ...write(), steps };

  /** Code writes every sentence from the results. */
  function write(): Omit<Report, 'steps'> {
    const base = results.get('check_plan') as Flow;
    const findings: string[] = [];
    let status: Report['status'] = 'ok';
    let proposal: string | null = null;
    const gap = base.firstGap;
    if (gap) {
      status = 'short';
      findings.push(`${gap.invoice.reference} cannot be paid in full on ${gap.date}. You need ${cad(base.buffer)} more.`);
      const tried = [...results].filter(([name]) => name.startsWith('extend_'));
      const fix = tried.find(([, flow]) => flow && !flow.buffer);
      if (fix) {
        const { reference } = target(fix[0]);
        findings.push(`Paying ${reference} ${DAYS} days later would cover the plan.`);
        proposal = `Ask the supplier of ${reference} for ${DAYS} more days.`;
      } else {
        if (tried.length) findings.push(`Paying one bill ${DAYS} days later did not fix it (${tried.length} of ${bills.length} tested).`);
        proposal = `Find ${cad(base.buffer)} before ${gap.date}.`;
      }
    } else {
      findings.push(`Every bill is covered if payments arrive on time, with ${cad(base.balance)} left at the end.`);
      const late = results.get('late_all');
      if (late?.firstGap) {
        status = 'at_risk';
        findings.push(`If every customer pays ${DAYS} days late, you are ${cad(late.buffer)} short, starting with ${late.firstGap.invoice.reference}.`);
        const single: [Invoice, Flow][] = receipts.length === 1 ? [[receipts[0], late]] : [...results].flatMap(
          ([name, flow]): [Invoice, Flow][] => name.startsWith('late_R') && flow?.buffer ? [[target(name), flow]] : []);
        single.sort((a, b) => b[1].buffer - a[1].buffer);
        if (single.length) {
          const [row, flow] = single[0];
          if (receipts.length > 1) findings.push(`${row.reference} alone paying late would leave you ${cad(flow.buffer)} short.`);
          proposal = `Confirm the payment date of ${row.reference} with the customer.`;
        } else proposal = 'Confirm payment dates with your customers.';
      }
    }
    if (results.has('rates_rise')) {
      const rise = results.get('rates_rise');
      if (!rise) findings.push('The exchange-rate check could not run: not enough published history.');
      else if (rise.buffer > base.buffer) {
        findings.push(`If exchange rates repeat their largest rise of the past year, you are ${cad(rise.buffer)} short.`);
        if (status === 'ok') {
          status = 'at_risk';
          proposal = `Set aside ${cad(rise.buffer)} for exchange-rate changes.`;
        }
      } else findings.push(`A repeat of the past year’s largest exchange-rate rise would not ${gap ? 'add to the shortage' : 'cause a shortage'}.`);
    }
    return { status, findings, proposal };
  }
}

/** Made-up invoices, dated from today so the example never expires. */
export function exampleInvoices(today: string): { rows: Invoice[]; cash: string } {
  const row = (reference: string, direction: string, amount: string, currency: string, days: number): Invoice => ({
    reference, direction, amount, currency, due: isoDay(Date.parse(today) + days * 86400000), source: 'Made-up example',
  });
  return {
    cash: '5000',
    rows: [
      row('ACME-77', 'receipt', '4500', 'CAD', 10), row('SUP-204', 'bill', '5000', 'CAD', 12),
      row('TINY-3', 'receipt', '300', 'CAD', 13), row('US-PARTS-9', 'bill', '3000', 'USD', 20),
    ],
  };
}
