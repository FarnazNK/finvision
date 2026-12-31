import { useRef, useState, type FormEvent } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { blankInvoice, csvInvoices, dateValid, invoiceText, issues, maxInvoices, moneyValid, type Invoice } from '@/features/invoices/invoices';
import { readFields } from '@/features/invoices/invoiceFields';
import { addDays, type Entry, type Repeat } from '@/features/shortfall/forecast';
import { ReviewDialog, type Draft } from '@/features/shortfall/ReviewDialog';
import { FieldLabel, Mono, NumberInput, Panel, PanelHead, Picker, Problem, Row, Small, TextInput, Two } from '@/features/shortfall/ui';
import { CURRENCY_CODES, CURRENCY_NAMES } from '@/services/fxRates';
import type { Rates } from '@/features/invoices/cashFlow';
import { markPaid } from './workbook';
import { useWorkbook } from './WorkbookContext';

export const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const amountText = (entry: Entry) => `${Number(entry.amount).toLocaleString('en-CA', { minimumFractionDigits: /JPY|KRW/.test(entry.currency) ? 0 : 2 })} ${entry.currency}`;
const id = () => crypto.randomUUID();
export const REPEATS: Record<Repeat, string> = { weekly: 'every week', monthly: 'every month', quarterly: 'every 3 months' };

const AddForm = styled.form`display: grid; gap: 12px; padding: 12px; border: 1px dashed ${({ theme }) => theme.color.borderStrong}; background: ${({ theme }) => theme.color.bg};`;
const List = styled.ul`
  list-style: none; margin: 0; padding: 0; border-top: 1px solid ${({ theme }) => theme.color.border};
  li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px 10px; padding: 10px 0; border-bottom: 1px solid ${({ theme }) => theme.color.border}; font-size: 14px; }
  strong { display: block; font-weight: 500; overflow-wrap: anywhere; }
  small { color: ${({ theme }) => theme.color.textMuted}; font-size: 12px; }
  li > div { grid-column: 1 / -1; display: flex; gap: 8px; }
`;
export const Kind = styled.span<{ $in: boolean }>`color: ${({ theme, $in }) => $in ? theme.color.success : theme.color.danger};`;
const Bar = styled.progress`width: 100%; accent-color: ${({ theme }) => theme.color.primary};`;

export function EntriesPanel({ today, rates }: { today: string; rates?: Rates }) {
  const { book, update, loadExample, clear } = useWorkbook();
  const { entries } = book;
  const blank = (): Entry => ({ id: id(), name: '', type: 'bill', amount: '', currency: 'USD', due: addDays(today, 30) });
  const [form, setForm] = useState<Entry>(blank);
  const [error, setError] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [reading, setReading] = useState<{ message: string; share?: number }>();
  const [note, setNote] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const full = `Use up to ${maxInvoices} entries.`;

  function add(event: FormEvent) {
    event.preventDefault();
    if (!form.name.trim() || !moneyValid(form.amount) || !dateValid(form.due)) return setError('Enter a name, a positive amount and a due date.');
    if (entries.length >= maxInvoices) return setError(full);
    setError('');
    const entry = { ...form, name: form.name.trim(), day: form.repeat && Number(form.due.slice(8)) };
    update(now => ({ ...now, entries: [...now.entries, entry] }));
    setForm({ ...blank(), type: form.type, currency: form.currency });
  }
  function pay(entry: Entry) {
    try {
      const next = markPaid(book, entry.id, rates ?? {}, today);
      update(() => next, true);
      setNote(`${entry.name} is marked as ${entry.type === 'bill' ? 'paid' : 'received'} and your balance is updated.${entry.currency === 'CAD' ? '' : ' It uses the latest published rate, so correct the balance if your bank charged a different one.'}`);
    } catch (err) { setNote(err instanceof Error ? err.message : 'This could not be marked as paid.'); }
  }

  async function read(files: File[]) {
    const ready: Entry[] = [];
    const queue: Draft[] = [];
    const notes: string[] = [];
    setNote('');
    const entry = (row: Invoice): Entry => ({ id: id(), name: row.reference, type: row.direction === 'receipt' ? 'receipt' : 'bill', amount: row.amount, currency: row.currency, due: row.due });
    for (const file of files.slice(0, 10)) {
      try {
        if (/\.csv$/i.test(file.name)) {
          for (const row of csvInvoices(await file.text(), file.name)) {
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
    if (ready.length) update(now => ({ ...now, entries: [...now.entries, ...ready].slice(0, maxInvoices) }));
    if (ready.length > room) notes.push(`Only the first ${room} rows were added.`);
    if (ready.length) notes.unshift(`Added ${Math.min(room, ready.length)} ${ready.length === 1 ? 'entry' : 'entries'} from your list.`);
    setDrafts(queue);
    setNote(notes.join(' '));
  }

  return <Panel aria-labelledby="entries-title">
    <PanelHead><h2 id="entries-title">Bills and customer payments</h2>
      <Row>
        <input ref={picker} hidden multiple type="file" accept=".jpg,.jpeg,.png,.pdf,.csv,.txt" onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) void read(files);
        }} />
        <Button size="sm" variant="secondary" disabled={Boolean(reading)} onClick={() => picker.current?.click()}>Add photo or file</Button>
        {entries.length > 0 && <Button size="sm" variant="ghost" onClick={() => {
          if (window.confirm('Clear your balance, bills, terms and history from this browser? The audit trail stays until you delete it on its own page. This cannot be undone.')) { clear(); setNote(''); }
        }}>Clear all</Button>}
      </Row>
    </PanelHead>
    <Small>Photos, scans, PDFs or a CSV list. They are read on your device and never uploaded.</Small>
    {reading && <div role="status"><Small>{reading.message}…</Small>{reading.share !== undefined && <Bar max={1} value={reading.share} aria-label="Download progress" />}</div>}
    {note && <Problem role="status">{note}</Problem>}
    <AddForm onSubmit={add} noValidate>
      <Two>
        <FieldLabel>Type<Picker value={form.type} onChange={e => setForm({ ...form, type: e.target.value as Entry['type'] })}>
          <option value="bill">Bill to pay</option><option value="receipt">Customer pays you</option></Picker></FieldLabel>
        <FieldLabel>{form.type === 'bill' ? 'Supplier' : 'Customer'}<TextInput maxLength={80} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></FieldLabel>
        <FieldLabel>Amount<NumberInput inputMode="decimal" placeholder="0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value.trim() })} /></FieldLabel>
        <FieldLabel>Currency<Picker value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })}>
          <option value="CAD">CAD Canadian dollar</option>{CURRENCY_CODES.map(code => <option key={code} value={code}>{code} {CURRENCY_NAMES[code]}</option>)}</Picker></FieldLabel>
        <FieldLabel>Due date<TextInput type="date" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })} /></FieldLabel>
        <FieldLabel>Repeats<Picker value={form.repeat ?? ''} onChange={e => setForm({ ...form, repeat: (e.target.value || undefined) as Repeat | undefined })}>
          <option value="">Just once</option><option value="weekly">Every week</option><option value="monthly">Every month</option><option value="quarterly">Every 3 months</option></Picker></FieldLabel>
      </Two>
      <Button type="submit">+ Add</Button>
      {error && <Problem role="alert">{error}</Problem>}
    </AddForm>
    {entries.length ? <List>{[...entries].sort((a, b) => a.due.localeCompare(b.due)).map(entry => <li key={entry.id}>
      <span><strong>{entry.name}</strong><small><Kind $in={entry.type === 'receipt'}>{entry.type === 'receipt' ? 'Customer pays you' : 'Bill'}</Kind> · {entry.due < today ? 'overdue since' : 'due'} {shortDay(entry.due)}{entry.repeat && ` · ${REPEATS[entry.repeat]}`}</small></span>
      <Mono>{amountText(entry)}</Mono>
      <div><Button size="sm" variant="secondary" disabled={entry.currency !== 'CAD' && !rates} aria-label={`Mark ${entry.name} as ${entry.type === 'bill' ? 'paid' : 'received'}`} onClick={() => pay(entry)}>{entry.type === 'bill' ? 'Mark as paid' : 'Mark as received'}</Button>
        <Button size="sm" variant="ghost" aria-label={`Remove ${entry.name}`} onClick={() => update(now => ({ ...now, entries: now.entries.filter(other => other.id !== entry.id) }), true)}>Remove</Button></div>
    </li>)}</List> : <div><p>No bills yet.</p><Small>Add your first one, or look around with made-up companies.</Small>
      <Button size="sm" variant="secondary" style={{ marginTop: 10 }} onClick={() => {
        if (!(book.opening || book.documents.length || book.paid.length) || window.confirm('The example replaces what you have entered. Continue?')) loadExample();
      }}>Load an example</Button></div>}
    {drafts[0] && <ReviewDialog key={drafts[0].entry.id} draft={drafts[0]} left={drafts.length - 1}
      onSkip={() => setDrafts(drafts.slice(1))} onAdd={entry => {
        if (entries.length < maxInvoices) update(now => ({ ...now, entries: [...now.entries, entry] }));
        else setNote(full);
        setDrafts(drafts.slice(1));
      }} />}
  </Panel>;
}
