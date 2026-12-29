/** Which entry first takes the balance below the minimum. Pricing and ordering come from cashFlow. */
import { cashFlow, isoDay, type Rates } from '@/features/invoices/cashFlow';

export interface Entry { id: string; name: string; type: 'bill' | 'receipt'; amount: string; currency: string; due: string }
export interface Scenario { lateDays: number; lateId: string; ratesRise: boolean }
export const BASE: Scenario = { lateDays: 0, lateId: '', ratesRise: false };

const DAY = 86400000;
const FAR = '9999-12-31';

export interface Row { entry: Entry; date: string; cents: number; balance: number; rate?: number; late: boolean }
export interface Forecast {
  rows: Row[]; opening: number; moneyIn: number; moneyOut: number; end: number;
  lowest: { balance: number; date: string; after?: Entry };
  /** Undefined when every bill leaves at least the minimum. */
  short?: { entry?: Entry; date: string; by: number };
}

export function forecast(entries: Entry[], opening: number, minimum: number, today: string, rates: Rates, scenario: Scenario): Forecast {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const isLate = (entry: Entry) => scenario.lateDays > 0 && entry.type === 'receipt' &&
    (!scenario.lateId || entry.id === scenario.lateId);
  const flow = cashFlow(entries.map(entry => {
    const due = entry.due < today ? today : entry.due; // Anything overdue is assumed to move today.
    return {
      reference: entry.id, amount: entry.amount, currency: entry.currency, direction: entry.type, source: '',
      due: isLate(entry) ? isoDay(Date.parse(due) + scenario.lateDays * DAY) : due,
    };
  }), { today, through: FAR, opening, delayDays: 0, delayedRef: '' }, rates, scenario.ratesRise ? 'fx' : 'coverage');

  const rows = flow.timeline.map((event): Row => {
    const entry = byId.get(event.invoice.reference) as Entry;
    return { entry, date: event.date, cents: event.cents, balance: event.balance, rate: event.rate?.value, late: isLate(entry) };
  });
  let lowest: Forecast['lowest'] = { balance: opening, date: today };
  for (const row of rows) if (row.balance < lowest.balance) lowest = { balance: row.balance, date: row.date, after: row.entry };
  const first = rows.find(row => row.balance < minimum && row.entry.type === 'bill');
  const short = opening < minimum ? { date: today, by: minimum - opening }
    : first && { entry: first.entry, date: first.date, by: minimum - first.balance };
  return { rows, opening, moneyIn: flow.receipts, moneyOut: flow.bills, end: flow.balance, lowest, short };
}

/** Made-up companies, dated from today so the example never expires. */
export function example(today: string): { opening: string; minimum: string; entries: Entry[] } {
  const row = (name: string, type: Entry['type'], amount: string, currency: string, days: number): Entry =>
    ({ id: `example-${name}`, name, type, amount, currency, due: isoDay(Date.parse(today) + days * DAY) });
  return { opening: '42000', minimum: '5000', entries: [
    row('Maple Ridge Outfitters', 'receipt', '21000', 'CAD', 10),
    row('Hengda Components (Shenzhen)', 'bill', '18500', 'USD', 13),
    row('Payroll', 'bill', '14200', 'CAD', 16),
    row('Northwind Retail', 'receipt', '26400', 'USD', 21),
    row('Atelier Brandt GmbH', 'bill', '9800', 'EUR', 25),
    row('Osaka Tooling KK', 'bill', '1450000', 'JPY', 39),
    row('Calder & Sons', 'receipt', '12750', 'GBP', 46),
  ] };
}
