import { useState } from 'react';
import styled from 'styled-components';
import { Button } from '@/components/primitives';
import { browserAudit, KEEP, type AuditRun } from '@/features/audit/audit';
import { Intro, Page, Panel, PanelHead, Row, Small } from '@/features/shortfall/ui';
import { formatMoney } from '@/utils/format';

const Runs = styled.ul`
  list-style: none; margin: 0; padding: 0; display: grid; gap: 12px;
  > li { min-width: 0; padding: 14px; border: 1px solid ${({ theme }) => theme.color.border}; font-size: 14px; overflow-wrap: anywhere; }
  summary { cursor: pointer; font-weight: 500; }
  ol { margin: 12px 0; padding-left: 22px; display: grid; gap: 8px; }
  p { margin: 6px 0; }
`;
const Result = styled.span<{ $good?: boolean }>`display: block; font-size: 13px; color: ${({ theme, $good }) => $good ? theme.color.success : theme.color.textMuted};`;
const when = (iso: string) => new Date(iso).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' });
const decided = ({ plan, decision }: AuditRun) => decision ? `${decision.choice === 'approved' ? 'Approved' : 'Rejected'} by ${decision.by}, ${when(decision.at)}`
  : plan ? 'No decision yet' : 'No plan to approve';

function download(runs: AuditRun[]) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(runs, null, 2)], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'finvision-audit-trail.json' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AuditPage() {
  const [runs, setRuns] = useState(() => browserAudit.list());
  return <Page>
    <header><h1>Audit trail</h1>
      <Intro>Every question and plan, each step taken, what the checks rejected, and who approved or rejected the plan.</Intro>
      <Small>Saved in this browser only, up to the last {KEEP} runs. There are no accounts, so the name is what the person typed, and anyone who uses this browser can see or delete the record.</Small></header>
    <Panel aria-labelledby="runs-title">
      <PanelHead><h2 id="runs-title">Runs</h2>{runs.length > 0 && <Row>
        <Button size="sm" variant="secondary" onClick={() => download(runs)}>Download</Button>
        <Button size="sm" variant="ghost" onClick={() => {
          if (window.confirm('Delete the whole audit trail from this browser? This cannot be undone.')) { browserAudit.clear(); setRuns([]); }
        }}>Delete all</Button></Row>}</PanelHead>
      {runs.length === 0 ? <p>Nothing yet. Ask the AI agent a question or use “Find a way out” in the Calculator, and it appears here.</p>
        : <Runs>{runs.map(run => <li key={run.id}>
          <details><summary>{run.question ?? 'Find a way out'}</summary>
            {run.steps.length > 0 && <ol>{run.steps.map((step, i) => <li key={i}>{step.text}{step.result && <Result $good={step.good}>{step.result}</Result>}</li>)}</ol>}
            <p><strong>How it ended:</strong> {run.ended}</p>
            {run.answer && <p><strong>Answer{run.answer.checked ? '' : ' (general knowledge, not checked)'}:</strong> {run.answer.text}</p>}
            {run.answer?.paper && <p>{run.answer.paper}: “{run.answer.quote}”</p>}
            {run.plan && <><p><strong>Plan:</strong> {run.plan.text}. Cost {formatMoney(run.plan.costCents / 100, { currency: 'CAD' })}.</p>
              <p>{run.plan.paper}: “{run.plan.quote}”</p></>}
          </details>
          <Small>{when(run.at)} · {run.by === 'ai' ? 'AI agent' : 'Fixed rules, no AI'} · {run.company === 'example' ? 'Example company' : 'Your bills'}</Small>
          <p><strong>{decided(run)}</strong></p>
        </li>)}</Runs>}
    </Panel>
  </Page>;
}
