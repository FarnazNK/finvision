import { useEffect, useState } from 'react';
import styled, { useTheme } from 'styled-components';
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Action, Field, Form, Muted, Select, Warning } from '@/components/layout/ResearchWorkspace';
import { Card } from '@/components/primitives';
import { fetchDataset, type Dataset } from '@/services/marketDatasets';
import type { PublicFxSeries } from '@/services/schemas';
import { formatMoney } from '@/utils/format';
import { paymentRisk } from './paymentRisk';

const cad = (cents: number) => formatMoney(cents / 100, { currency: 'CAD' });
const validAmount = (value: string) =>
  /^\d+(\.\d{0,2})?$/.test(value) && Number(value) > 0 && Number(value) <= 1e9;

const Inputs = styled(Form)`
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  label { min-width: 0; }
`;
const Results = styled.div`
  display: grid;
  gap: 18px;
  grid-template-columns: minmax(0, 1fr);
  @media (min-width: 1050px) {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }
  > * { min-width: 0; }
`;
const Summary = styled.div`
  display: grid;
  gap: 12px;
  font-variant-numeric: tabular-nums;
  strong { font-size: clamp(22px, 2.5vw, 32px); overflow-wrap: anywhere; }
  div { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  p { margin: 0; }
`;
const Balance = styled.p<{ $short: boolean }>`
  padding: 12px 0 0;
  border-top: 1px solid ${({ theme }) => theme.color.border};
  color: ${({ theme, $short }) => $short ? theme.color.warn : theme.color.success};
  font-weight: 600;
`;

export function usePaymentForm() {
  const [series, setSeries] = useState<PublicFxSeries>('FXUSDCAD');
  const [amount, setAmount] = useState('5000');
  const [months, setMonths] = useState(3);
  const [budget, setBudget] = useState('7000');
  const [example, setExample] = useState(true);
  return { series, setSeries, amount, setAmount, months, setMonths, budget, setBudget, example, setExample };
}

export function PaymentRiskCard({ form }: { form: ReturnType<typeof usePaymentForm> }) {
  const { series, setSeries, amount, setAmount, months, setMonths, budget, setBudget } = form;
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<Dataset>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setHistory(undefined);
    setFailed(false);
    fetchDataset(series, 365, controller.signal).then(
      data => {
        if (controller.signal.aborted) return;
        if (data.source !== 'Bank of Canada' || data.frequency !== 'daily') setFailed(true);
        else setHistory(data);
      },
      () => { if (!controller.signal.aborted) setFailed(true); },
    );
    return () => controller.abort();
  }, [series, attempt]);

  const valid = validAmount(amount) && validAmount(budget);
  return <>
    <Card title={form.example ? 'Example payment · edit the amounts below' : 'Your upcoming payment'}>
      <Inputs onChange={() => form.setExample(false)}>
        <label htmlFor="payment-amount">Amount owed
          <Field id="payment-amount" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} />
        </label>
        <label htmlFor="payment-currency">Currency
          <Select id="payment-currency" value={series} onChange={e => setSeries(e.target.value as PublicFxSeries)}>
            <option value="FXUSDCAD">USD · US dollar</option>
            <option value="FXEURCAD">EUR · Euro</option>
            <option value="FXGBPCAD">GBP · British pound</option>
          </Select>
        </label>
        <label htmlFor="payment-due">Due in
          <Select id="payment-due" value={months} onChange={e => setMonths(Number(e.target.value))}>
            <option value="1">1 month</option>
            <option value="3">3 months</option>
            <option value="6">6 months</option>
          </Select>
        </label>
        <label htmlFor="payment-budget">My budget (CAD)
          <Field id="payment-budget" type="number" min="0.01" step="0.01" value={budget} onChange={e => setBudget(e.target.value)} />
        </label>
      </Inputs>
    </Card>
    {!valid ? <Warning>Enter amounts from 0.01 to 1 billion with up to two decimal places.</Warning>
      : failed ? <div>Bank of Canada rates unavailable. <Action onClick={() => setAttempt(attempt + 1)}>Retry</Action></div>
      : history?.series === series
        ? <PaymentResults history={history} months={months} amount={Number(amount)} budget={Number(budget)} />
        : <Muted role="status">Loading published rates…</Muted>}
  </>;
}

interface PaymentInputs {
  history: Dataset;
  months: number;
  amount: number;
  budget: number;
}

function PaymentResults({ history, months, amount, budget }: PaymentInputs) {
  const theme = useTheme();
  const result = paymentRisk(history.observations, amount, months);
  if (!result) return <Warning>Not enough published rates for this period.</Warning>;

  const { current, extra, stressed, worst, costs } = result;
  const budgetCents = Math.round(budget * 100);
  const currentBalance = budgetCents - current;
  const balance = budgetCents - stressed;
  const tick = { fill: theme.color.textMuted, fontSize: 11 };
  return <>
    {history.freshness === 'older_than_expected' &&
      <Warning>Rates are {history.ageDays} days old. The last available rate is from {history.asOf}.</Warning>}
    <Results>
      <Card title="Would my budget cover it?">
        <Summary aria-live="polite">
          <div>Cost on {history.asOf}<b>{cad(current)}</b></div>
          <Muted>At the latest rate, you’re {currentBalance < 0
            ? `${cad(-currentBalance)} short`
            : `within budget with ${cad(currentBalance)} left`}.</Muted>
          <div>Largest {months}-month increase<b>+{cad(extra)}</b></div>
          <Muted>Cost if that increase happened again</Muted>
          <strong>{cad(stressed)}</strong>
          <Balance $short={balance < 0}>
            {balance < 0 ? `You’d be ${cad(-balance)} short.` : `You’d have ${cad(balance)} left.`}
          </Balance>
          <Muted>Uses the same dollar increase at the latest rate. Bank fees and exchange spreads are excluded.</Muted>
        </Summary>
      </Card>
      <Card title={`Cost in CAD of ${formatMoney(amount, { currency: history.series.slice(2, 5) })} ${history.series.slice(2, 5)}`}>
        <ResponsiveContainer width="100%" height={210}>
          <LineChart data={costs} margin={{ right: 16, top: 10 }}>
            <CartesianGrid vertical={false} stroke={theme.color.border} />
            <XAxis dataKey="date" tick={tick} tickFormatter={date => date.slice(0, 7)} minTickGap={30} />
            <YAxis domain={['auto', 'auto']} tick={tick} tickFormatter={value => String(value / 100)} />
            <Tooltip formatter={(value: number) => cad(value)} contentStyle={{ background: theme.color.surfaceSolid }} />
            {extra > 0 && <ReferenceArea x1={worst.start.date} x2={worst.finish.date} fill={theme.color.primary} fillOpacity={0.15} />}
            <Line dataKey="cents" name="Payment" stroke={theme.color.primary} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
        <Muted>{extra > 0
          ? `Largest rise in the shaded period, from ${cad(worst.start.cents)} on ${worst.start.date} to ${cad(worst.finish.cents)} on ${worst.finish.date}.`
          : `No increase over the available ${months}-month periods.`}</Muted>
      </Card>
    </Results>
    <Muted>
      <a href={history.sourceUrl}>Bank of Canada</a> · {costs[0].date} to {history.asOf}.
      {' '}Each comparison uses the last rate on or up to four days before the due date.
      Historical changes can be exceeded in the future.
    </Muted>
  </>;
}
