import type { Dataset } from '@/services/marketDatasets';
import { historicalIncrease } from '@/features/risk/paymentRisk';
import type { Invoice } from './invoices';

const DAY = 86400000;
export const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export function nextMonthEnd(today: string) {
  const start = new Date(today);
  return isoDay(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 2, 0));
}

export type Rates = Record<string, Dataset>;
export type Check = 'coverage' | 'gap' | 'late' | 'fx';

function price(invoice: Invoice, rates: Rates, today: string, stress: boolean) {
  const amount = Number(invoice.amount);
  if (invoice.currency === 'CAD') return { cents: Math.round(amount * 100) };
  const data = rates[invoice.currency];
  if (!data || data.source !== 'Bank of Canada' || data.frequency !== 'daily' ||
      data.series !== 'FX' + invoice.currency + 'CAD' || data.freshness !== 'recent' ||
      data.observations.some(row => row.value <= 0 || row.value > 100)) {
    throw new Error(`Recent ${invoice.currency} rates unavailable. Retry when published rates are available.`);
  }
  const latest = data.observations[data.observations.length - 1];
  const duration = Date.parse(invoice.due) - Date.parse(today);
  const rate = { date: latest.date, value: latest.value, url: data.sourceUrl };
  if (!stress || invoice.direction === 'receipt' || duration <= 0) {
    return { cents: Math.round(amount * latest.value * 100), rate };
  }
  const risk = historicalIncrease(data.observations, amount, start => Date.parse(start) + duration);
  if (!risk) throw new Error(`Insufficient history for ${invoice.reference}. Try the latest-rate check.`);
  return { cents: risk.stressed, rate, risk };
}

export interface Plan {
  today: string;
  through: string;
  opening: number;
  delayDays: number;
  delayedRef: string;
}

function delayedDate(due: string, days: number) {
  const time = Date.parse(due) + days * DAY;
  if (time > Date.parse('9999-12-31')) throw new Error('Choose an earlier due date or shorter delay.');
  return isoDay(time);
}

export function cashFlow(invoices: Invoice[], plan: Plan, rates: Rates, check: Check) {
  const events = invoices.map(invoice => {
    const receipt = invoice.direction === 'receipt';
    const delayed = invoice.due <= plan.through && check === 'late' && receipt && (!plan.delayedRef || invoice.reference === plan.delayedRef);
    const date = delayed ? delayedDate(invoice.due, plan.delayDays) : invoice.due;
    return { invoice, date, receipt };
  }).filter(event => event.date <= plan.through);

  // Bills settle before incoming payments on the same day. Keep input order for ties.
  events.sort((a, b) => a.date.localeCompare(b.date) || Number(a.receipt) - Number(b.receipt));
  let balance = plan.opening;
  let lowest = balance;
  let bills = 0;
  let receipts = 0;
  const timeline = events.map(event => {
    const priced = price(event.invoice, rates, plan.today, check === 'fx');
    if (event.receipt) receipts += priced.cents;
    else bills += priced.cents;
    balance = plan.opening + receipts - bills;
    lowest = Math.min(lowest, balance);
    return { ...event, ...priced, balance };
  });
  const firstGap = timeline.find(event => event.balance < 0);
  return { timeline, firstGap, bills, receipts, balance, buffer: Math.max(0, -lowest) };
}

// Hold all other receipts on time so each change can be traced to one receipt.
export function compareReceipts(invoices: Invoice[], plan: Plan, rates: Rates, base: ReturnType<typeof cashFlow>) {
  const onTimeBalances = new Map(base.timeline.map(event => [event.invoice.reference, event.balance]));
  const comparisons = base.timeline.filter(event => event.receipt).map(receipt => {
    const delayedRef = receipt.invoice.reference;
    const scenario = cashFlow(invoices, { ...plan, delayedRef }, rates, 'late');
    const affected = scenario.timeline.find(event =>
      !event.receipt && event.balance < Math.min(0, onTimeBalances.get(event.invoice.reference) ?? 0)
    );
    return {
      receipt,
      delayedUntil: delayedDate(receipt.date, plan.delayDays),
      scenario,
      affected,
      additional: scenario.buffer - base.buffer,
    };
  });
  if (!comparisons.length) throw new Error('Add a customer receipt due within this period to compare delays.');
  return comparisons.sort((a, b) => b.additional - a.additional ||
    (a.affected?.date ?? '9999').localeCompare(b.affected?.date ?? '9999'));
}
