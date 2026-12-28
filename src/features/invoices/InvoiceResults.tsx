import styled from 'styled-components';
import { Card } from '@/components/primitives';
import { Action, Muted } from '@/components/layout/ResearchWorkspace';
import { formatMoney } from '@/utils/format';
import type { Evaluation } from './agent';

const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });
const Summary = styled.div`
  display: grid;
  gap: 12px;
  font-variant-numeric: tabular-nums;
  p, button { overflow-wrap: anywhere; white-space: normal; max-width: 100%; }
  strong { font-size: 20px; overflow-wrap: anywhere; }
  details { padding: 12px 0; border-top: 1px solid ${({ theme }) => theme.color.border}; }
  summary { cursor: pointer; overflow-wrap: anywhere; }
  details p { margin-top: 10px; font-size: 13px; }
  a { text-decoration: underline; }
`;
const heading = {
  coverage: 'Can I cover the bills?',
  gap: 'First cash shortfall',
  fx: 'If foreign bills get more expensive',
  compare: 'Which receipt matters most?',
  late: 'If customers pay late',
};

interface ResultProps {
  result: Evaluation;
  followUp: (reference: string) => void;
}

function ReceiptComparison({ result, followUp }: ResultProps) {
  const { comparisons, plan } = result;
  const highest = comparisons[0].additional;
  const tied = comparisons.filter(item => item.additional === highest);
  return <>
    <Muted>Tested each receipt {plan.delayDays} days late, one at a time. All other receipts stayed on time.</Muted>
    <strong>{highest > 0
      ? `${tied.map(item => item.receipt.invoice.reference).join(', ')} — ${cad(highest)} more cash needed${tied.length > 1 ? ' in each case' : ''}`
      : 'No individual delay increases the total cash needed.'}</strong>
    {comparisons.map(({ receipt, delayedUntil, additional, affected, scenario }) => (
      <div key={receipt.invoice.reference}>
        <p><b>{receipt.invoice.reference}</b> · {cad(receipt.cents)} moves from {receipt.date} to {delayedUntil}</p>
        {affected && <p>First bill with a bigger shortfall: {affected.invoice.reference} on {affected.date}
          {' '}({cad(-affected.balance)} short).</p>}
        <Muted>Cash needed beyond your starting balance: {cad(scenario.buffer)} ({cad(additional)} more than on time).</Muted>
        <Action type="button" size="sm" onClick={() => followUp(receipt.invoice.reference)}>
          Try a different delay for {receipt.invoice.reference}
        </Action>
      </div>
    ))}
    <b>On-time balances and sources</b>
  </>;
}

export function InvoiceResults({ result, followUp }: ResultProps) {
  const { scenario, base, tool, plan, ai, count } = result;
  const first = scenario.firstGap;
  return (
    <Card title={heading[tool]}>
      <Summary role="status">
        <Muted>{ai ? 'AI matched your question' : 'Rule-based check'} · {plan.today} through {plan.through}</Muted>
        {tool === 'compare' && <ReceiptComparison result={result} followUp={followUp} />}
        {tool === 'late' && <p>{plan.delayedRef || 'All customer receipts'} delayed by {plan.delayDays} days.</p>}
        {tool === 'fx' && <p>Each foreign bill repeats its largest cost increase over the same number of days in the past year.
          These increases can come from different dates. Receipts use the latest rate.</p>}
        {first ? <>
          <strong>{cad(-first.balance)} short on {first.date} after {first.invoice.reference}</strong>
          <p>To cover every bill on time, you’d need {cad(scenario.buffer)} more at the start.</p>
        </> : <strong>All bills in this period are covered.</strong>}
        {scenario !== base && <p>With on-time payments at the latest rates, the extra cash needed is {cad(base.buffer)}.</p>}
        <p>{cad(plan.opening)} available + {cad(scenario.receipts)} incoming − {cad(scenario.bills)} due
          {' = '}<b>{cad(scenario.balance)} at the end</b></p>
        <Muted>Payments go out before receipts on the same day. Excludes fees and spreads.
          Open each entry to check the source and conversion.</Muted>
        {scenario.timeline.map(event => (
          <details key={event.invoice.reference}>
            <summary>
              {event.date} · {event.invoice.reference} · {event.receipt ? '+' : '−'}{cad(event.cents)}
              {' · '}Balance {cad(event.balance)}
            </summary>
            <p>{event.invoice.source} · {event.invoice.reference} · {event.invoice.currency} {event.invoice.amount} due {event.invoice.due}</p>
            {event.rate && <p>
              <a href={event.rate.url} target="_blank" rel="noopener noreferrer">Bank of Canada</a>
              {' '}on {event.rate.date} · 1 {event.invoice.currency} = {event.rate.value} CAD
            </p>}
            {event.risk && <p>{cad(event.risk.current)} at the latest rate plus {cad(event.risk.extra)} historical increase.
              {event.risk.extra > 0 && ` From ${cad(event.risk.worst.start.cents)} on ${event.risk.worst.start.date} to ${cad(event.risk.worst.finish.cents)} on ${event.risk.worst.finish.date}.`}</p>}
          </details>
        ))}
        {count > scenario.timeline.length && <Muted>Entries outside this period: {count - scenario.timeline.length}.</Muted>}
      </Summary>
    </Card>
  );
}
