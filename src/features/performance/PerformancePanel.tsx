import { useState } from 'react';
import styled from 'styled-components';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { seedHoldings } from '@/services/seed';
import { simulateHistory } from '@/services/priceModel';
import { API_BASE_URL } from '@/services/apiConfig';
import { buildPerformanceInput, type PerformanceInput } from './performanceInput';

export const performanceSchema = z.object({
  timeWeightedReturn: z.number(),
  moneyWeightedAnnualReturn: z.number().nullable(),
  xirrUnavailableReason: z.string().nullable(),
  periodReturns: z.array(z.number()),
});
const pct = (v: number) => (v * 100).toFixed(2) + '%';
const money = (v: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);

export function PerformancePanel() {
  const [report, setReport] = useState<z.infer<typeof performanceSchema>>();
  const [input, setInput] = useState<PerformanceInput>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    setBusy(true); setReport(undefined); setInput(undefined); setError('');
    try {
      const body = buildPerformanceInput(simulateHistory(seedHoldings).curve);
      const response = await fetch(API_BASE_URL + '/api/investment/performance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error('Performance request failed');
      setReport(performanceSchema.parse(await response.json()));
      setInput(body);
    } catch {
      setError('Performance results are unavailable. No substitute results have been generated.');
    } finally { setBusy(false); }
  }
  const flows = input ? input.flows.map((f, i) => ({ date: input.dates[i], flow: f, value: input.values[i] })).filter((r) => r.flow !== 0) : [];
  return <Card title="Performance after cash flows" description="Synthetic USD account · simulated prices with illustrative deposits and withdrawals · not investment advice">
    <Content>
      <Button type="button" disabled={busy} onClick={() => { void run(); }}>{busy ? 'Calculating…' : 'Calculate TWR and XIRR'}</Button>
      {error && <p role="alert">{error}</p>}
      {report && input && <>
        <Metrics>
          <div><dt>Time-weighted return (over the displayed period)</dt><dd>{pct(report.timeWeightedReturn)}</dd></div>
          <div><dt>Money-weighted return (XIRR, annualized)</dt><dd>{report.moneyWeightedAnnualReturn === null ? 'Unavailable' : pct(report.moneyWeightedAnnualReturn)}</dd></div>
          <div><dt>Valuation periods</dt><dd>{report.periodReturns.length}</dd></div>
        </Metrics>
        {report.xirrUnavailableReason && <p>XIRR unavailable: {report.xirrUnavailableReason}.</p>}
        <p>Time-weighted return removes the effect of deposits and withdrawals and measures the investments. Money-weighted return (XIRR) includes their timing and expresses the investor&apos;s return as an annual rate.</p>
        <h3>External cash flows</h3>
        <table><thead><tr><th>Date</th><th>Flow</th><th>Account value after flow</th></tr></thead>
          <tbody>{flows.map((r) => <tr key={r.date}><td>{r.date}</td><td>{money(r.flow)}</td><td>{money(r.value)}</td></tr>)}</tbody></table>
        <details><summary>Period returns</summary><table><thead><tr><th>Period ending</th><th>Return</th></tr></thead>
          <tbody>{report.periodReturns.map((r, i) => <tr key={input.dates[i + 1]}><td>{input.dates[i + 1]}</td><td>{pct(r)}</td></tr>)}</tbody></table></details>
      </>}
    </Content>
  </Card>;
}

const Content = styled.div`
  display: grid; gap: 12px;
  h3 { margin-top: 8px; font-weight: 600; }
  p { font-size: 14px; color: ${({ theme }) => theme.color.textMuted}; }
  table { width: 100%; font-size: 13px; border-collapse: collapse; }
  th, td { text-align: left; padding: 6px; border-bottom: 1px solid ${({ theme }) => theme.color.border}; }
`;
const Metrics = styled.dl`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px;
  div { padding: 12px; border: 1px solid ${({ theme }) => theme.color.border}; border-radius: 10px; }
  dt { font-size: 12px; color: ${({ theme }) => theme.color.textMuted}; }
  dd { margin: 4px 0 0; font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
`;
const Button = styled.button`
  justify-self: start; padding: 10px 16px; background: ${({ theme }) => theme.color.primary}; color: ${({ theme }) => theme.color.primaryText}; border: 0; border-radius: 8px; cursor: pointer;
  &:disabled { opacity: .6; cursor: wait; }
`;
