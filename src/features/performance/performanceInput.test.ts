import { buildPerformanceInput } from './performanceInput';

const curve = Array.from({ length: 60 }, (_, i) => ({
  t: Date.UTC(2026, 0, 1) + i * 86_400_000,
  value: 100_000 * (1 + 0.002 * i + 0.01 * Math.sin(i)),
}));

describe('buildPerformanceInput', () => {
  it('samples periodically, keeps the last point and starts with a zero flow', () => {
    const input = buildPerformanceInput(curve, [{ period: 1, amount: 5_000 }], 21);
    expect(input.dates).toEqual(['2026-01-01', '2026-01-22', '2026-02-12', '2026-03-01']);
    expect(input.flows).toEqual([0, 5_000, 0, 0]);
    expect(input.values).toHaveLength(4);
  });

  it('produces valuations whose time-weighted return equals the market return', () => {
    const input = buildPerformanceInput(curve, [{ period: 1, amount: 5_000 }, { period: 2, amount: -2_000 }], 21);
    const twr = input.values.slice(1).reduce((acc, v, k) => acc * ((v - input.flows[k + 1]) / input.values[k]), 1) - 1;
    expect(twr).toBeCloseTo(curve[59].value / curve[0].value - 1, 10);
  });

  it('ignores flows outside the sampled periods', () => {
    const input = buildPerformanceInput(curve, [{ period: 0, amount: 1 }, { period: 99, amount: 1 }], 21);
    expect(input.flows.every((f) => f === 0)).toBe(true);
  });

  it('rejects a curve with fewer than two points', () => {
    expect(() => buildPerformanceInput(curve.slice(0, 1))).toThrow();
  });
});
