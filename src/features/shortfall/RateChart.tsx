import { useState } from 'react';
import styled, { useTheme } from 'styled-components';
import type { Dataset } from '@/services/marketDatasets';
import { CURRENCY_NAMES } from '@/services/fxRates';
import { PanelHead, Panel, Picker, Small } from './ui';

const W = 520;
const H = 120;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const Line = styled.svg`display: block; width: 100%; height: auto;`;

/** The last 90 days of one currency, for context beside a foreign bill. */
export function RateChart({ rates, codes, preferred }: { rates: Record<string, Dataset>; codes: string[]; preferred?: string }) {
  const { color } = useTheme();
  const [chosen, setChosen] = useState('');
  const code = codes.includes(chosen) ? chosen : preferred ?? codes[0];
  const all = rates[code]?.observations ?? [];
  if (all.length < 2) return null;
  const last = all[all.length - 1];
  const from = Date.parse(last.date) - 90 * 86400000;
  const rows = all.filter(row => Date.parse(row.date) >= from);
  const values = rows.map(row => row.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (iso: string) => (Date.parse(iso) - Date.parse(rows[0].date)) / (Date.parse(last.date) - Date.parse(rows[0].date)) * (W - 12) + 6;
  const y = (value: number) => 8 + (high - value) / (high - low || 1) * (H - 16);
  const change = (last.value / rows[0].value - 1) * 100;
  return <Panel aria-labelledby="rate-title">
    <PanelHead><h2 id="rate-title">{CURRENCY_NAMES[code]}, last 90 days</h2>
      {codes.length > 1 && <Picker aria-label="Currency to show" style={{ width: 'auto' }} value={code} onChange={e => setChosen(e.target.value)}>
        {codes.map(item => <option key={item}>{item}</option>)}</Picker>}</PanelHead>
    <Line viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`1 ${code} went from CA$${rows[0].value} on ${day(rows[0].date)} to CA$${last.value} on ${day(last.date)}.`}>
      <path d={rows.map((row, i) => `${i ? 'L' : 'M'}${x(row.date).toFixed(1)},${y(row.value).toFixed(1)}`).join('')} fill="none" stroke={color.primary} strokeWidth="2" />
      <circle cx={x(last.date)} cy={y(last.value)} r="3.5" fill={color.primary} />
    </Line>
    <Small>1 {code} costs CA${last.value}, {Math.abs(change).toFixed(1)}% {change >= 0 ? 'more' : 'less'} than on {day(rows[0].date)}. Lowest CA${low}, highest CA${high}. Past moves do not predict the next one.</Small>
  </Panel>;
}
