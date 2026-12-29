import { useState } from 'react';
import styled from 'styled-components';
import { Action, Controls, Muted } from '@/components/layout/ResearchWorkspace';
import { Button, Card } from '@/components/primitives';
import type { Report, Step } from './investigate';

const GUIDE = 'https://github.com/FarnazNK/finvision/blob/main/docs/payables-automation.md';
const Body = styled.div`
  display: grid;
  gap: 14px;
  strong { font-size: 20px; overflow-wrap: anywhere; }
  ul { display: grid; gap: 6px; margin: 0; padding-left: 18px; }
  a { text-decoration: underline; }
`;
const Steps = styled.ol`
  display: grid;
  gap: 8px;
  margin: 0;
  padding-left: 22px;
  li > div { display: flex; flex-wrap: wrap; gap: 2px 12px; justify-content: space-between; }
`;
const Decision = styled.div`
  display: grid;
  gap: 10px;
  border-top: 1px solid ${({ theme }) => theme.color.border};
  padding-top: 14px;
`;
const heading = { ok: 'Your plan holds up', at_risk: 'Covered, but at risk', short: 'You will be short' };

export function Investigation({ steps, report }: { steps: Step[]; report?: Report }) {
  const [decision, setDecision] = useState<'approved' | 'dismissed'>();
  const ai = steps.filter(step => step.by === 'AI').length;
  return <Card title="Agent investigation">
    <Body>
      <Steps aria-label="Checks the agent ran">
        {steps.map(step => <li key={step.action}><div>
          <span>{step.label}{step.action !== 'finish' && <>: <b>{step.outcome.split(',')[0]}</b></>}</span>
          <Muted>{step.by === 'AI' ? 'AI chose this' : 'Code chose this'}</Muted>
        </div></li>)}
      </Steps>
      {report && <div role="status"><Body>
        <strong>{heading[report.status]}</strong>
        <ul>{report.findings.map(line => <li key={line}>{line}</li>)}</ul>
        <Muted>{ai ? 'AI chose the checks marked above. Code did the maths and wrote the findings.'
          : 'No AI choice was needed or available, so code chose every check.'}</Muted>
        {report.proposal ? <Decision>
          <p>Suggested follow-up: <b>{report.proposal}</b></p>
          {!decision ? <Controls>
            <Button type="button" onClick={() => setDecision('approved')}>Approve</Button>
            <Action type="button" onClick={() => setDecision('dismissed')}>Dismiss</Action>
          </Controls> : <p>{decision === 'approved'
            ? 'Approved. This page does not send anything. ' : 'Dismissed. Nothing happens. '}
            <a href={GUIDE} target="_blank" rel="noopener noreferrer">The self-hosted n8n workflow</a>
            {' '}asks in Slack and creates the task in Monday.</p>}
        </Decision> : <p>No follow-up needed.</p>}
      </Body></div>}
    </Body>
  </Card>;
}
