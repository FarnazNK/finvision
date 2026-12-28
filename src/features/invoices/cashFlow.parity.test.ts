import { readFileSync } from 'node:fs';
import type { Dataset } from '@/services/marketDatasets';
import { cashFlow, type Check } from './cashFlow';
import type { Invoice } from './invoices';

// automation/tests/test_cash_flow.py reads the same file, so the two versions cannot drift apart.
const shared = JSON.parse(readFileSync('fixtures/cash_flow_cases.json', 'utf8'));
const USD = {
  series: 'FXUSDCAD', source: 'Bank of Canada', frequency: 'daily', freshness: 'recent', observations: shared.usd,
} as Dataset;

it.each(shared.cases as { name: string; check: Check; opening: number; invoices: Invoice[]; expected: object }[])(
  'matches the Python automation: $name', ({ check, opening, invoices, expected }) => {
    const plan = { today: shared.today, through: shared.through, opening, delayDays: shared.delayDays, delayedRef: '' };
    const { balance, buffer, firstGap } = cashFlow(invoices, plan, { USD }, check);
    expect({ balance, buffer, firstGap: firstGap?.invoice.reference ?? null }).toEqual(expected);
  });
