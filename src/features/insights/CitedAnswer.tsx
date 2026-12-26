/**
 * Renders an assistant answer with number-level citations.
 *
 * Every figure the backend verified (citation kind "figure") is marked in the
 * text with a footnote number, and the footnotes list which tool and field the
 * number came from, plus the raw value there. Anything the backend could not
 * verify never reaches this component: it retries or answers deterministically.
 */
import { Fragment, useId } from 'react';
import styled from 'styled-components';

import type { Citation, InsightsResponse } from '@/services/schemas';

type Figure = Citation & { text: string };

const GUARDRAIL_LABELS: Record<string, string> = {
  'refused:advice': 'Not something FinVision can advise on',
  'refused:off_topic': 'Outside what FinVision covers',
  'refused:injection': 'Question not accepted',
  'fallback:offline': 'Answered without AI',
  'fallback:api_error': 'Answered without AI',
  'fallback:timeout': 'Answered without AI',
  'fallback:unverified_numbers': 'Answered without AI',
  'fallback:advice_in_output': 'Answered without AI',
  'fallback:step_limit': 'Answered without AI',
  'fallback:draft_rejected': 'Answered without AI',
  'unavailable:market_prices': 'Live prices unavailable: based on cost',
};

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SOURCE_NAMES: Record<string, string> = {
  portfolio_snapshot: 'Portfolio input', get_portfolio_summary: 'Portfolio summary',
  get_allocation: 'Asset allocation', get_concentration: 'Position concentration',
  get_top_movers: 'Market movements', get_recent_activity: 'Recent activity',
  get_cost_basis: 'Purchase cost', fx_loss_check: 'Currency risk check', yield_check: 'Government bond yields',
};
export function sourceName(ref: string) { return SOURCE_NAMES[ref] ?? 'Calculation source'; }

export function guardrailLabel(guardrail?: string | null) {
  if (!guardrail) return null;
  return GUARDRAIL_LABELS[guardrail] ?? guardrail;
}

export function CitedAnswer({ result }: { result: InsightsResponse }) {
  const id = useId();
  const figures = result.citations.filter(
    (c): c is Figure => c.kind === 'figure' && !!c.text,
  );
  const label = guardrailLabel(result.guardrail);

  const index = new Map(figures.map((f, i) => [f.text, i]));
  const parts = figures.length
    ? result.answer.split(
        new RegExp(
          `(${[...index.keys()]
            .sort((a, b) => b.length - a.length)
            .map(escapeRegExp)
            .join('|')})`,
        ),
      )
    : [result.answer];

  return (
    <Wrap role="status" aria-live="polite">
      {label && <Flag data-kind={result.guardrail?.split(':')[0]}>{label}</Flag>}
      <p>
        {parts.map((part, i) => {
          const n = index.get(part);
          if (n === undefined) return <Fragment key={i}>{part}</Fragment>;
          return (
            <Fig key={i} title={sourceName(figures[n].ref)}>
              {part}
              <sup>
                <a href={`#${id}-insight-src-${n + 1}`} aria-label={`source ${n + 1}`}>
                  {n + 1}
                </a>
              </sup>
            </Fig>
          );
        })}
      </p>

      {figures.length > 0 && (
        <Details>
          <summary>Where these numbers come from</summary>
          <Sources aria-label="Sources for each figure">
            {figures.map((f, i) => (
              <li key={f.text} id={`${id}-insight-src-${i + 1}`}>
                <strong>{f.text}</strong> · {sourceName(f.ref)}
              </li>
            ))}
          </Sources>
        </Details>
      )}

      {!!result.steps?.length && (
        <Steps aria-label="How this was answered">
          {result.steps.map((step, i) => <li key={i}><strong>{step.agent}:</strong> {step.did}</li>)}
        </Steps>
      )}

      {!result.steps?.length && !result.guardrail?.startsWith('refused:') && (
        <Meta>
          {result.model.startsWith('cloudflare:') ? 'AI chose which facts answer your question. FinVision calculated the numbers and wrote the sentences.' : 'Numbers calculated by FinVision.'}
        </Meta>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`
  margin-top: 16px;
  padding: 14px;
  border-radius: 8px;
  background: ${({ theme }) => theme.color.surfaceAlt ?? theme.color.surface};
  border: 1px solid ${({ theme }) => theme.color.border};
  p { margin: 0; line-height: 1.6; color: ${({ theme }) => theme.color.text}; }
`;

const Fig = styled.mark`
  background: transparent;
  color: inherit;
  font-weight: 600;
  border-bottom: 1px dotted ${({ theme }) => theme.color.accent};
  sup { margin-left: 1px; font-size: 10px; font-weight: 500; }
  a { color: ${({ theme }) => theme.color.accent}; text-decoration: none; }
`;

const Flag = styled.div`
  display: inline-block;
  margin-bottom: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  border: 1px solid ${({ theme }) => theme.color.border};
  color: ${({ theme }) => theme.color.textMuted};
`;

const Steps = styled.ol`
  margin: 12px 0 0;
  padding-left: 20px;
  font-size: 12px;
  line-height: 1.7;
  color: ${({ theme }) => theme.color.textMuted};
`;

const Details = styled.details`
  margin-top: 12px;
  font-size: 12px;
  summary { cursor: pointer; }
`;

const Sources = styled.ol`
  margin: 12px 0 0;
  padding-left: 18px;
  font-size: 12px;
  color: ${({ theme }) => theme.color.textMuted};
  li { margin: 2px 0; }
  code { font-size: 11px; }
`;

const Meta = styled.div`
  margin-top: 10px;
  font-size: 11px;
  color: ${({ theme }) => theme.color.textMuted};
`;
