import type { Dataset } from '@/services/marketDatasets';

type Rates = Dataset['observations'];

function dueDate(start: string, months: number) {
  const date = new Date(start);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay));
}

export function paymentRisk(rates: Rates, amount: number, months: number) {
  return historicalIncrease(rates, amount, start => dueDate(start, months));
}

export function historicalIncrease(rates: Rates, amount: number, maturity: (start: string) => number) {
  const dates = rates.map(row => Date.parse(row.date));
  const latest = dates[dates.length - 1];
  if (rates.some(row => row.value <= 0) || dates.some((time, i) => !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== rates[i].date)) return null;

  const costs = rates.map(row => ({
    date: row.date,
    cents: Math.round(amount * row.value * 100),
  }));
  let end = 0;
  let worst;
  for (const start of costs) {
    const due = maturity(start.date);
    if (due > latest) break;
    // Use the last published rate on or before a weekend or holiday.
    while (end + 1 < dates.length && dates[end + 1] <= due) end++;
    if (due - dates[end] > 4 * 86400000) continue;
    const increase = costs[end].cents - start.cents;
    if (!worst || increase > worst.increase) {
      worst = { start, finish: costs[end], increase };
    }
  }
  if (!worst) return null;
  const current = costs[costs.length - 1].cents;
  const extra = Math.max(0, worst.increase);
  return { costs, current, extra, stressed: current + extra, worst };
}
