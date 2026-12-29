import { fetchDataset } from '@/services/marketDatasets';
import { investigate, exampleInvoices, type Choose } from './investigate';
import type { Invoice } from './invoices';

jest.mock('@/services/marketDatasets', () => ({ fetchDataset: jest.fn() }));
jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));

const plan = { today: '2026-12-01', through: '2026-12-31', opening: 100000, delayDays: 14, delayedRef: '' };
const row = (reference: string, direction: string, amount: string, due: string, currency = 'CAD'): Invoice =>
  ({ reference, direction, amount, currency, due, source: 'test' });
// The same plans as automation/tests/test_agent.py.
const atRisk = [row('SUP-9', 'bill', '5000', '2026-12-15'), row('ACME-77', 'receipt', '4500', '2026-12-10'),
  row('TINY-3', 'receipt', '20', '2026-12-11')];
const short = [row('SUP-2', 'bill', '100', '2026-12-05'), row('RENT-1', 'bill', '1500', '2026-12-08'),
  row('ACME-77', 'receipt', '2000', '2026-12-15')];
const signal = new AbortController().signal;
const script = (...replies: (string | null)[]) => jest.fn<ReturnType<Choose>, Parameters<Choose>>(async () => replies.shift() ?? null);
const usd = (values: number[]) => ({
  series: 'FXUSDCAD', source: 'Bank of Canada', frequency: 'daily', freshness: 'recent', sourceUrl: '',
  observations: values.map((value, i) => ({ date: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10), value })),
});

it('lets the model choose the path from earlier outcomes', async () => {
  const choose = script('late_R1', 'finish');
  const seen: number[] = [];
  const report = await investigate(atRisk, plan, signal, steps => seen.push(steps.length), choose);
  expect(report.steps.map(s => [s.action, s.by])).toEqual(
    [['check_plan', 'Code'], ['late_all', 'Code'], ['late_R1', 'AI'], ['finish', 'AI']]);
  expect(choose.mock.calls[0][1]).toEqual(['late_R1', 'late_R2', 'finish']);
  expect(seen).toEqual([1, 2, 3, 4]);
  expect(report).toMatchObject({ status: 'at_risk', proposal: 'Confirm the payment date of ACME-77 with the customer.' });
});

it('looks for a fix when the plan is already short', async () => {
  const choose = script('extend_B2', 'finish');
  const report = await investigate(short, plan, signal, undefined, choose);
  expect(choose.mock.calls[0][1]).toEqual(['extend_B1', 'extend_B2', 'finish']);
  expect(report).toMatchObject({ status: 'short', proposal: 'Ask the supplier of RENT-1 for 14 more days.' });
  expect(report.findings[0]).toContain('600.00');
});

it('finishes by code when the model is off, and never runs a check that is not allowed', async () => {
  const off = script(null);
  const byCode = await investigate(atRisk, plan, signal, undefined, off);
  expect(off).toHaveBeenCalledTimes(1);
  expect(byCode.steps.every(s => s.by === 'Code')).toBe(true);
  expect(byCode.proposal).toBe('Confirm the payment date of ACME-77 with the customer.');
  const bad = await investigate(atRisk, plan, signal, undefined, script('extend_B1', 'finish'));
  expect(bad.steps[2]).toMatchObject({ action: 'late_R1', by: 'Code' });
});

it('sends the model labels only, and at most four times', async () => {
  const many = [row('SECRET-1', 'bill', '4321.09', '2026-12-15'),
    ...Array.from({ length: 9 }, (_, i) => row(`CLIENT-${i}`, 'receipt', '987.65', '2026-12-10'))];
  const choose = script('late_R1', 'late_R2', 'late_R3', 'late_R4', 'late_R5');
  const report = await investigate(many, plan, signal, undefined, choose);
  expect(choose).toHaveBeenCalledTimes(4);
  expect(report.steps).toHaveLength(8);
  expect(JSON.stringify(choose.mock.calls)).not.toMatch(/SECRET|CLIENT|4321|987|2026|CAD/);
});

it('says so when the exchange-rate check cannot run', async () => {
  jest.mocked(fetchDataset).mockResolvedValue(usd([1.4, 1.4]) as never);
  const report = await investigate([row('US-1', 'bill', '100', '2026-12-15', 'USD')], plan, signal, undefined, script());
  expect(report.steps.map(s => s.action)).toEqual(['check_plan', 'rates_rise']);
  expect(report.findings[1]).toContain('could not run');
});

it.each([1.3, 1.45])('has an example that is at risk because of one customer, at a rate of %s', async rate => {
  jest.mocked(fetchDataset).mockResolvedValue(usd(Array.from({ length: 60 }, () => rate)) as never);
  const { rows } = exampleInvoices(plan.today);
  const report = await investigate(rows, { ...plan, opening: 500000 }, signal, undefined, script());
  expect(report).toMatchObject({ status: 'at_risk', proposal: 'Confirm the payment date of ACME-77 with the customer.' });
});
