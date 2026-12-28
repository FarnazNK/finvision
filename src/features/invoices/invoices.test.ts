import { blankInvoice, csvInvoices, invoiceText, issues } from './invoices';
import { cashFlow, compareReceipts, nextMonthEnd } from './cashFlow';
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

it('isolates the critical receipt even when a larger receipt arrives after the supplier bill', () => {
  const later = { ...receipt, reference: 'R2', amount: '9000', due: '2026-02-20' };
  const rows = [later, bill, receipt];
  const base = cashFlow(rows, plan, { USD }, 'coverage');
  const [critical, other] = compareReceipts(rows, { ...plan, delayedRef: 'R2' }, { USD }, base);
  expect(critical.receipt.invoice.reference).toBe('R1');
  expect(critical.affected?.invoice.reference).toBe('B1');
  expect(critical.additional).toBe(50000);
  expect(other.additional).toBe(0);
  expect(other.delayedUntil).toBe('2026-03-06');
  expect(other.scenario.receipts).toBe(100000);
});

it('counts only the increase over an existing cash gap and handles ties', () => {
  const rows = [bill, receipt, { ...receipt, reference: 'R2' }];
  const limited = { ...plan, opening: 400000 };
  const base = cashFlow(rows, limited, { USD }, 'coverage');
  expect(base.buffer).toBe(100000);
  expect(compareReceipts(rows, limited, { USD }, base).map(item => item.additional)).toEqual([100000, 100000]);
  expect(() => compareReceipts([bill], plan, { USD }, cashFlow([bill], plan, { USD }, 'coverage')))
    .toThrow('customer receipt');
});
