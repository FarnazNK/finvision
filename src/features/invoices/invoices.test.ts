import { blankInvoice, csvInvoices, invoiceText, issues } from './invoices';
import { cashFlow, nextMonthEnd } from './cashFlow';
import type { Dataset } from '@/services/marketDatasets';

const bill = { ...blankInvoice(), reference: 'B1', amount: '5000', currency: 'USD', due: '2026-02-10', direction: 'bill' };
const receipt = { ...bill, reference: 'R1', amount: '1000', currency: 'CAD', due: '2026-02-08', direction: 'receipt' };
const plan = { today: '2026-01-10', through: '2026-02-28', opening: 650000, delayDays: 14, delayedRef: '' };
const USD = {
  series: 'FXUSDCAD', source: 'Bank of Canada', frequency: 'daily', freshness: 'recent',
  observations: [{ date: '2025-12-10', value: 1.3 }, { date: '2026-01-10', value: 1.4 }],
} as Dataset;

it('extracts reviewed fields and leaves ambiguous totals and currencies for the user', () => {
  expect(invoiceText('Invoice #A2 Due date: 2026-02-02 Total: USD 1,234.56', 'a.pdf'))
    .toMatchObject({ reference: 'A2', amount: '1234.56', due: '2026-02-02', currency: 'USD', direction: '' });
  expect(invoiceText('Total: $200 Total: $300', 'a.txt')).toMatchObject({ amount: '', currency: '' });
  const rows = csvInvoices('reference,type,amount,currency,due_date\nA,bill,"2,000",USD,2026-02-30\nA,bill,4,CAD,2026-02-28', 'x.csv');
  expect(rows[0].amount).toBe('2000');
  expect(issues(rows[0], rows)).toHaveLength(2);
});

it('finds a temporary gap even when the ending balance is positive', () => {
  expect(nextMonthEnd('2025-12-10')).toBe('2026-01-31');
  expect(cashFlow([bill, receipt], plan, { USD }, 'coverage').firstGap).toBeUndefined();
  const late = cashFlow([bill, receipt], plan, { USD }, 'late');
  expect(late.firstGap?.invoice.reference).toBe('B1');
  expect(late.buffer).toBe(50000);
  expect(late.balance).toBe(50000);
  expect(late.timeline[1].date).toBe('2026-02-22');
  expect(cashFlow([bill, receipt], { ...plan, delayDays: 30 }, { USD }, 'late').receipts).toBe(0);
});

it('checks matching historical windows and refuses missing or stale FX', () => {
  expect(cashFlow([bill], plan, { USD }, 'fx').bills).toBe(750000);
  expect(() => cashFlow([bill], plan, {}, 'coverage')).toThrow('USD');
  expect(() => cashFlow([bill], plan, { USD: { ...USD, freshness: 'older_than_expected' } }, 'fx')).toThrow('USD');
});
