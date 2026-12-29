/** A year of Bank of Canada rates for every currency the calculator supports, in one request. */
import { z } from 'zod';
import type { Dataset } from './marketDatasets';

export const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', JPY: 'Japanese yen', CHF: 'Swiss franc',
  AUD: 'Australian dollar', NZD: 'New Zealand dollar', CNY: 'Chinese renminbi', HKD: 'Hong Kong dollar',
  MXN: 'Mexican peso', INR: 'Indian rupee', SGD: 'Singapore dollar', KRW: 'South Korean won',
  SEK: 'Swedish krona', NOK: 'Norwegian krone', BRL: 'Brazilian real', ZAR: 'South African rand', TRY: 'Turkish lira',
};
export const CURRENCY_CODES = Object.keys(CURRENCY_NAMES);
export const SOURCE_URL = 'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/';
const DAY = 86400000;

const payload = z.object({ observations: z.array(z.record(z.string(), z.unknown())).min(1).max(420) });
const cell = z.object({ v: z.union([z.string(), z.number()]) });

export function parseRates(raw: unknown, today: string): Record<string, Dataset> {
  const rows = payload.parse(raw).observations;
  const out: Record<string, Dataset> = {};
  for (const code of CURRENCY_CODES) {
    const observations = rows.flatMap(row => {
      const found = cell.safeParse(row[`FX${code}CAD`]);
      const day = row.d;
      if (!found.success || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
      const value = Number(found.data.v);
      return Number.isFinite(value) && value > 0 && value <= 100 ? [{ date: day, value }] : [];
    }).sort((a, b) => a.date.localeCompare(b.date));
    const last = observations[observations.length - 1];
    if (!last || observations.some((row, i) => i > 0 && row.date === observations[i - 1].date)) continue;
    const ageDays = Math.max(0, Math.round((Date.parse(today) - Date.parse(last.date)) / DAY));
    out[code] = {
      series: `FX${code}CAD`, label: `${code}/CAD`, source: 'Bank of Canada', sourceUrl: SOURCE_URL,
      unit: `CAD per ${code}`, frequency: 'daily', fetchedAt: new Date().toISOString(), missing: 0, asOf: last.date, ageDays,
      // A long weekend at the end of December can leave five days without a new rate.
      freshness: ageDays > 6 ? 'older_than_expected' : 'recent',
      origin: 'direct_public_provider', lastAttempt: null, lastStatus: null, observations,
    };
  }
  if (!out.USD) throw new Error('Published rates unavailable');
  return out;
}

/** Always asks for every currency, so the request says nothing about the visitor's entries. */
export async function fetchRates(today: string, signal: AbortSignal): Promise<Record<string, Dataset>> {
  const start = new Date(Date.parse(today) - 372 * DAY).toISOString().slice(0, 10);
  const names = CURRENCY_CODES.map(code => `FX${code}CAD`).join(',');
  const response = await fetch(`https://www.bankofcanada.ca/valet/observations/${names}/json?start_date=${start}`,
    { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('Published rates unavailable');
  return parseRates(await response.json(), today);
}
