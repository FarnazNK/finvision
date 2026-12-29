import styled, { useTheme } from 'styled-components';
import type { Forecast } from './forecast';

const W = 760;
const H = 270;
const PAD = { left: 52, right: 14, top: 12, bottom: 30 };
const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const Frame = styled.div`overflow-x: auto; svg { display: block; width: 100%; min-width: 520px; height: auto; } text { font-family: ${({ theme }) => theme.font.mono}; font-size: 11px; }`;

export function BalanceChart({ result, minimum, today }: { result: Forecast; minimum: number; today: string }) {
  const { color } = useTheme();
  const points = [{ date: today, balance: result.opening }, ...result.rows];
  const start = Date.parse(today);
  const span = Math.max(1, Date.parse(points[points.length - 1].date) - start);
  const values = [...points.map(p => p.balance), minimum, 0];
  const raw = (Math.max(...values) - Math.min(...values)) / 4 || 100;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= raw) ?? raw;
  const low = Math.floor(Math.min(...values) / step) * step;
  const high = Math.max(low + step, Math.ceil(Math.max(...values) / step) * step);
  const x = (iso: string) => PAD.left + (Date.parse(iso) - start) / span * (W - PAD.left - PAD.right);
  const y = (cents: number) => PAD.top + (high - cents) / (high - low) * (H - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const path = points.map((p, i) => i ? `H${x(p.date)}V${y(p.balance)}` : `M${x(p.date)},${y(p.balance)}`).join('');
  let lastX = -100;
  const label = (cents: number) => Math.abs(cents) >= 100000 ? `${+(cents / 100000).toFixed(1)}K` : String(cents / 100);
  return <Frame tabIndex={0} role="region" aria-label="Balance over time">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Balance from ${day(today)} to ${day(points[points.length - 1].date)}. The day-by-day table has every value.`}>
      {ticks.map(tick => <g key={tick}>
        <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke={color.chartGrid} />
        <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fill={color.textMuted}>{label(tick)}</text>
      </g>)}
      <line x1={PAD.left} x2={W - PAD.right} y1={y(minimum)} y2={y(minimum)} stroke={color.danger} strokeDasharray="5 4" />
      <path d={path} fill="none" stroke={color.primary} strokeWidth="2.2" />
      {points.map((p, i) => <circle key={i} cx={x(p.date)} cy={y(p.balance)} r="3.6" fill={p.balance < minimum ? color.danger : color.primary} />)}
      {points.map((p, i) => {
        const at = x(p.date);
        if (at - lastX < 58) return null;
        lastX = at;
        return <text key={i} x={at} y={H - 8} textAnchor={i === 0 ? 'start' : at > W - 50 ? 'end' : 'middle'} fill={color.textMuted}>{day(p.date)}</text>;
      })}
    </svg>
  </Frame>;
}
