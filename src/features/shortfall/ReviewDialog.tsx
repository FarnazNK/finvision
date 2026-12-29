import { useEffect, useRef, useState, type FormEvent } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { dateValid, moneyValid } from '@/features/invoices/invoices';
import { CURRENCY_CODES } from '@/services/fxRates';
import type { Entry } from './forecast';
import { FieldLabel, NumberInput, Picker, Problem, Row, Small, TextInput, Two } from './ui';

export interface Draft { file: string; preview?: string; questions: string[]; entry: Entry }

const Box = styled.dialog`
  width: min(960px, calc(100vw - 24px)); max-width: none; max-height: calc(100dvh - 24px); margin: auto; padding: 20px; overflow: auto;
  color: ${({ theme }) => theme.color.text}; background: ${({ theme }) => theme.color.surfaceSolid};
  border: 1px solid ${({ theme }) => theme.color.borderStrong}; border-radius: ${({ theme }) => theme.radius.lg};
  &::backdrop { background: rgba(10, 16, 28, .55); }
  form { display: grid; gap: 18px; grid-template-columns: minmax(0, 1fr); align-items: start; }
  form > div { display: grid; gap: 14px; min-width: 0; }
  h2 { font-size: 20px; overflow-wrap: anywhere; }
  img { width: 100%; max-height: 70vh; object-fit: contain; object-position: top; border: 1px solid ${({ theme }) => theme.color.border}; background: #fff; }
  @media (max-width: 719px) { img { max-height: 38vh; } }
  @media (min-width: 720px) { form.pair { grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); } }
`;

/** Shows the document beside what was read. Nothing is added until the visitor confirms. */
export function ReviewDialog({ draft, left, onAdd, onSkip }: {
  draft: Draft; left: number; onAdd: (entry: Entry) => void; onSkip: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entry, setEntry] = useState(draft.entry);
  const [tried, setTried] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const edit = (change: Partial<Entry>) => setEntry({ ...entry, ...change });
  const missing = [!entry.name.trim() && 'name or reference', !moneyValid(entry.amount) && 'amount', !entry.currency && 'currency',
    !dateValid(entry.due) && 'due date'].filter(Boolean);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (missing.length) setTried(true);
    else onAdd({ ...entry, name: entry.name.trim() });
  };
  return <Box ref={dialog} aria-labelledby="review-title" onCancel={event => { event.preventDefault(); onSkip(); }}>
    <form className={draft.preview ? 'pair' : ''} onSubmit={submit} noValidate>
      {draft.preview && <img src={draft.preview} alt={`The document you added: ${draft.file}`} />}
      <div>
        <h2 id="review-title">Check what was read</h2>
        <Small>{draft.file}{left > 0 && ` · ${left} more to check`}. Compare every value with the document.</Small>
        {draft.questions.map(question => <Problem key={question}>{question}</Problem>)}
        <FieldLabel>Type
          <Picker value={entry.type} onChange={e => edit({ type: e.target.value as Entry['type'] })}>
            <option value="bill">Bill to pay</option><option value="receipt">Customer pays you</option>
          </Picker>
        </FieldLabel>
        <FieldLabel>Name or reference<TextInput value={entry.name} maxLength={80} onChange={e => edit({ name: e.target.value })} /></FieldLabel>
        <Two>
          <FieldLabel>Amount<NumberInput inputMode="decimal" value={entry.amount} onChange={e => edit({ amount: e.target.value.trim() })} /></FieldLabel>
          <FieldLabel>Currency
            <Picker value={entry.currency} onChange={e => edit({ currency: e.target.value })}>
              <option value="">Choose…</option>{['CAD', ...CURRENCY_CODES].map(code => <option key={code}>{code}</option>)}
            </Picker>
          </FieldLabel>
        </Two>
        <FieldLabel>Due date<TextInput type="date" value={entry.due} onChange={e => edit({ due: e.target.value })} /></FieldLabel>
        {tried && missing.length > 0 && <Problem role="alert">Fill in the {missing.join(', ')}.</Problem>}
        <Row><Button type="submit">Add this entry</Button><Button type="button" variant="secondary" onClick={onSkip}>Skip</Button></Row>
      </div>
    </form>
  </Box>;
}
