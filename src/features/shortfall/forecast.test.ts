import { readFileSync } from 'node:fs';
import type { Dataset } from '@/services/marketDatasets';
import { agrees, parseQ, riskFigures } from './currencyRisk';
import { BASE, example, forecast, type Entry } from './forecast';

const today = '2026-12-28';
const rate = (code: string, value: number) => ({ series: `FX${code}CAD`, source: 'Bank of Canada', frequency: 'daily', freshness: 'recent',
  sourceUrl: '', observations: Array.from({ length: 200 }, (_, i) => ({ date: new Date(Date.UTC(2026, 5, 9 + i)).toISOString().slice(0, 10), value: i < 150 ? value * 0.95 : value })) }) as unknown as Dataset;
const rates = { USD: rate('USD', 1.4339), EUR: rate('EUR', 1.535), JPY: rate('JPY', 0.00885), GBP: rate('GBP', 1.8346) };
const { entries } = example(today);
const run = (scenario = BASE, minimum = 500000) => forecast(entries, 4200000, minimum, today, rates, scenario);

it('covers every bill in the example as it stands', () => {
  const result = run();
  expect(result.short).toBeUndefined();
  expect(result).toMatchObject({ moneyIn: 8224611, moneyOut: 6860265, end: 5564346, lowest: { balance: 2227285, date: '2027-01-13' } });
});

it('names the bill that falls short when one customer is a week late', () => {
  const late = run({ ...BASE, lateDays: 7, lateId: entries[0].id });
  expect(late.short).toMatchObject({ date: '2027-01-13', by: 372715 });
  expect(late.short?.entry?.name).toBe('Payroll');
  expect(run({ ...BASE, lateDays: 6, lateId: entries[0].id }).short?.entry?.name).toBe('Payroll'); // Bills are paid first on the same day.
  expect(run({ ...BASE, lateDays: 5, lateId: entries[0].id }).short).toBeUndefined();
});

it('makes foreign bills dearer when rates rise, and combines with a late customer', () => {
  expect(run({ ...BASE, ratesRise: true }).moneyOut).toBeGreaterThan(run().moneyOut);
  expect(run({ ...BASE, ratesRise: true }).moneyIn).toBe(run().moneyIn);
  expect(run({ ratesRise: true, lateDays: 7, lateId: '' }).short!.by).toBeGreaterThan(run({ ...BASE, lateDays: 7 }).short!.by);
});

it('moves overdue entries to today and reports a low opening balance', () => {
  const overdue: Entry = { id: 'a', name: 'Old', type: 'bill', amount: '10', currency: 'CAD', due: '2026-01-01' };
  expect(forecast([overdue], 5000, 0, today, {}, BASE).rows[0].date).toBe(today);
  expect(forecast([overdue], 5000, 6000, today, {}, BASE).short).toEqual({ date: today, by: 1000 });
});

it('calculates risk figures and compares them with q', () => {
  const figures = riskFigures([100, 110, 99, 105]);
  expect(figures.drop).toBeCloseTo(0.1);
  expect(figures.rise).toBeCloseTo(0.1);
  expect(figures.n).toBe(3);
  const q = { cur: 'USD', n: 3, vol: figures.vol, drop: figures.drop, rise: figures.rise };
  expect(agrees(figures, q)).toBe(true);
  expect(agrees(figures, { ...q, vol: q.vol * 1.00001 })).toBe(false);
  expect(parseQ(JSON.stringify([q]))[0].cur).toBe('USD');
  for (const bad of ['', '[]', '{"cur":"USD"}', '[{"cur":"USD","n":"x"}]']) expect(() => parseQ(bad)).toThrow();
});

it('uses the same formulas as the q script it offers', () => {
  const script = readFileSync('market_lab/q/crosscheck.q', 'utf8');
  for (const line of ['{max 1-x%maxs x}', '{max -1+x%mins x}', '{1_ -1+x%prev x}', 'sqrt[252]*sdev']) expect(script).toContain(line);
});
