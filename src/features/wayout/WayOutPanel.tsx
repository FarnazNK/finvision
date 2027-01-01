import { useEffect, useRef, useState, type FormEvent } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { useWorkbook } from '@/features/ledger/WorkbookContext';
import { FieldLabel, Label, Panel, PanelHead, Problem, Row, Small, TextInput } from '@/features/shortfall/ui';
import { formatMoney } from '@/utils/format';
import { browserAudit, type AuditRun } from '@/features/audit/audit';
import { runAgent, type AgentResult, type StopReason, type Trail, type Turn } from './agent';
import { draftEmail, longDay } from './email';
import { findByRules, type Accepted, type Facts } from './plan';

const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });
const Steps = styled.ol`margin: 0; padding-left: 22px; display: grid; gap: 8px; font-size: 14px; li { overflow-wrap: anywhere; }`;
const Result = styled.span<{ $good?: boolean }>`display: block; font-size: 13px; color: ${({ theme, $good }) => $good ? theme.color.success : theme.color.textMuted};`;
const Plan = styled.div`
  display: grid; gap: 12px; min-width: 0; padding-top: 16px; border-top: 1px solid ${({ theme }) => theme.color.border};
  h3 { font-size: 20px; overflow-wrap: anywhere; }
  blockquote { margin: 0; padding: 10px 14px; border-left: 3px solid ${({ theme }) => theme.color.primary}; background: ${({ theme }) => theme.color.surfaceAlt}; font-size: 14px; }
  pre { margin: 0; padding: 14px; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: 14px; border: 1px solid ${({ theme }) => theme.color.border}; background: ${({ theme }) => theme.color.bg}; }
`;
const SAMPLES = ['Can I pay Hengda later?', 'What if every customer pays 30 days late?', 'Why does the balance drop?'];
const STOPPED: Record<StopReason, string> = {
  ai_off: 'The AI is turned off right now.',
  limit: 'The AI has reached its limit for now.',
  ai_error: 'The AI could not finish.',
};

interface Found extends Partial<AgentResult> { by: 'ai' | 'rules'; note?: string; question?: string }

/** On the example it is the AI agent. On the visitor's own bills it is fixed rules, shown when a bill is short.
 *  Remount it (key) when the entries or the what-if change. */
export function WayOutPanel({ facts, shortId }: { facts: Facts; shortId?: string }) {
  const { sample } = useWorkbook();
  const [trail, setTrail] = useState<Trail[]>([]);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found>();
  const [decision, setDecision] = useState('');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const [logged, setLogged] = useState<string>();
  const [question, setQuestion] = useState('');
  const [earlier, setEarlier] = useState<Turn[]>([]);
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);

  async function find(asked?: string) {
    setTrail([]); setFound(undefined); setDecision(''); setProblem('');
    const run: AuditRun = { id: crypto.randomUUID(), at: new Date().toISOString(), by: sample ? 'ai' : 'rules', company: sample ? 'example' : 'own',
      question: asked, steps: [], ended: 'It did not finish.' };
    const finish = (result: Found) => { setLogged(browserAudit.save({ ...run, ...recordOf(result) }) ? run.id : undefined); setFound(result); };
    if (!sample) return finish({ plan: findByRules(facts), by: 'rules' });
    browserAudit.save(run);
    setBusy(true);
    const stop = new AbortController();
    controller.current = stop;
    try {
      const result = await runAgent(facts, { shortId, question: asked, earlier }, steps => {
        run.steps = steps; // Saved at every step, so a closed page still leaves a record.
        browserAudit.save(run);
        setTrail(steps);
      }, stop.signal);
      const said = result.answer?.text;
      if (asked && said) setEarlier(turns => [...turns, { question: asked, answer: said.slice(0, 600) }].slice(-2));
      if (asked) return finish({ ...result, by: 'ai', question: asked, note: result.answer ? undefined
        : result.plan ? 'The AI stopped before writing an answer, but it found a plan that passed the checks.'
        : `${result.stopped ? STOPPED[result.stopped] : 'The AI ran out of steps before it had an answer that passed the checks.'} No answer is shown.` });
      const { plan, stopped } = result;
      if (plan) return finish({ plan, by: 'ai' });
      finish({ plan: findByRules(facts), by: 'rules', note: stopped ? STOPPED[stopped] : 'The AI found no plan that passed the checks.' });
    } catch { /* The panel was closed. */ } finally { if (!stop.signal.aborted) setBusy(false); }
  }

  function decide(choice: 'approved' | 'rejected'): boolean {
    if (name.trim().length < 2) { setProblem('Type your name first. It goes in the audit trail.'); return false; }
    if (!logged || !browserAudit.decide(logged, { choice, by: name.trim(), at: new Date().toISOString() })) {
      setProblem('This browser could not save the audit trail, so the decision was not recorded.');
      return false;
    }
    setProblem('');
    return true;
  }

  async function approve(plan: Accepted) {
    if (!decide('approved')) return;
    const text = draftEmail(plan);
    try {
      await navigator.clipboard.writeText(text);
      setDecision('Approved and saved in the audit trail. The email is copied, so you can paste it and send it yourself. Change the due date only once they agree.');
    } catch { setDecision('Approved and saved in the audit trail. Copy the email below and send it yourself. Change the due date only once they agree.'); }
  }

  const plan = found?.plan;
  const ask = (text: string) => { setQuestion(text); void find(text); };
  return <Panel aria-labelledby="way-out-title">
    <PanelHead><h2 id="way-out-title">{sample ? 'Ask the AI agent' : 'Find a way out'}</h2>
      {shortId && <Button isLoading={busy} variant={sample ? 'secondary' : 'primary'} onClick={() => void find()}>Find a way out</Button>}</PanelHead>
    <Small>{sample ? 'Ask anything. It decides whether to search the contracts and emails, read the page, run the calculator or just answer. Code checks what it says about the company. Your question is sent to the AI, so leave out private details.'
      : 'Checks the contracts and emails you saved in Bills & Terms for one change they allow. This runs on your device with fixed rules, not AI, and nothing is uploaded.'}</Small>
    {sample && <>
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (question.trim().length > 2) ask(question.trim()); }}
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8 }}>
        <TextInput aria-label="Your question" maxLength={200} placeholder="Ask anything" value={question} onChange={e => setQuestion(e.target.value)} />
        <Button type="submit" isLoading={busy}>Ask</Button>
      </form>
      <Row role="group" aria-label="Questions to try">{SAMPLES.map(text =>
        <Button key={text} size="sm" variant="secondary" style={{ whiteSpace: 'normal', height: 'auto', minHeight: 32, paddingBlock: 6, textAlign: 'left' }} disabled={busy} onClick={() => ask(text)}>{text}</Button>)}</Row>
    </>}
    {trail.length > 0 && <Steps aria-label="Steps taken">{trail.map((step, i) => <li key={i}>{step.text}{step.result && <Result $good={step.good}>{step.result}</Result>}</li>)}</Steps>}
    <div role="status">
      {busy && <Small>Thinking about the next step…</Small>}
      {found?.note && <Problem>{found.note}{!found.question && (plan ? ' Fixed rules read the papers instead and found this.' : ' Fixed rules read the papers instead.')}</Problem>}
      {found && !found.question && !plan && <p>No single change in {sample ? 'these' : 'your saved'} papers covers every bill.{!sample && !facts.documents.length && ' Add a contract or email in Bills & Terms first.'}</p>}
      {found?.answer && <Plan>
        <Label>{found.answer.byCode ? 'The AI did not finish, so this comes straight from the calculator' : found.answer.general ? 'From the AI’s general knowledge, not checked' : 'Answer from the AI agent'}</Label>
        {found.question && <Small>You asked: {found.question}</Small>}
        <p style={{ fontSize: 18 }}>{found.answer.text}</p>
        {found.answer.paper && <div><Small>{found.answer.paper.title}, {found.answer.paper.company}, {longDay(found.answer.paper.date)}</Small><blockquote>“{found.answer.quote}”</blockquote></div>}
        {found.answer.fee && <p><strong>The same paper also says:</strong> “{found.answer.fee}”</p>}
        {found.calculations?.map((item, i) => <p key={i}><strong>Calculator, {item.title}:</strong> {item.result}</p>)}
      </Plan>}
      {found?.question && !found.answer && found.calculations?.map((item, i) => <p key={i}><strong>Calculator, {item.title}:</strong> {item.result}</p>)}
    </div>
    {plan && <Plan>
      <Label>{found.question ? 'A plan it tested, accepted by the calculator' : found.by === 'ai' ? 'Recommended plan, found by the AI agent' : 'Recommended plan, found by fixed rules'}</Label>
      <h3>{summary(plan)}</h3>
      <p>It costs <strong>{cad(plan.costCents)}</strong>{plan.feePercent > 0 && ` (the ${plan.feePercent}% ${plan.plan.action === 'delay' ? 'fee' : 'discount'})`}. Every bill is then covered,
        and your lowest balance is {cad(plan.result.lowest.balance)} on {longDay(plan.result.lowest.date)}.</p>
      <div><Small>{plan.paper.title}, {plan.paper.company}, {longDay(plan.paper.date)}</Small><blockquote>“{plan.plan.quote}”</blockquote></div>
      <Label>Draft email</Label>
      <pre>{draftEmail(plan)}</pre>
      {decision ? <p role="status">{decision}</p> : <>
        <FieldLabel>Your name<TextInput autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></FieldLabel>
        <Row><Button onClick={() => void approve(plan)}>Approve and copy email</Button>
          <Button variant="secondary" onClick={() => { if (decide('rejected')) setDecision('Rejected and saved in the audit trail.'); }}>Reject</Button></Row>
        {problem && <Problem role="alert">{problem}</Problem>}</>}
    </Plan>}
  </Panel>;
}

const summary = ({ plan, entry, newDate }: Accepted) => plan.action === 'delay'
  ? `Pay ${entry.name} ${plan.days} days later, on ${longDay(newDate)}`
  : `Offer ${entry.name} a discount to pay ${plan.days} days early, by ${longDay(newDate)}`;

const recordOf = ({ by, note, answer, plan }: Found): Partial<AuditRun> => ({
  by, ended: note ?? (answer ? answer.byCode ? 'The AI did not finish, so code wrote the answer from the calculator.' : answer.general ? 'It answered from general knowledge.' : 'The answer passed the checks.' : plan ? 'A plan passed the checks.' : 'No single change covers every bill.'),
  ...(answer && { answer: { text: answer.text, checked: !answer.general, ...(answer.paper && { paper: `${answer.paper.title}, ${answer.paper.company}`, quote: answer.quote }) } }),
  ...(plan && { plan: { text: summary(plan), costCents: plan.costCents, paper: `${plan.paper.title}, ${plan.paper.company}`, quote: plan.plan.quote } }),
});
