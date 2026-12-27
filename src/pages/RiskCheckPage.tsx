import { useState } from 'react';
import { SegmentedControl } from '@/components/primitives';
import { PaymentRiskCard, usePaymentForm } from '@/features/risk/PaymentRiskCard';
import { CurrencyRiskCard } from '@/features/risk/CurrencyRiskCard';
import { Eyebrow, Workspace, WorkspaceHeader } from '@/components/layout/ResearchWorkspace';

export function RiskCheckPage() {
  const paymentForm = usePaymentForm();
  const [mode, setMode] = useState<'owe' | 'hold'>('owe');
  return (
    <Workspace>
      <WorkspaceHeader>
        <div>
          <Eyebrow>Real Bank of Canada rates</Eyebrow>
          <h1>Risk Check</h1>
          <p>{mode === 'owe'
            ? 'How much extra could a foreign payment cost me in Canadian dollars?'
            : 'See what past currency drops would have cost you, then ask about your result.'}</p>
        </div>
      </WorkspaceHeader>
      <div>
        <SegmentedControl label="Currency risk" value={mode} onChange={setMode}
          options={[{ value: 'owe', label: 'I owe money' }, { value: 'hold', label: 'I hold money' }]} />
      </div>
      {mode === 'owe' ? <PaymentRiskCard form={paymentForm} /> : <CurrencyRiskCard />}
    </Workspace>
  );
}
