/** Which entry first takes the balance below the minimum. Pricing and ordering come from cashFlow. */
import { cashFlow, isoDay, type Lift, type Rates } from '@/features/invoices/cashFlow';
import { riskFigures } from './currencyRisk';

export type Repeat = 'weekly' | 'monthly' | 'quarterly';
export interface Entry {
  id: string; name: string; type: 'bill' | 'receipt'; amount: string; currency: string; due: string;
  repeat?: Repeat;
  /** Day of the month a repeating entry started on, so 31 January becomes 28 February and then 31 March. */
  day?: number;
  /** On one date of a repeating entry: the id of the entry it came from. */
  series?: string;
}
export type RateTest = 'latest' | 'worst' | 'swing' | 'custom';
export interface Scenario { lateDays: number; lateId: string; rates: RateTest; percent: number }
export const BASE: Scenario = { lateDays: 0, lateId: '', rates: 'latest', percent: 5 };

const DAY = 86400000;
const MAX_REPEATS = 60;
export const addDays = (iso: string, days: number) => isoDay(Date.parse(iso) + days * DAY);

export function nextDate(iso: string, repeat: Repeat, day = Number(iso.slice(8))) {
  if (repeat === 'weekly') return addDays(iso, 7);
  const [year, month] = iso.split('-').map(Number);
  const target = month - 1 + (repeat === 'monthly' ? 1 : 3);
  const lastDay = new Date(Date.UTC(year, target + 1, 0)).getUTCDate();
  return isoDay(Date.UTC(year, target, Math.min(day, lastDay)));
}

/** Every date an entry falls on up to `through`. Entries due after that are left out. */
export function expand(entries: Entry[], through: string): Entry[] {
  return entries.flatMap(entry => {
    if (!entry.repeat) return entry.due <= through ? [entry] : [];
    const dates: Entry[] = [];
    for (let due = entry.due; due <= through && dates.length < MAX_REPEATS; due = nextDate(due, entry.repeat, entry.day)) {
      dates.push({ ...entry, id: `${entry.id}@${due}`, series: entry.id, due });
    }
    return dates;
  });
}

export interface Row { entry: Entry; date: string; cents: number; balance: number; rate?: number; late: boolean }
export interface Forecast {
  rows: Row[]; opening: number; moneyIn: number; moneyOut: number; end: number;
  lowest: { balance: number; date: string; after?: Entry };
  /** Undefined when every bill leaves at least the minimum. */
  short?: { entry?: Entry; date: string; by: number };
}

/** A rise that would be passed about 1 time in 20, if rates keep moving as much as in the past year. */
const swing: Lift = (data, days) =>
  1 + 1.645 * riskFigures(data.observations.slice(-251).map(row => row.value)).vol * Math.sqrt(days / 365);

export function forecast(entries: Entry[], opening: number, minimum: number, today: string, rates: Rates, scenario: Scenario): Forecast {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const isLate = (entry: Entry) => scenario.lateDays > 0 && entry.type === 'receipt' &&
    (!scenario.lateId || scenario.lateId === entry.id || scenario.lateId === entry.series);
  const lift = scenario.rates === 'swing' ? swing : scenario.rates === 'custom' ? () => 1 + scenario.percent / 100 : undefined;
  const flow = cashFlow(entries.map(entry => {
    const due = entry.due < today ? today : entry.due; // Anything overdue is assumed to move today.
    return {
      reference: entry.id, amount: entry.amount, currency: entry.currency, direction: entry.type, source: '',
      due: isLate(entry) ? addDays(due, scenario.lateDays) : due,
    };
  }), { today, through: '9999-12-31', opening, delayDays: 0, delayedRef: '' }, rates, scenario.rates === 'worst' ? 'fx' : 'coverage', lift);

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
