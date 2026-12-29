import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { amountText, EntriesPanel, Kind, shortDay } from '@/features/ledger/EntriesPanel';
import { toCents } from '@/features/ledger/workbook';
import { useWorkbook } from '@/features/ledger/WorkbookContext';
import { BalanceChart } from '@/features/shortfall/BalanceChart';
import { addDays, BASE, expand, forecast, type Entry, type Forecast, type RateTest, type Scenario } from '@/features/shortfall/forecast';
import { RateChart } from '@/features/shortfall/RateChart';
import { FieldLabel, Intro, Label, NumberInput, Page, Panel, PanelHead, Picker, Problem, Row, Scroll, Small, Two, panel } from '@/features/shortfall/ui';
import { WayOutPanel } from '@/features/wayout/WayOutPanel';
import { useRates } from '@/services/useRates';
import { formatMoney } from '@/utils/format';

const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });
const longDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const RATE_NOTES: Record<RateTest, string> = {
  latest: 'Every entry is converted at the most recent Bank of Canada rate.',
  worst: 'Each foreign bill costs as much more as in the worst stretch of the same length in the past year.',
  swing: 'If rates keep moving as much as they did in the past year, a bigger rise than this happens about 1 time in 20.',
  custom: 'Every foreign bill costs this much more.',
};

const Columns = styled.div`
  display: grid; gap: 24px; align-items: start; grid-template-columns: minmax(0, 1fr);
  > div { display: grid; gap: 24px; min-width: 0; }
  @media (min-width: 1100px) { grid-template-columns: minmax(0, 25rem) minmax(0, 1fr); }
`;
const Verdict = styled.section<{ $state: 'ok' | 'short' | 'none' }>`
  ${panel}
  display: grid; gap: 14px; padding: 24px; min-width: 0;
  border: ${({ $state }) => $state === 'none' ? '1px dashed' : '2px solid'};
  border-color: ${({ theme, $state }) => $state === 'ok' ? theme.color.success : $state === 'short' ? theme.color.danger : theme.color.borderStrong};
  background: ${({ theme, $state }) => $state === 'none' ? theme.color.surface
    : `color-mix(in srgb, ${$state === 'ok' ? theme.color.success : theme.color.danger} 13%, ${theme.color.surface})`};
  h2 { font-size: clamp(24px, 3.4vw, 36px); overflow-wrap: anywhere; }
`;
const Figures = styled.dl`
  display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); margin: 0; padding-top: 14px;
  border-top: 1px solid color-mix(in srgb, ${({ theme }) => theme.color.text} 18%, transparent);
  dd { margin: 4px 0 0; font-family: ${({ theme }) => theme.font.mono}; font-weight: 600; font-variant-numeric: tabular-nums; }
`;
const Slider = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) 72px; gap: 12px; align-items: center; input[type=range] { width: 100%; accent-color: ${({ theme }) => theme.color.primary}; }`;

function VerdictCard({ result, changed, empty, period }: { result?: Forecast; changed: boolean; empty: boolean; period: number }) {
  if (!result) return <Verdict $state="none" aria-label="Result"><Label>As things stand</Label>
    <div role="status"><h2>{empty ? 'Nothing to check yet' : 'Waiting for rates'}</h2>
      <p>{empty ? 'Add a bill, a photo of an invoice, or load the example.' : 'Foreign entries need published Bank of Canada rates.'}</p>
      {empty && <Small style={{ marginTop: 6 }}>Not financial advice. The result is an estimate from what you enter.</Small>}</div></Verdict>;
  const { short, lowest } = result;
  return <Verdict $state={short ? 'short' : 'ok'} aria-label="Result">
    <Label>{changed ? 'What if' : 'As things stand'} · next {period} days</Label>
    <div role="status">
      <h2>{short ? `Short by ${cad(short.by)} on ${longDay(short.date)}` : 'Covered'}</h2>
      <p style={{ marginTop: 6 }}>{short ? short.entry ? <>Caused by <strong>{short.entry.name}</strong>. Your balance would be that far below your minimum.</> : 'Your balance is already below your minimum.'
        : <>Your lowest balance is {cad(lowest.balance)} on {longDay(lowest.date)}{lowest.after && `, after ${lowest.after.name}`}.</>}</p>
    </div>
    <Figures>
      <div><Label as="dt">Money in</Label><dd>{cad(result.moneyIn)}</dd></div>
      <div><Label as="dt">Money out</Label><dd>{cad(result.moneyOut)}</dd></div>
      <div><Label as="dt">Lowest point</Label><dd>{cad(lowest.balance)}</dd></div>
      <div><Label as="dt">Ends at</Label><dd>{cad(result.end)}</dd></div>
    </Figures>
  </Verdict>;
}

export function CalculatorPage() {
  const { today, rates, failed, retry } = useRates();
  const { book, sample, unsaved, update } = useWorkbook();
  const { entries, opening, minimum } = book;
  const [scenario, setScenario] = useState<Scenario>(BASE);
  const [period, setPeriod] = useState(90);
  const customers = entries.filter(entry => entry.type === 'receipt');
  const start = toCents(opening);
  const floor = toCents(minimum);
  const changed = scenario.lateDays > 0 || scenario.rates !== 'latest';
  const through = addDays(today, period);
  const dated = useMemo(() => expand(entries, through), [entries, through]);
  const later = entries.filter(entry => entry.due > through).length;

  const run = (what: Scenario, items: Entry[] = dated) => forecast(items, start, floor, today, rates ?? {}, what);
  const { result, problem } = useMemo(() => {
    if (!entries.length) return {};
    if (!Number.isFinite(start) || !Number.isFinite(floor)) return { problem: 'Enter your balance and minimum as amounts from 0 to 1 billion.' };
    if (!rates && dated.some(entry => entry.currency !== 'CAD')) return {};
    try { return { result: forecast(dated, start, floor, today, rates ?? {}, scenario) }; }
    catch (err) { return { problem: err instanceof Error ? err.message : 'This plan could not be checked.' }; }
  }, [entries, dated, start, floor, today, rates, scenario]);

  const usd = rates?.USD;
  const foreign = [...new Set(entries.filter(entry => entry.currency !== 'CAD').map(entry => entry.currency))];
  const shown = foreign.find(code => code === result?.short?.entry?.currency) ?? entries.filter(entry => entry.type === 'bill' && entry.currency !== 'CAD').sort((a, b) => a.due.localeCompare(b.due))[0]?.currency;
  const recent = (shown && rates?.[shown]?.observations) || [];
  const quarter = recent.filter(row => Date.parse(row.date) >= Date.parse(recent[recent.length - 1].date) - 90 * 86400000).map(row => row.value);
  const rate = shown && quarter.length > 1 ? { currency: shown, first: quarter[0], last: quarter[quarter.length - 1], low: Math.min(...quarter), high: Math.max(...quarter) } : undefined;
  const setMoney = (field: 'opening' | 'minimum', value: string) =>
    update(now => ({ ...now, [field]: value, ...(field === 'opening' && { balanceDate: today }) }));
  return <Page>
    <header>
      <h1>Know before a foreign bill leaves you short</h1>
      <Intro>For Canadian businesses that pay bills in US dollars, euros or pounds from a Canadian dollar account.</Intro>
      <div style={{ marginTop: 12 }}>
        {usd ? <Label>Bank of Canada rates as of {longDay(usd.asOf)}</Label>
          : failed ? <Row><Problem>Bank of Canada rates could not be loaded. Canadian dollar entries still work.</Problem>
            <Button size="sm" variant="secondary" onClick={retry}>Try again</Button></Row>
          : <Label>Loading Bank of Canada rates…</Label>}
      </div>
    </header>
    {problem ? <Verdict $state="none"><Problem role="alert">{problem}</Problem></Verdict> : <VerdictCard result={result} changed={changed} empty={!entries.length} period={period} />}
    {result && (sample || result.short?.entry) && <WayOutPanel key={JSON.stringify([entries, book.documents, opening, minimum, scenario, period])} shortId={result.short?.entry?.id}
      facts={{ entries: dated, documents: book.documents, today, through, opening: start, minimum: floor, period, rate, run: items => run(scenario, items), test: run }} />}
    {result?.short && !result.short.entry && <Small>Moving a bill cannot fix this, because your balance today is already below your minimum.</Small>}
    <Columns>
      <div>
        <Panel aria-labelledby="budget-title">
          <h2 id="budget-title">Your bank balance</h2>
          <Two>
            <FieldLabel>In the bank today (CAD)<NumberInput inputMode="decimal" placeholder="0" value={opening} onChange={e => setMoney('opening', e.target.value.trim())} /></FieldLabel>
            <FieldLabel>Minimum to keep (CAD)<NumberInput inputMode="decimal" placeholder="0" value={minimum} onChange={e => setMoney('minimum', e.target.value.trim())} />
              <Small as="span">Going below this counts as short.</Small></FieldLabel>
          </Two>
          {book.balanceDate && book.balanceDate < today && <Problem>You last updated this balance on {longDay(book.balanceDate)}. Check that it is still right.</Problem>}
          <Small>{unsaved ? 'Your browser did not allow saving, so this will be gone when you close the page.'
            : sample ? 'These are made-up companies. The example is not saved.' : 'Saved in this browser only. Anyone who uses this browser can see it.'}</Small>
        </Panel>
        <EntriesPanel today={today} rates={rates} />
      </div>
      <div>
        {result && <Panel aria-labelledby="chart-title"><PanelHead><h2 id="chart-title">Balance over time</h2>
            <Picker aria-label="Period" style={{ width: 'auto' }} value={period} onChange={e => setPeriod(Number(e.target.value))}>
              <option value={30}>Next 30 days</option><option value={60}>Next 60 days</option><option value={90}>Next 90 days</option></Picker></PanelHead>
          <BalanceChart result={result} minimum={floor} today={today} />
          <Small>Dashed line: your minimum.{later > 0 && ` ${later} ${later === 1 ? 'entry is' : 'entries are'} due after this period and not counted.`}</Small></Panel>}
        <Panel aria-labelledby="what-if-title">
          <PanelHead><h2 id="what-if-title">What if…</h2><Button size="sm" variant="ghost" disabled={!changed && !scenario.lateId} onClick={() => setScenario(BASE)}>Reset</Button></PanelHead>
          <Two style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 24 }}>
            <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
              <Label>A customer pays late</Label>
              <Row>{[7, 14, 30].map(days => <Button key={days} size="sm" variant="secondary" aria-pressed={scenario.lateDays === days} onClick={() => setScenario({ ...scenario, lateDays: days })}>{days} days</Button>)}</Row>
              <div><label htmlFor="late-days" style={{ fontSize: 14, fontWeight: 500 }}>Days late</label>
                <Slider><input type="range" min={0} max={90} aria-label="Days late slider" value={scenario.lateDays} onChange={e => setScenario({ ...scenario, lateDays: Number(e.target.value) })} />
                  <NumberInput id="late-days" type="number" min={0} max={90} value={scenario.lateDays}
                    onChange={e => setScenario({ ...scenario, lateDays: Math.min(90, Math.max(0, Math.round(Number(e.target.value) || 0))) })} /></Slider></div>
              <FieldLabel>Who is late<Picker value={customers.some(entry => entry.id === scenario.lateId) ? scenario.lateId : ''} onChange={e => setScenario({ ...scenario, lateId: e.target.value })}>
                <option value="">Every customer</option>{customers.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</Picker></FieldLabel>
            </div>
            <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
              <Label>Exchange rates rise</Label>
              <FieldLabel>Rates<Picker value={scenario.rates} onChange={e => setScenario({ ...scenario, rates: e.target.value as RateTest })}>
                <option value="latest">Stay at the latest rate</option><option value="worst">Repeat the worst rise of the past year</option>
                <option value="swing">A 1-in-20 rise</option><option value="custom">Rise by a percentage I choose</option></Picker></FieldLabel>
              {scenario.rates === 'custom' && <FieldLabel>Rise (%)<NumberInput type="number" min={0} max={50} step={0.5} value={scenario.percent}
                onChange={e => setScenario({ ...scenario, percent: Math.min(50, Math.max(0, Number(e.target.value) || 0)) })} /></FieldLabel>}
              <Small>{RATE_NOTES[scenario.rates]}{scenario.rates !== 'latest' && ' Customer payments stay at the latest rate.'}</Small>
            </div>
          </Two>
        </Panel>
        {rates && foreign.length > 0 && <RateChart rates={rates} codes={foreign}
          preferred={shown} />}
        {result && <>
          <Panel aria-labelledby="days-title"><h2 id="days-title">Day by day</h2>
            <Scroll tabIndex={0} role="region" aria-label="Day by day"><table>
              <thead><tr><th>Date</th><th className="text">Item</th><th>Amount</th><th>Rate</th><th>In CAD</th><th>Balance</th></tr></thead>
              <tbody><tr><td>{shortDay(today)}</td><td className="text">In the bank today</td><td /><td /><td /><td>{cad(result.opening)}</td></tr>
                {result.rows.map(row => <tr key={row.entry.id}><td>{shortDay(row.date)}</td><td className="text">{row.entry.name}{row.late && ' (late)'}</td><td>{amountText(row.entry)}</td>
                  <td>{row.rate ?? '–'}</td><td><Kind $in={row.entry.type === 'receipt'}>{row.entry.type === 'receipt' ? '+' : '−'}{cad(row.cents)}</Kind></td>
                  <td>{row.balance < floor ? <strong><Kind $in={false}>{cad(row.balance)}</Kind></strong> : cad(row.balance)}</td></tr>)}</tbody>
            </table></Scroll>
            <Small>On the same day, bills are paid before customer money arrives. Anything overdue is assumed to move today. Bank fees are not included.</Small></Panel>
        </>}
      </div>
    </Columns>
  </Page>;
}
