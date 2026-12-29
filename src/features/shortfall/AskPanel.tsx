import { useState, type FormEvent } from 'react';
import { Button } from '@/components/primitives';
import { chooseCheck, readInputs } from '@/features/invoices/agent';
import { formatMoney } from '@/utils/format';
import { BASE, type Forecast, type Scenario } from './forecast';
import { Panel, Problem, Row, Small, TextInput } from './ui';

const SUGGESTIONS = ['Can I cover my bills?', 'Which bill leaves me short?', 'What if a customer pays 14 days late?', 'What if exchange rates rise?'];
const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });

export function AskPanel({ run, today, onScenario }: {
  run: (scenario: Scenario) => Forecast; today: string; onScenario: (scenario: Scenario) => void;
}) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{ text: string; by: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask(text: string) {
    setQuestion(text);
    setAnswer(undefined);
    setError('');
    setBusy(true);
    try {
      const { delayDays } = readInputs(text, { today, through: today, opening: 0, delayDays: 14, delayedRef: '' });
      const { tool, ai } = await chooseCheck(text, new AbortController().signal);
      const scenario = { ...BASE, lateDays: tool === 'late' ? delayDays : 0, rates: tool === 'fx' ? 'worst' as const : 'latest' as const };
      const { short, lowest, end } = run(scenario);
      onScenario(scenario);
      const start = tool === 'late' ? `If every customer pays ${delayDays} days late, ` : tool === 'fx' ? 'If exchange rates repeat their largest rise of the past year, ' : '';
      const body = short ? `${short.entry ? `${short.entry.name} leaves you` : 'you start'} ${cad(short.by)} below your minimum on ${short.date}.`
        : `every bill is covered. Your lowest balance is ${cad(lowest.balance)} on ${lowest.date}, and you end at ${cad(end)}.`;
      setAnswer({ text: (start + body).replace(/^./, c => c.toUpperCase()), by: ai ? 'AI matched your question to a calculation.' : 'Matched by rules, without AI.' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That question could not be answered.');
    } finally {
      setBusy(false);
    }
  }

  return <Panel aria-labelledby="ask-title">
    <h2 id="ask-title">Ask a question</h2>
    <Small>AI reads only common question words and picks the matching calculation. The numbers are worked out here, in your browser, from your own entries.</Small>
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (question.trim()) void ask(question); }}
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8 }}>
      <TextInput aria-label="Your question" maxLength={300} placeholder="What if a customer pays three weeks late?" value={question} onChange={e => setQuestion(e.target.value)} />
      <Button type="submit" isLoading={busy}>Ask</Button>
    </form>
    <Row>{SUGGESTIONS.map(text => <Button key={text} type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void ask(text)}>{text}</Button>)}</Row>
    <div role="status">{answer && <><p>{answer.text}</p><Small>{answer.by}</Small></>}</div>
    {error && <Problem role="alert">{error}</Problem>}
  </Panel>;
}
