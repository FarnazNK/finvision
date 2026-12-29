import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { useWorkbook } from '@/features/ledger/WorkbookContext';
import { Label, Panel, PanelHead, Problem, Row, Small } from '@/features/shortfall/ui';
import { formatMoney } from '@/utils/format';
import { runAgent, type StopReason, type Trail } from './agent';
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
const STOPPED: Record<StopReason, string> = {
  ai_off: 'The AI is turned off right now.',
  limit: 'The AI has reached its limit for now.',
  ai_error: 'The AI could not finish.',
};

interface Found { plan?: Accepted; by: 'ai' | 'rules'; note?: string }

/** Shown only when a bill is short. Remount it (key) when the entries or the what-if change. */
export function WayOutPanel({ facts, shortId }: { facts: Facts; shortId: string }) {
  const { sample, update } = useWorkbook();
  const [trail, setTrail] = useState<Trail[]>([]);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found>();
  const [decision, setDecision] = useState('');
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);

  async function find() {
    setTrail([]); setFound(undefined); setDecision('');
    if (!sample) return setFound({ plan: findByRules(facts), by: 'rules' });
    setBusy(true);
    const stop = new AbortController();
    controller.current = stop;
    try {
      const { plan, stopped } = await runAgent(facts, shortId, setTrail, stop.signal);
      if (plan) return setFound({ plan, by: 'ai' });
      setFound({ plan: findByRules(facts), by: 'rules', note: stopped ? STOPPED[stopped] : 'The AI found no plan that passed the checks.' });
    } catch { /* The panel was closed. */ } finally { if (!stop.signal.aborted) setBusy(false); }
  }

  async function approve(plan: Accepted) {
    const text = draftEmail(plan);
    update(book => ({ ...book, decisions: [{ id: crypto.randomUUID(), date: facts.today, text: summary(plan) }, ...book.decisions].slice(0, 100) }), true);
    try {
      await navigator.clipboard.writeText(text);
      setDecision('Approved. The email is copied, so you can paste it and send it yourself. Change the due date only once they agree.');
    } catch { setDecision('Approved. Copy the email below and send it yourself. Change the due date only once they agree.'); }
  }

  const plan = found?.plan;
  return <Panel aria-labelledby="way-out-title">
    <PanelHead><h2 id="way-out-title">Find a way out</h2>
      <Button isLoading={busy} onClick={() => void find()}>{found ? 'Look again' : 'Find a way out'}</Button></PanelHead>
    <Small>{sample ? 'An AI agent reads the made-up papers of these example companies and looks for one change they allow. The calculator checks every plan. Nothing is sent to anyone.'
      : 'Checks the contracts and emails you saved in Bills & Terms for one change they allow. This runs on your device with fixed rules, not AI, and nothing is uploaded.'}</Small>
    {trail.length > 0 && <Steps aria-label="Steps taken">{trail.map((step, i) => <li key={i}>{step.text}{step.result && <Result $good={step.good}>{step.result}</Result>}</li>)}</Steps>}
    <div role="status">
      {busy && <Small>Thinking about the next step…</Small>}
      {found?.note && <Problem>{found.note} {plan ? 'Fixed rules read the papers instead and found this.' : 'Fixed rules read the papers instead.'}</Problem>}
      {found && !plan && <p>No single change in {sample ? 'these' : 'your saved'} papers covers every bill.{!sample && !facts.documents.length && ' Add a contract or email in Bills & Terms first.'}</p>}
    </div>
    {plan && <Plan>
      <Label>{found.by === 'ai' ? 'Recommended plan, found by the AI agent' : 'Recommended plan, found by fixed rules'}</Label>
      <h3>{summary(plan)}</h3>
      <p>It costs <strong>{cad(plan.costCents)}</strong>{plan.feePercent > 0 && ` (the ${plan.feePercent}% ${plan.plan.action === 'delay' ? 'fee' : 'discount'})`}. Every bill is then covered,
        and your lowest balance is {cad(plan.result.lowest.balance)} on {longDay(plan.result.lowest.date)}.</p>
      <div><Small>{plan.paper.title}, {plan.paper.company}, {longDay(plan.paper.date)}</Small><blockquote>“{plan.plan.quote}”</blockquote></div>
      <Label>Draft email</Label>
      <pre>{draftEmail(plan)}</pre>
      {decision ? <p role="status">{decision}</p> : <Row>
        <Button onClick={() => void approve(plan)}>Approve and copy email</Button>
        <Button variant="secondary" onClick={() => { setFound(undefined); setTrail([]); }}>Reject</Button></Row>}
    </Plan>}
  </Panel>;
}

const summary = ({ plan, entry, newDate }: Accepted) => plan.action === 'delay'
  ? `Pay ${entry.name} ${plan.days} days later, on ${longDay(newDate)}`
  : `Offer ${entry.name} a discount to pay ${plan.days} days early, by ${longDay(newDate)}`;
