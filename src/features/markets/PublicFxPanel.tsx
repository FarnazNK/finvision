import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/primitives';
import { fetchPublicFx } from '@/services/marketClient';
import type { PublicFxHistory, PublicFxSeries } from '@/services/schemas';

export function PublicFxPanel() {
  const [series, setSeries] = useState<PublicFxSeries>('FXUSDCAD');
  const [days, setDays] = useState<30 | 90 | 365>(90);
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: PublicFxHistory; error?: boolean }>();
  const key = series + ':' + days + ':' + request;
  const data = result?.key === key ? result.data : undefined;
  const error = result?.key === key && result.error;
  useEffect(() => {
    const controller = new AbortController();
    void fetchPublicFx(series, days, controller.signal).then(
      (value) => { if (!controller.signal.aborted) setResult({ key, data: value }); },
      () => { if (!controller.signal.aborted) setResult({ key, error: true }); },
    );
    return () => controller.abort();
  }, [series, days, key]);

  return (
    <Card title="Published FX rates" description="Daily indicative exchange rates · Bank of Canada · not a live trading feed">
      <Panel>
        <Controls>
          <label>Currency pair
            <select value={series} onChange={(e) => setSeries(e.target.value as PublicFxSeries)}>
              <option value="FXUSDCAD">USD/CAD</option>
              <option value="FXEURCAD">EUR/CAD</option>
              <option value="FXGBPCAD">GBP/CAD</option>
            </select>
          </label>
          <label>History
            <select value={days} onChange={(e) => setDays(Number(e.target.value) as 30 | 90 | 365)}>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
              <option value={365}>1 year</option>
            </select>
          </label>
          <button type="button" disabled={!data && !error} onClick={() => setRequest((v) => v + 1)}>Refresh</button>
        </Controls>
        {error && <p role="alert">Published FX data is unavailable. No simulated rates are substituted.</p>}
        {!data && !error && <p role="status">Loading published observations…</p>}
        {data && <>
          <h3>1 {data.baseCurrency} = {data.observations[data.observations.length - 1].value.toFixed(4)} CAD</h3>
          <p>Observation date: {data.asOf} · Age: {data.ageDays} calendar days · {data.observations.length} observations</p>
          {data.freshness === 'older_than_4_days' && <p role="alert">Latest observation is more than four calendar days old; check source freshness.</p>}
          <p>Retrieved: {new Date(data.fetchedAt).toLocaleString()} · {data.cacheHit ? 'Cached response' : 'Provider response'}</p>
          <ChartArea aria-label="Published exchange rate history">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={data.observations} margin={{ top: 10, right: 8, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" minTickGap={35} tick={{ fontSize: 11 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} width={62} />
                <Tooltip />
                <Line type="linear" dataKey="value" name="CAD per foreign currency unit" stroke="#5389dd" dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartArea>
          <details><summary>View observations</summary>
            <table><thead><tr><th>Date</th><th>CAD per {data.baseCurrency}</th></tr></thead><tbody>
              {data.observations.map((row) => <tr key={row.date}><td>{row.date}</td><td>{row.value}</td></tr>)}
            </tbody></table>
          </details>
          <p>Explicit missing values in the full one-year fetch: {data.missingInFullFetch}. No missing dates are filled; chart spacing represents observations, not elapsed calendar time.</p>
        </>}
        <p>Source: <a href="https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/" target="_blank" rel="noreferrer">Bank of Canada</a>. Normalized and plotted by FinVision; indicative rates for analytical purposes only. <a href="https://www.bankofcanada.ca/terms/" target="_blank" rel="noreferrer">Source terms</a>.</p>
      </Panel>
    </Card>
  );
}

const Panel = styled.div`
  display: grid;
  gap: 12px;
  min-width: 0;
  p { color: ${({ theme }) => theme.color.textMuted}; font-size: 14px; overflow-wrap: anywhere; }
  table { width: 100%; font-size: 13px; border-collapse: collapse; }
  th, td { text-align: left; padding: 5px; border-bottom: 1px solid ${({ theme }) => theme.color.border}; }
  a { text-decoration: underline; }
`;
const Controls = styled.div`
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: end;
  label { display: grid; gap: 4px; font-size: 13px; }
  select, button { padding: 8px; border: 1px solid ${({ theme }) => theme.color.border}; border-radius: 6px; color: ${({ theme }) => theme.color.text}; background: ${({ theme }) => theme.color.surface}; }
`;
const ChartArea = styled.div`min-width: 0; width: 100%;`;
