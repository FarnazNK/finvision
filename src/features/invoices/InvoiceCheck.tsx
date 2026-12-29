import { useEffect, useRef, useState, type FormEvent } from 'react';
import styled from 'styled-components';
import { Action, Controls, Field, Form, Muted, Select, Warning } from '@/components/layout/ResearchWorkspace';
import { Button, Card } from '@/components/primitives';
import { blankInvoice, currencies, dateValid, importInvoices, issues, maxInvoices, moneyValid, type Invoice } from './invoices';
import { evaluate, readInputs, type Evaluation } from './agent';
import { nextMonthEnd } from './cashFlow';
import { exampleInvoices, investigate, type Report, type Step } from './investigate';
import { Investigation } from './Investigation';
import { InvoiceResults } from './InvoiceResults';

const Stack = styled.div`
  display: grid;
  min-width: 0;
  gap: 14px;
  > * { min-width: 0; }
  fieldset { display: grid; min-width: 0; border: 0; gap: 12px; padding: 0; margin: 0; }
  code { overflow-wrap: anywhere; }
`;
const Fields = styled(Form)`
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 136px), 1fr));
  label { min-width: 0; }
`;
const Entry = styled.div`
  display: grid;
  gap: 8px;
  border-top: 1px solid ${({ theme }) => theme.color.border};
  padding-top: 10px;
  > header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  header p { min-width: 0; }
`;
const prompts = {
  coverage: 'Can I cover my bills?',
  gap: 'Which invoice causes a shortfall?',
  late: 'What if a customer pays late?',
  fx: 'What if exchange rates rise?',
};

function InvoiceRow({ row, index, errors, edit, remove }: {
  row: Invoice;
  index: number;
  errors: string[];
  edit: (update: Partial<Invoice>) => void;
  remove: () => void;
}) {
  const id = `invoice-${index}`;
  return <Entry>
    <header>
      <Muted>{index + 1} · {row.source}</Muted>
      <Action type="button" size="sm" onClick={remove} aria-label={`Remove entry ${index + 1}`}>Remove</Action>
    </header>
    <Fields>
      <label htmlFor={id}>Reference
        <Field id={id} value={row.reference} onChange={e => edit({ reference: e.target.value })} />
      </label>
      <label htmlFor={id + '-type'}>Who pays?
        <Select id={id + '-type'} value={row.direction} onChange={e => edit({ direction: e.target.value })}>
          <option value="">Choose…</option>
          <option value="bill">I pay a supplier</option>
          <option value="receipt">Customer pays me</option>
        </Select>
      </label>
      <label htmlFor={id + '-amount'}>Amount
        <Field id={id + '-amount'} type="number" step="0.01" value={row.amount} onChange={e => edit({ amount: e.target.value })} />
      </label>
      <label htmlFor={id + '-currency'}>Currency
        <Select id={id + '-currency'} value={row.currency} onChange={e => edit({ currency: e.target.value })}>
          <option value="">Choose…</option>
          {currencies.map(code => <option key={code}>{code}</option>)}
        </Select>
      </label>
      <label htmlFor={id + '-due'}>Due date
        <Field id={id + '-due'} type="date" value={row.due} onChange={e => edit({ due: e.target.value })} />
      </label>
    </Fields>
    {errors.length > 0 && <Warning>{errors.join(' · ')}</Warning>}
  </Entry>;
}

export function InvoiceCheck() {
  const today = new Intl.DateTimeFormat('sv-SE').format(new Date());
  const [rows, setRows] = useState<Invoice[]>([]);
  const [cash, setCash] = useState('');
  const [through, setThrough] = useState(() => nextMonthEnd(today));
  const [delay, setDelay] = useState('14');
  const [receipt, setReceipt] = useState('');
  const [question, setQuestion] = useState(prompts.coverage);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Evaluation>();
  const [steps, setSteps] = useState<Step[]>([]);
  const [report, setReport] = useState<Report>();
  const current = useRef<AbortController>();
  const picker = useRef<HTMLInputElement>(null);
  const receipts = rows.filter(row => row.direction === 'receipt');
  useEffect(() => () => current.current?.abort(), []);

  function invalidate() {
    setResult(undefined);
    setSteps([]);
    setReport(undefined);
    setError('');
  }

  function updateRows(next: Invoice[]) {
    invalidate();
    setRows(next);
    if (!next.some(row => row.direction === 'receipt' && row.reference === receipt)) setReceipt('');
  }

  async function upload(files: File[]) {
    if (!files.length) return;
    invalidate();
    setBusy(true);
    try {
      const added: Invoice[] = [];
      for (const file of files) {
        added.push(...await importInvoices(file));
        if (rows.length + added.length > maxInvoices) throw new Error('Use up to 50 entries per check.');
      }
      updateRows([...rows, ...added]);
    } catch (err) {
      setError('No files added. ' + (err instanceof Error ? err.message : 'Check the files and try again.'));
    } finally {
      setBusy(false);
    }
  }

  /** The plan from the fields, or an error that says what to fix. */
  function readPlan(text: string) {
    if (!rows.length || rows.some(row => issues(row, rows).length)) throw new Error('Complete the highlighted details above.');
    const plan = readInputs(text, {
      today, through, opening: moneyValid(cash, true) ? Math.round(Number(cash) * 100) : NaN,
      delayDays: Number(delay), delayedRef: receipt,
    });
    if (!Number.isFinite(plan.opening)) throw new Error('Enter available cash in CAD, from 0 to 1 billion.');
    if (!dateValid(plan.through) || plan.through < today) throw new Error('Choose a date today or later.');
    if (!Number.isInteger(plan.delayDays)) throw new Error('Enter whole days for the delay.');
    if (rows.some(row => row.due < today)) throw new Error('Use today or a future settlement date for each unpaid item.');
    if (!rows.some(row => row.direction === 'bill' && row.due <= plan.through)) {
      throw new Error('Include at least one supplier bill due within this period.');
    }
    return plan;
  }

  async function work(task: (signal: AbortSignal) => Promise<void>) {
    invalidate();
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    try {
      await task(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to check these invoices. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void work(async signal => {
      const plan = readPlan(question);
      const answer = await evaluate(rows, plan, question, signal);
      if (signal.aborted) return;
      // Move parsed overrides into the fields once so later edits take precedence.
      if (/\d|next month|days?|weeks?/i.test(question)) setQuestion(prompts[answer.tool]);
      setCash(String(plan.opening / 100));
      setThrough(plan.through);
      setDelay(String(plan.delayDays));
      setResult(answer);
    });
  };

  const startAgent = () => work(async signal => {
    // The agent tests fixed 14-day delays, so the question and delay fields do not apply.
    const found = await investigate(rows, { ...readPlan(''), delayDays: 14, delayedRef: '' }, signal, setSteps);
    if (!signal.aborted) setReport(found);
  });

  function loadExample() {
    const example = exampleInvoices(today);
    updateRows(example.rows);
    setCash(example.cash);
    setThrough(nextMonthEnd(today));
  }

  return <Stack>
    <Card title="Bills and customer payments">
      <fieldset disabled={busy}>
        <Controls>
          <input hidden multiple type="file" accept=".pdf,.txt,.csv" ref={picker}
            onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              void upload(files);
            }} />
          <Button type="button" onClick={() => picker.current?.click()}>Upload invoices</Button>
          <Action disabled={rows.length >= maxInvoices} onClick={() => updateRows([...rows, blankInvoice()])}>Add manually</Action>
          {!rows.length && <Action onClick={loadExample}>Try an example</Action>}
          {rows.length > 0 && <Action onClick={() => updateRows([])}>Clear entries</Action>}
        </Controls>
        <Muted>One invoice per text-based PDF or TXT file, or a CSV with up to 50 entries. Files stay in this browser tab.
          Check each extracted value and fill in missing details.</Muted>
        <details>
          <summary>CSV format</summary>
          <p><code>reference,type,amount,currency,due_date</code></p>
          <Muted>Use bill for outgoing payments and receipt for incoming payments. Dates use YYYY-MM-DD.
            Use CAD, USD, EUR or GBP.</Muted>
        </details>
        {rows.map((row, index) => <InvoiceRow key={index} row={row} index={index} errors={issues(row, rows)}
          edit={update => updateRows(rows.map((item, i) => i === index ? { ...item, ...update } : item))}
          remove={() => updateRows(rows.filter((_, i) => i !== index))} />)}
      </fieldset>
    </Card>
    {rows.length > 0 && <Card title="Check your cash flow">
      <form onSubmit={submit} onChange={invalidate} noValidate>
        <fieldset disabled={busy}>
          <Fields>
            <label htmlFor="cash-available">Available cash (CAD)
              <Field id="cash-available" value={cash} type="number" step="0.01" onChange={e => setCash(e.target.value)} />
            </label>
            <label htmlFor="cash-end">Check through
              <Field id="cash-end" value={through} type="date" onChange={e => setThrough(e.target.value)} />
            </label>
            {receipts.length > 0 && <>
              <label htmlFor="late-receipt">For a late payment
                <Select id="late-receipt" value={receipt} onChange={e => setReceipt(e.target.value)}>
                  <option value="">All customer receipts</option>
                  {receipts.map((row, i) => <option key={i} value={row.reference}>{row.reference}</option>)}
                </Select>
              </label>
              <label htmlFor="delay">Delay (days)
                <Field id="delay" type="number" min={1} max={365} value={delay} onChange={e => setDelay(e.target.value)} />
              </label>
            </>}
          </Fields>
          <Controls>
            <Button type="button" onClick={() => void startAgent()}>Investigate for me</Button>
            <Muted>An agent runs several checks, choosing each one from the last result, then suggests what to do.</Muted>
          </Controls>
          <Muted>Or ask one question:</Muted>
          <Controls>
            {Object.values(prompts).map(text => <Action type="button" key={text} size="sm" onClick={() => {
              invalidate();
              setQuestion(text);
            }}>{text}</Action>)}
          </Controls>
          <label htmlFor="cash-question">Your question</label>
          <Field id="cash-question" maxLength={300} value={question} onChange={e => setQuestion(e.target.value)} />
          <Muted>The assistant sees only common question words. The agent sees only labels such as B1 and “covered”. Invoice details and cash figures stay on your device.</Muted>
          <Action type="submit">Check cash flow</Action>
        </fieldset>
      </form>
    </Card>}
    {busy && <p role="status">Checking…</p>}
    {error && <Warning role="alert">{error}</Warning>}
    {(steps.length > 0 || report) && <Investigation steps={steps} report={report} />}
    {result && <InvoiceResults result={result} />}
  </Stack>;
}
