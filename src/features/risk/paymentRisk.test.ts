import { paymentRisk } from './paymentRisk';

const row = (date: string, value: number) => ({ date, value });

it('compares calendar months, clamps month ends and excludes incomplete periods', () => {
  const result = paymentRisk([
    row('2024-01-31', 1.30), row('2024-02-29', 1.35),
    row('2024-03-28', 1.25), row('2024-04-01', 1.40),
  ], 5000, 1);
  expect(result).toMatchObject({ current: 700000, extra: 25000, stressed: 725000 });
  expect(result?.worst.finish.date).toBe('2024-02-29');
});

it('uses the previous published rate for a weekend and ignores downward moves', () => {
  const result = paymentRisk([
    row('2025-02-28', 1.41), row('2025-05-28', 1.38),
    row('2025-05-30', 1.30), row('2025-08-29', 1.37), row('2025-09-02', 1.45),
  ], 5000, 3);
  expect(result?.worst.finish.date).toBe('2025-08-29');
  expect(result?.extra).toBe(35000);
  expect(paymentRisk([row('2025-01-01', 1.5), row('2025-04-01', 1.4)], 5000, 3)?.extra).toBe(0);
});

it('rejects incomplete windows and gaps longer than four days', () => {
  expect(paymentRisk([row('2025-01-02', 1), row('2025-02-03', 2)], 5000, 3)).toBeNull();
  expect(paymentRisk([row('2025-01-02', 1), row('2025-05-01', 2)], 5000, 3)).toBeNull();
});
