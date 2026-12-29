import { useMemo, useRef, useState, type FormEvent } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { blankInvoice, csvInvoices, dateValid, invoiceText, issues, maxInvoices, moneyValid, type Invoice } from '@/features/invoices/invoices';
import { readFields } from '@/features/invoices/invoiceFields';
import { AskPanel } from '@/features/shortfall/AskPanel';
import { BalanceChart } from '@/features/shortfall/BalanceChart';
import { BASE, example, forecast, type Entry, type Forecast, type Scenario } from '@/features/shortfall/forecast';
import { ReviewDialog, type Draft } from '@/features/shortfall/ReviewDialog';
import { FieldLabel, Intro, Label, Mono, NumberInput, Page, Panel, PanelHead, Picker, Problem, Row, Scroll, Small, TextInput, Two, panel } from '@/features/shortfall/ui';
import { CURRENCY_CODES, CURRENCY_NAMES } from '@/services/fxRates';
import { useRates } from '@/services/useRates';
import { formatMoney } from '@/utils/format';

const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });
const toCents = (text: string) => moneyValid(text || '0', true) ? Math.round(Number(text || 0) * 100) : NaN;
const plus = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);
const longDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const amount = (entry: Entry) => `${Number(entry.amount).toLocaleString('en-CA', { minimumFractionDigits: /JPY|KRW/.test(entry.currency) ? 0 : 2 })} ${entry.currency}`;
const id = () => crypto.randomUUID();

const Columns = styled.div`
  display: grid; gap: 24px; align-items: start; grid-template-columns: minmax(0, 1fr);
  > div { display: grid; gap: 24px; min-width: 0; }
  @media (min-width: 1100px) { grid-template-columns: minmax(0, 25rem) minmax(0, 1fr); }
`;
const AddForm = styled.form`display: grid; gap: 12px; padding: 12px; border: 1px dashed ${({ theme }) => theme.color.borderStrong}; background: ${({ theme }) => theme.color.bg};`;
const List = styled.ul`
  list-style: none; margin: 0; padding: 0; border-top: 1px solid ${({ theme }) => theme.color.border};
  li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid ${({ theme }) => theme.color.border}; font-size: 14px; }
  strong { display: block; font-weight: 500; overflow-wrap: anywhere; }
  small { color: ${({ theme }) => theme.color.textMuted}; font-size: 12px; }
  button { border: 0; background: none; color: inherit; width: 32px; height: 32px; font-size: 18px; }
`;
const Kind = styled.span<{ $in: boolean }>`color: ${({ theme, $in }) => $in ? theme.color.success : theme.color.danger};`;
const Verdict = styled.section<{ $state: 'ok' | 'short' | 'none' }>`
  ${panel}
  display: grid; gap: 14px; padding: 24px; min-width: 0;
  border: ${({ $state }) => $state === 'none' ? '1px dashed' : '2px solid'};
  border-color: ${({ theme, $state }) => $state === 'ok' ? theme.color.success : $state === 'short' ? theme.color.danger : theme.color.borderStrong};
  background: ${({ theme, $state }) => $state === 'none' ? theme.color.surface
    : `color-mix(in srgb, ${$state === 'ok' ? theme.color.success : theme.color.danger} 13%, ${theme.color.surface})`};
  h2 { font-size: clamp(24px, 3vw, 32px); overflow-wrap: anywhere; }
`;
const Figures = styled.dl`
  display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); margin: 0; padding-top: 14px;
  border-top: 1px solid color-mix(in srgb, ${({ theme }) => theme.color.text} 18%, transparent);
  dd { margin: 4px 0 0; font-family: ${({ theme }) => theme.font.mono}; font-weight: 600; font-variant-numeric: tabular-nums; }
`;
const Slider = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) 72px; gap: 12px; align-items: center; input[type=range] { width: 100%; accent-color: ${({ theme }) => theme.color.primary}; }`;
const Bar = styled.progress`width: 100%; accent-color: ${({ theme }) => theme.color.primary};`;

function VerdictCard({ result, changed, empty }: { result?: Forecast; changed: boolean; empty: boolean }) {
  if (!result) return <Verdict $state="none" aria-label="Result"><Label>As things stand</Label>
    <div role="status"><h2>{empty ? 'Nothing to check yet' : 'Waiting for rates'}</h2>
      <p>{empty ? 'Add a bill, a photo of an invoice, or load the example.' : 'Foreign entries need published Bank of Canada rates.'}</p></div></Verdict>;
  const { short, lowest } = result;
  return <Verdict $state={short ? 'short' : 'ok'} aria-label="Result">
    <Label>{changed ? 'What if' : 'As things stand'}</Label>
    <div role="status">
      <h2>{short ? short.entry ? `${short.entry.name} leaves you short` : 'You start below your minimum' : 'Every bill is covered'}</h2>
      <p style={{ marginTop: 6 }}>{short ? <>You would be <strong>{cad(short.by)}</strong> below your minimum on {longDay(short.date)}.</>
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
  const [opening, setOpening] = useState('');
  const [minimum, setMinimum] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [scenario, setScenario] = useState<Scenario>(BASE);
  const blank = (): Entry => ({ id: id(), name: '', type: 'bill', amount: '', currency: 'USD', due: plus(today, 30) });
  const [form, setForm] = useState<Entry>(blank);
  const [formError, setFormError] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [reading, setReading] = useState<{ message: string; share?: number }>();
  const [importNote, setImportNote] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const customers = entries.filter(entry => entry.type === 'receipt');
  const start = toCents(opening);
  const floor = toCents(minimum);
  const changed = scenario.lateDays > 0 || scenario.ratesRise;

  const run = (what: Scenario) => forecast(entries, start, floor, today, rates ?? {}, what);
  const { result, problem } = useMemo(() => {
    if (!entries.length) return {};
    if (!Number.isFinite(start) || !Number.isFinite(floor)) return { problem: 'Enter your balance and minimum as amounts from 0 to 1 billion.' };
    if (!rates && entries.some(entry => entry.currency !== 'CAD')) return {};
    try { return { result: forecast(entries, start, floor, today, rates ?? {}, scenario) }; }
    catch (err) { return { problem: err instanceof Error ? err.message : 'This plan could not be checked.' }; }
  }, [entries, start, floor, today, rates, scenario]);

  function loadExample() {
    const sample = example(today);
    setOpening(sample.opening); setMinimum(sample.minimum); setEntries(sample.entries); setScenario(BASE); setImportNote('');
  }
  function clear() { setEntries([]); setOpening(''); setMinimum(''); setScenario(BASE); setImportNote(''); }
  function remove(entry: Entry) {
    setEntries(entries.filter(other => other !== entry));
    if (scenario.lateId === entry.id) setScenario({ ...scenario, lateId: '' });
  }
  function add(event: FormEvent) {
    event.preventDefault();
    if (!form.name.trim() || !moneyValid(form.amount) || !dateValid(form.due)) return setFormError('Enter a name, a positive amount and a due date.');
    if (entries.length >= maxInvoices) return setFormError(`Use up to ${maxInvoices} entries.`);
    setFormError('');
    setEntries([...entries, { ...form, name: form.name.trim() }]);
    setForm({ ...blank(), type: form.type, currency: form.currency });
  }

  async function read(files: File[]) {
    const ready: Entry[] = [];
    const queue: Draft[] = [];
    const notes: string[] = [];
    setImportNote('');
    const entry = (row: Invoice): Entry => ({ id: id(), name: row.reference, type: row.direction === 'receipt' ? 'receipt' : 'bill', amount: row.amount, currency: row.currency, due: row.due });
    for (const file of files.slice(0, 10)) {
      try {
        if (/\.csv$/i.test(file.name)) {
          const rows = csvInvoices(await file.text(), file.name);
          for (const row of rows) {
            if (issues(row, [row]).length) queue.push({ file: row.source, questions: ['Some details are missing or unclear in this row.'], entry: entry(row) });
            else ready.push(entry(row));
          }
        } else if (/\.txt$/i.test(file.name)) {
          queue.push({ file: file.name, questions: [], entry: entry(invoiceText(await file.text(), file.name)) });
        } else if (/\.(pdf|jpe?g|png)$/i.test(file.name)) {
          setReading({ message: `Opening ${file.name}` });
          const { readDocument } = await import('@/features/invoices/readImage');
          const document = await readDocument(file, (message, share) => setReading({ message, share }));
          const { questions, ...fields } = readFields(document.items);
          queue.push({ file: file.name, preview: document.preview, entry: entry({ ...blankInvoice(), ...fields }),
            questions: document.items.length ? questions : ['No text could be read. Type the details from the picture.'] });
        } else throw new Error('Use a photo (JPG or PNG), PDF, CSV or TXT file.');
      } catch (err) {
        notes.push(`${file.name}: ${err instanceof Error ? err.message : 'could not be read.'}`);
      }
    }
    setReading(undefined);
    const room = maxInvoices - entries.length;
    if (ready.length) setEntries(now => [...now, ...ready.slice(0, room)]);
    if (ready.length > room) notes.push(`Only the first ${room} rows were added.`);
    if (ready.length) notes.unshift(`Added ${Math.min(room, ready.length)} ${ready.length === 1 ? 'entry' : 'entries'} from your list.`);
    setDrafts(queue);
    setImportNote(notes.join(' '));
  }

  const usd = rates?.USD;
  return <Page>
    <header>
      <h1>Which bill would leave you short?</h1>
      <Intro>Enter your Canadian dollar balance, what you owe and what you are owed. See the first bill you could not cover, the date and the
        amount. Then test a late customer or a rising exchange rate.</Intro>
      <div style={{ marginTop: 16 }}>
        {usd ? <Label>Bank of Canada rates as of {longDay(usd.asOf)}</Label>
          : failed ? <Row><Problem>Bank of Canada rates could not be loaded. Canadian dollar entries still work.</Problem>
            <Button size="sm" variant="secondary" onClick={retry}>Try again</Button></Row>
          : <Label>Loading Bank of Canada rates…</Label>}
      </div>
    </header>
    <Columns>
      <div>
        <Panel aria-labelledby="budget-title">
          <h2 id="budget-title">Your Canadian dollar budget</h2>
          <Two>
            <FieldLabel>In the bank today (CAD)<NumberInput inputMode="decimal" placeholder="0" value={opening} onChange={e => setOpening(e.target.value.trim())} /></FieldLabel>
            <FieldLabel>Minimum to keep (CAD)<NumberInput inputMode="decimal" placeholder="0" value={minimum} onChange={e => setMinimum(e.target.value.trim())} />
              <Small as="span">Going below this counts as short.</Small></FieldLabel>
          </Two>
        </Panel>
        <Panel aria-labelledby="entries-title">
          <PanelHead><h2 id="entries-title">Bills and invoices</h2>
            <Row>
              <input ref={picker} hidden multiple type="file" accept=".jpg,.jpeg,.png,.pdf,.csv,.txt" onChange={event => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (files.length) void read(files);
              }} />
              <Button size="sm" variant="secondary" disabled={Boolean(reading)} onClick={() => picker.current?.click()}>Add photo or file</Button>
              {entries.length > 0 && <Button size="sm" variant="ghost" onClick={clear}>Clear all</Button>}
            </Row>
          </PanelHead>
          <Small>Photos, scans, PDFs or a CSV list. They are read on your device and never uploaded.</Small>
          {reading && <div role="status"><Small>{reading.message}…</Small>{reading.share !== undefined && <Bar max={1} value={reading.share} aria-label="Download progress" />}</div>}
          {importNote && <Problem role="status">{importNote}</Problem>}
          <AddForm onSubmit={add} noValidate>
            <Two>
              <FieldLabel>Type<Picker value={form.type} onChange={e => setForm({ ...form, type: e.target.value as Entry['type'] })}>
                <option value="bill">Bill to pay</option><option value="receipt">Customer pays you</option></Picker></FieldLabel>
              <FieldLabel>{form.type === 'bill' ? 'Supplier' : 'Customer'}<TextInput maxLength={80} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></FieldLabel>
              <FieldLabel>Amount<NumberInput inputMode="decimal" placeholder="0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value.trim() })} /></FieldLabel>
              <FieldLabel>Currency<Picker value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })}>
                <option value="CAD">CAD Canadian dollar</option>{CURRENCY_CODES.map(code => <option key={code} value={code}>{code} {CURRENCY_NAMES[code]}</option>)}</Picker></FieldLabel>
              <FieldLabel>Due date<TextInput type="date" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })} /></FieldLabel>
              <Button type="submit" style={{ alignSelf: 'end' }}>+ Add</Button>
            </Two>
            {formError && <Problem role="alert">{formError}</Problem>}
          </AddForm>
          {entries.length ? <List>{entries.map(entry => <li key={entry.id}>
            <span><strong>{entry.name}</strong><small><Kind $in={entry.type === 'receipt'}>{entry.type === 'receipt' ? 'Customer pays you' : 'Bill'}</Kind> · due {shortDay(entry.due)}</small></span>
            <Mono>{amount(entry)}</Mono>
            <button type="button" aria-label={`Remove ${entry.name}`} onClick={() => remove(entry)}>×</button>
          </li>)}</List> : <div><p>Nothing entered yet.</p><Small>Try it with made-up figures first.</Small>
            <Button size="sm" variant="secondary" style={{ marginTop: 10 }} onClick={loadExample}>Load an example</Button></div>}
        </Panel>
      </div>
      <div>
        {problem ? <Verdict $state="none"><Problem role="alert">{problem}</Problem></Verdict> : <VerdictCard result={result} changed={changed} empty={!entries.length} />}
        <Panel aria-labelledby="what-if-title">
          <PanelHead><h2 id="what-if-title">What if…</h2><Button size="sm" variant="ghost" disabled={!changed && !scenario.lateId} onClick={() => setScenario(BASE)}>Reset</Button></PanelHead>
          <Two style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 24 }}>
            <div style={{ display: 'grid', gap: 12 }}>
              <Label>A customer pays late</Label>
              <div><label htmlFor="late-days" style={{ fontSize: 14, fontWeight: 500 }}>Days late</label>
                <Slider><input type="range" min={0} max={90} aria-label="Days late slider" value={scenario.lateDays} onChange={e => setScenario({ ...scenario, lateDays: Number(e.target.value) })} />
                  <NumberInput id="late-days" type="number" min={0} max={90} value={scenario.lateDays}
                    onChange={e => setScenario({ ...scenario, lateDays: Math.min(90, Math.max(0, Math.round(Number(e.target.value) || 0))) })} /></Slider></div>
              <FieldLabel>Who is late<Picker value={scenario.lateId} onChange={e => setScenario({ ...scenario, lateId: e.target.value })}>
                <option value="">Every customer</option>{customers.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</Picker></FieldLabel>
            </div>
            <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
              <Label>Exchange rates move against you</Label>
              <FieldLabel>Rates<Picker value={scenario.ratesRise ? 'rise' : ''} onChange={e => setScenario({ ...scenario, ratesRise: e.target.value === 'rise' })}>
                <option value="">Stay at the latest rate</option><option value="rise">Repeat the largest rise of the past year</option></Picker></FieldLabel>
              <Small>{scenario.ratesRise ? 'Each foreign bill costs as much more as the worst same-length stretch of the past year. Customer payments use the latest rate.'
                : 'Every entry is converted at the most recent Bank of Canada rate.'}</Small>
            </div>
          </Two>
        </Panel>
        {result && <>
          <Panel aria-labelledby="chart-title"><PanelHead><h2 id="chart-title">Balance over time</h2><Small>Dashed line: your minimum</Small></PanelHead>
            <BalanceChart result={result} minimum={floor} today={today} /></Panel>
          <Panel aria-labelledby="days-title"><h2 id="days-title">Day by day</h2>
            <Scroll tabIndex={0} role="region" aria-label="Day by day"><table>
              <thead><tr><th>Date</th><th className="text">Item</th><th>Amount</th><th>Rate</th><th>In CAD</th><th>Balance</th></tr></thead>
              <tbody><tr><td>{shortDay(today)}</td><td className="text">In the bank today</td><td /><td /><td /><td>{cad(result.opening)}</td></tr>
                {result.rows.map(row => <tr key={row.entry.id}><td>{shortDay(row.date)}</td><td className="text">{row.entry.name}{row.late && ' (late)'}</td><td>{amount(row.entry)}</td>
                  <td>{row.rate ?? '–'}</td><td><Kind $in={row.entry.type === 'receipt'}>{row.entry.type === 'receipt' ? '+' : '−'}{cad(row.cents)}</Kind></td>
                  <td>{row.balance < floor ? <strong><Kind $in={false}>{cad(row.balance)}</Kind></strong> : cad(row.balance)}</td></tr>)}</tbody>
            </table></Scroll>
            <Small>On the same day, bills are paid before customer money arrives. Anything overdue is assumed to move today. Bank fees are not included.</Small></Panel>
          <AskPanel run={run} today={today} onScenario={setScenario} />
        </>}
      </div>
    </Columns>
    {drafts[0] && <ReviewDialog key={drafts[0].entry.id} draft={drafts[0]} left={drafts.length - 1}
      onSkip={() => setDrafts(drafts.slice(1))} onAdd={entry => {
        if (entries.length < maxInvoices) setEntries([...entries, entry]);
        else setImportNote(`Use up to ${maxInvoices} entries.`);
        setDrafts(drafts.slice(1));
      }} />}
  </Page>;
}
