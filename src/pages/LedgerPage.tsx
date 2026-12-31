import { useState, type FormEvent } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { amountText, EntriesPanel } from '@/features/ledger/EntriesPanel';
import { undoPaid, type Paper } from '@/features/ledger/workbook';
import { useWorkbook } from '@/features/ledger/WorkbookContext';
import { FieldLabel, Intro, Page, Panel, Picker, Problem, Small, TextInput, Two } from '@/features/shortfall/ui';
import { longDay } from '@/features/wayout/email';
import { useRates } from '@/services/useRates';
import { formatMoney } from '@/utils/format';

const KINDS: Record<Paper['kind'], string> = { contract: 'Contract', amendment: 'Signed amendment', email: 'Email', note: 'Note' };
const Columns = styled.div`
  display: grid; gap: 24px; align-items: start; grid-template-columns: minmax(0, 1fr);
  > div { display: grid; gap: 24px; min-width: 0; }
  @media (min-width: 1100px) { grid-template-columns: minmax(0, 27rem) minmax(0, 1fr); }
`;
const Papers = styled.ul`
  list-style: none; margin: 0; padding: 0; display: grid; gap: 12px;
  li { min-width: 0; padding: 12px; border: 1px solid ${({ theme }) => theme.color.border}; font-size: 14px; }
  p { margin: 8px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  summary { cursor: pointer; overflow-wrap: anywhere; font-weight: 500; }
`;
const Text = styled.textarea`
  width: 100%; min-height: 120px; padding: 10px; font: inherit; font-size: 14px; color: ${({ theme }) => theme.color.text};
  background: ${({ theme }) => theme.color.surface}; border: 1px solid ${({ theme }) => theme.color.borderStrong}; border-radius: ${({ theme }) => theme.radius.md};
`;
const Log = styled.ul`
  list-style: none; margin: 0; padding: 0; font-size: 14px;
  li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid ${({ theme }) => theme.color.border}; }
`;

export function LedgerPage() {
  const { today, rates } = useRates();
  const { book, sample, unsaved, update } = useWorkbook();
  const blank = (): Paper => ({ id: crypto.randomUUID(), company: '', kind: 'contract', title: '', date: today, text: '' });
  const [paper, setPaper] = useState<Paper>(blank);
  const [error, setError] = useState('');
  const [undoError, setUndoError] = useState('');
  const companies = [...new Set([...book.entries.map(entry => entry.name), ...book.documents.map(item => item.company)])].sort();

  function save(event: FormEvent) {
    event.preventDefault();
    const clean = { ...paper, company: paper.company.trim(), title: paper.title.trim() || KINDS[paper.kind], text: paper.text.trim() };
    if (!clean.company || !clean.text || !clean.date) return setError('Choose the company, the date and paste the text.');
    if (book.documents.length >= 40) return setError('Use up to 40 papers.');
    setError('');
    update(now => ({ ...now, documents: [...now.documents, clean] }));
    setPaper(blank());
  }
  function undo(id: string) {
    try { const next = undoPaid(book, id); update(() => next, true); setUndoError(''); }
    catch (err) { setUndoError(err instanceof Error ? err.message : 'This could not be undone.'); }
  }

  return <Page>
    <header><h1>Bills & Terms</h1>
      <Intro>Your bills, customer payments and what you agreed with each company. When a bill leaves you short, “Find a way out” on the Calculator checks these papers.</Intro>
      <Small style={{ marginTop: 8 }}>{unsaved ? 'Your browser did not allow saving, so this will be gone when you close the page.'
        : sample ? 'These are made-up companies. The example is not saved.' : 'Saved in this browser only, and never uploaded. Anyone who uses this browser can see it.'}</Small></header>
    <Columns>
      <div><EntriesPanel today={today} rates={rates} /></div>
      <div>
        <Panel aria-labelledby="terms-title">
          <h2 id="terms-title">Contracts, amendments and emails</h2>
          <form onSubmit={save} noValidate style={{ display: 'grid', gap: 12 }}>
            <Two>
              <FieldLabel>Company<TextInput list="companies" maxLength={80} value={paper.company} onChange={e => setPaper({ ...paper, company: e.target.value })} />
                <datalist id="companies">{companies.map(name => <option key={name} value={name} />)}</datalist></FieldLabel>
              <FieldLabel>Kind<Picker value={paper.kind} onChange={e => setPaper({ ...paper, kind: e.target.value as Paper['kind'] })}>
                {Object.entries(KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Picker></FieldLabel>
              <FieldLabel>Title<TextInput maxLength={120} placeholder="Optional" value={paper.title} onChange={e => setPaper({ ...paper, title: e.target.value })} /></FieldLabel>
              <FieldLabel>Date on the paper<TextInput type="date" max={today} value={paper.date} onChange={e => setPaper({ ...paper, date: e.target.value })} /></FieldLabel>
            </Two>
            <FieldLabel>Text<Text maxLength={8000} placeholder="Paste the part about payment dates, late fees or early payment discounts." value={paper.text} onChange={e => setPaper({ ...paper, text: e.target.value })} /></FieldLabel>
            <div><Button type="submit">Save this paper</Button></div>
            {error && <Problem role="alert">{error}</Problem>}
          </form>
          <Small>Use the same company name as on the bill. A newer signed contract or amendment replaces older papers.</Small>
          {book.documents.length > 0 && <Papers>{[...book.documents].sort((a, b) => a.company.localeCompare(b.company) || b.date.localeCompare(a.date)).map(item => <li key={item.id}>
            <details><summary>{item.title}</summary><p>{item.text}</p>
              <Button size="sm" variant="ghost" aria-label={`Remove ${item.title}`} onClick={() => update(now => ({ ...now, documents: now.documents.filter(other => other.id !== item.id) }), true)}>Remove</Button></details>
            <Small>{item.company} · {KINDS[item.kind]} · {longDay(item.date)}</Small></li>)}</Papers>}
        </Panel>
        <Panel aria-labelledby="paid-title">
          <h2 id="paid-title">Paid and received</h2>
          {undoError && <Problem role="alert">{undoError}</Problem>}
          {book.paid.length ? <Log>{book.paid.map(item => <li key={item.id}><span>{item.entry.name}, {amountText(item.entry)}<br /><Small as="span">{longDay(item.date)} · {formatMoney(item.cents / 100, { currency: 'CAD' })}</Small></span>
            <Button size="sm" variant="ghost" aria-label={`Undo ${item.entry.name}`} onClick={() => undo(item.id)}>Undo</Button></li>)}</Log>
            : <Small>Mark a bill as paid and it appears here.</Small>}
        </Panel>
        {book.decisions.length > 0 && <Panel aria-labelledby="decisions-title"><h2 id="decisions-title">Plans approved before the audit trail</h2>
          <Log>{book.decisions.map(item => <li key={item.id}><span>{item.text}</span><Small as="span">{longDay(item.date)}</Small></li>)}</Log></Panel>}
      </div>
    </Columns>
  </Page>;
}
