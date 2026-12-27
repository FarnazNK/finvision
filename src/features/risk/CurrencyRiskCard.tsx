/**
 * "What could this have cost me?" for the three published Bank of Canada rates.
 *
 * The API calculates every return and drawdown; this card only scales the drawdown
 * by the visitor's amount and compares it with their limit. Those two values leave
 * the browser only when the visitor asks a question; the API then masks them
 * before the model sees anything. It describes the past and never suggests a trade.
 */
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import styled from 'styled-components';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { Action, Field, Form, Muted, Select, TableScroll } from '@/components/layout/ResearchWorkspace';
import { CitedAnswer } from '@/features/insights/CitedAnswer';
import { API_BASE_URL } from '@/services/apiConfig';
import { insightsResponseSchema, type InsightsResponse } from '@/services/schemas';
import { formatMoney, formatPercent } from '@/utils/format';

const PAIRS = [
  { key: 'USD/CAD', name: 'US dollar' },
  { key: 'EUR/CAD', name: 'Euro' },
  { key: 'GBP/CAD', name: 'British pound' },
] as const;

const assetSchema = z.object({
  totalReturn: z.number().finite(),
  annualizedVolatility: z.number().finite().nonnegative(),
  maxDrawdown: z.number().finite().min(-1).max(0),
});
const reportSchema = z.object({
  dataMode: z.literal('published'),
  baseCurrency: z.literal('CAD'),
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(2),
  risk: z.object({
    assets: z.object({ 'USD/CAD': assetSchema, 'EUR/CAD': assetSchema, 'GBP/CAD': assetSchema }),
  }),
});
type Report = z.infer<typeof reportSchema>;

const SUGGESTIONS = [
  'Explain my result',
  'Which one dropped the least?',
  'What if I had $10,000?',
  'What does biggest drop mean?',
  'Compare my loss with bond yields',
];

const cad = (value: number) => formatMoney(value, { currency: 'CAD' });
const validMoney = (raw: string, min: number) =>
  raw.trim() !== '' && Number.isFinite(Number(raw)) && Number(raw) >= min && Number(raw) <= 1e9;

const Stack = styled.div`display: grid; gap: 14px; min-width: 0;`;
const Ask = styled.form`
  display: grid; gap: 10px; margin-top: 18px; padding-top: 16px;
  border-top: 1px solid ${({ theme }) => theme.color.border};
  label { font-weight: 600; font-size: 14px; }
`;
const AskRow = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px;`;
const Suggestions = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;
const Inputs = styled(Form)`grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); align-items: end;`;

export function CurrencyRiskCard({ showChat = false }: { showChat?: boolean }) {
  const [amount, setAmount] = useState('5000');
  const [limit, setLimit] = useState('200');
  const [days, setDays] = useState('365');
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState<Report>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setReport(undefined);
    setFailed(false);
    fetch(`${API_BASE_URL}/api/analytics/published-fx-risk?days=${days}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Currency risk unavailable');
        const parsed = reportSchema.parse(await response.json());
        if (!controller.signal.aborted) setReport(parsed);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [days, attempt]);

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<InsightsResponse>();
  const [asking, setAsking] = useState(false);
  // Answered questions, kept only on this page so a follow-up makes sense.
  const [history, setHistory] = useState<string[]>([]);
  const [askFailed, setAskFailed] = useState(false);
  const askRef = useRef<AbortController | null>(null);

  // An answer belongs to the exact inputs it was asked for.
  useEffect(() => {
    setAnswer(undefined);
    setHistory([]);
    setQuestion('');
    setAsking(false);
    setAskFailed(false);
    return () => askRef.current?.abort();
  }, [amount, limit, days]);

  async function ask(raw: string, earlier: string[] = history) {
    const text = raw.trim();
    if (!text) return;
    askRef.current?.abort();
    const controller = new AbortController();
    askRef.current = controller;
    setQuestion(text);
    setAnswer(undefined);
    setHistory(earlier);
    setAsking(true);
    setAskFailed(false);
    try {
      const response = await fetch(`${API_BASE_URL}/api/insights/currency-risk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, amount: Number(amount), limit: Number(limit), days: Number(days), ...(earlier.length && { history: earlier }) }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Answer unavailable');
      const parsed = insightsResponseSchema.parse(await response.json());
      if (controller.signal.aborted) return;
      setAnswer(parsed);
      if (!parsed.guardrail?.startsWith('refused:')) {
        setHistory([...earlier, text].slice(-3));
        setQuestion('');
      }
    } catch {
      if (!controller.signal.aborted) setAskFailed(true);
    } finally {
      if (!controller.signal.aborted) setAsking(false);
    }
  }

  const valid = validMoney(amount, 1) && validMoney(limit, 0);

  return (
    <Card
      title="Your numbers"
      description="US dollar, euro and British pound against the Canadian dollar."
    >
      <Stack>
        <Inputs>
          <label htmlFor="fx-risk-amount">Your amount (CAD)<Field id="fx-risk-amount" type="number" min="1" max="1000000000" value={amount} onChange={(e: ChangeEvent<HTMLInputElement>) => setAmount(e.target.value)} /></label>
          <label htmlFor="fx-risk-limit">Biggest loss you could accept (CAD)<Field id="fx-risk-limit" type="number" min="0" max="1000000000" value={limit} onChange={(e: ChangeEvent<HTMLInputElement>) => setLimit(e.target.value)} /></label>
          <label htmlFor="fx-risk-days">Look back<Select id="fx-risk-days" value={days} onChange={(e: ChangeEvent<HTMLSelectElement>) => setDays(e.target.value)}><option value="90">3 months</option><option value="365">1 year</option></Select></label>
        </Inputs>
        <div>
          {failed ? (
            <>
              <p role="alert">The rates are not available right now.</p>
              <Action variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Try again</Action>
            </>
          ) : !report ? (
            <p role="status">Loading rates…</p>
          ) : !valid ? (
            <p role="status">Enter an amount of at least $1 and a limit of $0 or more.</p>
          ) : (
            <TableScroll tabIndex={0} role="region" aria-label="Currency risk results">
              <table>
                <thead>
                  <tr><th>Currency</th><th>Change</th><th>Biggest drop</th><th>Drop on your amount</th></tr>
                </thead>
                <tbody>
                  {PAIRS.map(({ key, name }) => {
                    const asset = report.risk.assets[key];
                    const loss = Number(amount) * Math.abs(asset.maxDrawdown);
                    return (
                      <tr key={key}>
                        <td><strong>{name}</strong><Muted>{key}</Muted></td>
                        <td>{formatPercent(asset.totalReturn)}</td>
                        <td>{formatPercent(Math.abs(asset.maxDrawdown), { signed: false })}</td>
                        <td><strong>{cad(loss)}</strong><Muted>{loss > Number(limit) ? 'Above your limit' : 'Within your limit'}</Muted></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          )}
          {report && (
            <Muted>
              {report.dates[0]} to {report.dates[report.dates.length - 1]}. The drop assumes you exchanged your
              Canadian dollars at the highest rate before the fall. Excludes fees and interest. Past drops do not
              predict future ones.
            </Muted>
          )}
          <Muted>
            Source: <a href="https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/" target="_blank" rel="noopener noreferrer">Bank of Canada</a>.
            {showChat
              ? 'Your amount and limit stay in this browser unless you ask a question. The server masks figures before asking AI. '
              : 'Your amount and limit stay in this browser. '}
            Information only, not investment advice.
          </Muted>
          {showChat && report && valid && (
            <Ask onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(question); }}>
              <label htmlFor="risk-question">Ask about your result</label>
              <AskRow>
                <Field id="risk-question" maxLength={300} value={question} placeholder={history.length ? 'e.g. and the pound?' : 'e.g. What if my limit was $500?'}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setQuestion(e.target.value)} />
                <Action type="submit" disabled={asking || !question.trim()}>{asking ? 'Checking…' : 'Ask'}</Action>
              </AskRow>
              <Suggestions>
                {SUGGESTIONS.map((text) => (
                  <Action key={text} type="button" variant="secondary" size="sm" disabled={asking} onClick={() => void ask(text, [])}>{text}</Action>
                ))}
              </Suggestions>
              {history.length > 0 && !asking && (
                <Muted as="div">
                  {!question && <>You asked: {history[history.length - 1]} </>}
                  <Action type="button" variant="secondary" size="sm" onClick={() => { setHistory([]); setAnswer(undefined); setQuestion(''); }}>Start over</Action>
                </Muted>
              )}
              {askFailed && <p role="alert">An answer is unavailable right now. The table above is not affected.</p>}
              {answer && <CitedAnswer result={answer} />}
            </Ask>
          )}
        </div>
      </Stack>
    </Card>
  );
}
