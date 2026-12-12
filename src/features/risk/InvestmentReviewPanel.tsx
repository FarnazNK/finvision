import { useState } from 'react';
import styled from 'styled-components';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { seedHoldings } from '@/services/seed';
import { simulateHistory } from '@/services/priceModel';
import { API_BASE_URL } from '@/services/apiConfig';
const schema = z.object({
  inputHash: z.string(), status: z.string(), approval: z.string(),
  quality: z.object({ passed: z.boolean(), errors: z.array(z.string()), warnings: z.array(z.string()), observations: z.number(), assets: z.number() }),
  policy: z.array(z.object({ rule: z.string(), observed: z.number(), limit: z.number(), passed: z.boolean() })),
  scenarios: z.array(z.object({ name: z.string(), portfolioReturn: z.number() })),
});
const pct = (v: number) => (v * 100).toFixed(2) + '%';
export function InvestmentReviewPanel() {
  const [report, setReport] = useState<z.infer<typeof schema>>();
  const [raw, setRaw] = useState<unknown>();
  const [reportDate, setReportDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(30);
  async function run() {
    setBusy(true); setReport(undefined); setRaw(undefined); setError('');
    try {
      const history = simulateHistory(seedHoldings);
      const dates = history.dates.map(d => new Date(d).toISOString().slice(0, 10));
      const total = seedHoldings.reduce((sum, h) => sum + h.quantity * h.price, 0);
      const prices = Object.fromEntries(seedHoldings.map((h, i) => [h.symbol, history.prices.map(row => row[i])]));
      const weights = Object.fromEntries(seedHoldings.map(h => [h.symbol, h.quantity * h.price / total]));
      const equity = Object.fromEntries(seedHoldings.filter(h => h.assetClass === 'equity').map(h => [h.symbol, -.2]));
      const bond = Object.fromEntries(seedHoldings.filter(h => h.assetClass === 'fixed_income').map(h => [h.symbol, -.1]));
      const response = await fetch(API_BASE_URL + '/api/investment/review', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dates, asOf: dates[dates.length - 1], dataSource: 'synthetic', prices, weights, maxPositionWeight: limit / 100,
          scenarios: [{ name: 'Equity shock −20%', shocks: equity }, { name: 'Bond price shock −10%', shocks: bond }, { name: 'Combined shock', shocks: { ...equity, ...bond } }] }) });
      if (!response.ok) throw new Error('Review failed');
      const result: unknown = await response.json();
      setReport(schema.parse(result)); setRaw(result); setReportDate(dates[dates.length - 1]);
    } catch { setError('Review unavailable. No substitute results have been generated.'); }
    finally { setBusy(false); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(raw, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'finvision-synthetic-review.json'; link.click(); URL.revokeObjectURL(url);
  }
  function downloadSummary() {
    if (!report) return;
    const text = [
      'FINVISION | INVESTMENT COMMITTEE REVIEW', 'Fixed synthetic USD example; not the edited Portfolio Lab allocation.',
      'Data through: ' + reportDate, 'Status: ' + report.status.replace(/_/g, ' '),
      'Data quality: ' + (report.quality.passed ? 'Passed input checks' : 'Blocked') + ' | ' + report.quality.assets + ' assets | ' + report.quality.observations + ' observations',
      ...report.quality.errors.map(e=>'Error: '+e), ...report.quality.warnings.map(w=>'Warning: '+w),
      '', 'POLICY CHECKS', ...report.policy.map(p=>p.rule.replace(/_/g,' ') + ': observed ' + pct(p.observed) + '; limit ' + pct(p.limit) + '; ' + (p.passed?'Pass':'Exception')),
      '', 'SCENARIOS', ...report.scenarios.map(s=>s.name + ': ' + pct(s.portfolioReturn)),
      '', 'Approval status: ' + report.approval.replace(/_/g,' '), 'Human review required. No trades authorized. Not investment advice.',
      'Input fingerprint: ' + report.inputHash,
    ].join('\n');
    const url = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}));
    const link = document.createElement('a'); link.href=url; link.download='finvision-synthetic-review.txt'; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <Card title="Investment committee review" description="Synthetic USD example · data quality, policy exceptions and scenarios · human approval required">
    <Content>
      <label>Position limit: {limit}% <input type="range" min="5" max="100" value={limit} disabled={busy} onChange={e => {setLimit(Number(e.target.value));setReport(undefined);setRaw(undefined);}} /></label>
      <Button disabled={busy} onClick={() => { void run(); }}>{busy ? 'Running review…' : 'Run investment review'}</Button>
      {error && <p role="alert">{error}</p>}
      {report && <>
        <h3>{report.status.replace(/_/g, ' ')}</h3>
        <p>Data quality: {report.quality.passed ? 'Passed input checks' : 'Blocked'} · {report.quality.assets} assets · {report.quality.observations} observations</p>
        {report.quality.errors.map(e => <p key={e} role="alert">{e}</p>)}
        {report.quality.warnings.map(w => <p key={w}>{w}</p>)}
        <h3>Policy checks</h3><table><thead><tr><th>Rule</th><th>Observed</th><th>Limit</th><th>Result</th></tr></thead><tbody>{report.policy.map(p => <tr key={p.rule}><td>{p.rule.replace(/_/g, ' ')}</td><td>{pct(p.observed)}</td><td>{pct(p.limit)}</td><td>{p.passed ? 'Pass' : 'Exception'}</td></tr>)}</tbody></table>
        <h3>Scenario results</h3>{report.scenarios.map(s => <p key={s.name}>{s.name}: <strong>{pct(s.portfolioReturn)}</strong></p>)}
        <p>Approval: human review required. No orders or trades are authorized.</p>
        <details><summary>Reproducibility fingerprint</summary><code>{report.inputHash}</code></details>
        <Button onClick={downloadSummary}>Export readable review (TXT)</Button>
        <Button onClick={download}>Export review report (JSON)</Button>
      </>}
    </Content>
  </Card>;
}
const Content = styled.div`
  display: grid; gap: 12px;
  table { width: 100%; font-size: 13px; border-collapse: collapse; }
  th, td { text-align: left; padding: 6px; border-bottom: 1px solid ${({ theme }) => theme.color.border}; }
  code { overflow-wrap: anywhere; }
  p { font-size: 14px; color: ${({ theme }) => theme.color.textMuted}; }
`;
const Button = styled.button`
  justify-self: start; padding: 10px 16px; background: ${({ theme }) => theme.color.primary}; color: ${({ theme }) => theme.color.primaryText}; border: 0; border-radius: 8px; cursor: pointer;
  &:disabled { opacity: .6; cursor: wait; }
`;
