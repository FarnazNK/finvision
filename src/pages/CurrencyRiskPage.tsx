import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { Button, SegmentedControl } from '@/components/primitives';
import { agrees, parseQ, riskFigures, type QResult } from '@/features/shortfall/currencyRisk';
import { FieldLabel, Intro, Label, Page, Panel, PanelHead, Picker, Problem, Row, Scroll, Small } from '@/features/shortfall/ui';
import { CurrencyRiskCard } from '@/features/risk/CurrencyRiskCard';
import { KdbCheckCard } from '@/features/risk/KdbCheckCard';
import { PaymentRiskCard, usePaymentForm } from '@/features/risk/PaymentRiskCard';
import { CURRENCY_NAMES } from '@/services/fxRates';
import { useRates } from '@/services/useRates';
import script from '../../market_lab/q/crosscheck.q?raw';

const percent = (value: number) => `${(value * 100).toFixed(2)}%`;
const signed = (value: number) => (value >= 0 ? '+' : '−') + percent(Math.abs(value));
const Steps = styled.ol`
  display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
  li { display: grid; gap: 10px; align-content: start; min-width: 0; padding: 14px; background: ${({ theme }) => theme.color.surfaceAlt}; font-size: 14px; }
  code { display: block; overflow-x: auto; padding: 10px; background: ${({ theme }) => theme.color.primary}; color: ${({ theme }) => theme.color.primaryText}; font-size: 13px; }
  textarea { width: 100%; min-height: 64px; padding: 8px; font-family: ${({ theme }) => theme.font.mono}; font-size: 13px; color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surface}; border: 1px solid ${({ theme }) => theme.color.borderStrong}; }
`;

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CurrencyRiskPage() {
  const { rates, failed, retry } = useRates();
  const [days, setDays] = useState(250);
  const [pasted, setPasted] = useState('');
  const [checked, setChecked] = useState<QResult[]>();
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'owe' | 'hold'>('owe');
  const form = usePaymentForm();
  const table = useMemo(() => Object.entries(rates ?? {}).flatMap(([code, data]) => {
    const rows = data.observations.slice(-(days + 1));
    return rows.length > 2 ? [{ code, rows, figures: riskFigures(rows.map(row => row.value)) }] : [];
  }), [rates, days]);
  const status = (code: string) => {
    const q = checked?.find(row => row.cur === code);
    const ours = table.find(row => row.code === code);
    return !q || !ours ? 'Not checked' : agrees(ours.figures, q) ? 'Matches' : 'Different';
  };
  const matches = table.filter(row => status(row.code) === 'Matches').length;
  function compare() {
    try { setChecked(parseQ(pasted)); setError(''); } catch (err) { setChecked(undefined); setError((err as Error).message); }
  }
  const first = table[0]?.rows;

  return <Page>
    <header><h1>Currency risk</h1>
      <Intro>How far each rate has fallen, climbed and swung. Rates are Canadian dollars per one unit of the foreign currency: a rise makes your
        foreign bills dearer, and a drop makes foreign payments to you worth less.</Intro></header>
    <Panel aria-labelledby="risk-title">
      <PanelHead><div><h2 id="risk-title">Drop, rise and volatility</h2>
        {first && <Small>Bank of Canada, {first[0].date} to {first[first.length - 1].date}</Small>}</div>
        <FieldLabel>Period<Picker value={days} onChange={e => { setDays(Number(e.target.value)); setChecked(undefined); }}>
          <option value={250}>Last 250 business days</option><option value={125}>Last 125 business days</option><option value={60}>Last 60 business days</option></Picker></FieldLabel></PanelHead>
      {failed ? <Row><Problem>Bank of Canada rates could not be loaded.</Problem><Button size="sm" variant="secondary" onClick={retry}>Try again</Button></Row>
        : !table.length ? <Small role="status">Loading rates…</Small>
        : <Scroll tabIndex={0} role="region" aria-label="Currency risk figures"><table>
          <thead><tr><th>Currency</th><th>Latest rate</th><th>Over the period</th><th>Largest drop</th><th>Largest rise</th><th>Volatility / yr</th><th className="text">kdb+/q</th></tr></thead>
          <tbody>{table.map(({ code, figures }) => <tr key={code}><td><strong>{code}</strong> {CURRENCY_NAMES[code]}</td><td>{figures.latest}</td><td>{signed(figures.change)}</td>
            <td>{percent(figures.drop)}</td><td>{percent(figures.rise)}</td><td>{percent(figures.vol)}</td><td className="text">{status(code)}</td></tr>)}</tbody>
        </table></Scroll>}
      <Small>Volatility is the sample deviation of daily returns, scaled to 252 trading days. The past does not predict what rates will do.</Small>
    </Panel>
    <KdbCheckCard />
    <Panel aria-labelledby="q-title">
      <h2 id="q-title">Cross-check in kdb+/q</h2>
      <Small>Recompute the table above in kdb+ from the same rates, then paste q’s output here. Figures agree when they differ by less than one part in a million.</Small>
      <Steps>
        <li><Label>Step 1</Label><p>Save both files in one folder.</p><Row>
          <Button size="sm" variant="secondary" disabled={!table.length} onClick={() => save('boc_rates.csv', 'cur,date,rate\n' +
            table.flatMap(({ code, rows }) => rows.map(row => `${code},${row.date},${row.value}`)).join('\n') + '\n')}>boc_rates.csv</Button>
          <Button size="sm" variant="secondary" onClick={() => save('crosscheck.q', script)}>crosscheck.q</Button></Row></li>
        <li><Label>Step 2</Label><p>Run the script in that folder. It prints one line.</p><code>q crosscheck.q boc_rates.csv</code></li>
        <li><Label>Step 3</Label><label htmlFor="q-output">Paste the line q printed</label>
          <textarea id="q-output" value={pasted} onChange={e => setPasted(e.target.value)} placeholder='[{"cur":"USD","n":250,"vol":0.04,"drop":0.03,"rise":0.07}]' />
          <div><Button size="sm" disabled={!pasted.trim() || !table.length} onClick={compare}>Compare</Button></div></li>
      </Steps>
      {error ? <Problem role="alert">{error}</Problem> : <Small role="status">{checked ? `${matches} of ${table.length} currencies match q.`
        : 'Not cross-checked yet. This site calculates in your browser and does not run kdb+.'}</Small>}
    </Panel>
    <div><SegmentedControl label="Test an amount" value={mode} onChange={setMode} options={[{ value: 'owe', label: 'I owe money' }, { value: 'hold', label: 'I hold money' }]} /></div>
    {mode === 'owe' ? <PaymentRiskCard form={form} /> : <CurrencyRiskCard />}
  </Page>;
}
