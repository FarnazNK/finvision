import { useState } from 'react';
import { InvoiceCheck } from '@/features/invoices/InvoiceCheck';
import { SegmentedControl } from '@/components/primitives';
import { PaymentRiskCard, usePaymentForm } from '@/features/risk/PaymentRiskCard';
import { CurrencyRiskCard } from '@/features/risk/CurrencyRiskCard';
import { Eyebrow, Workspace, WorkspaceHeader } from '@/components/layout/ResearchWorkspace';

export function RiskCheckPage() {
  const paymentForm = usePaymentForm();
  const [mode, setMode] = useState<'owe' | 'hold' | 'invoices'>('owe');
  return (
    <Workspace>
      <WorkspaceHeader>
        <div>
          <Eyebrow>Real Bank of Canada rates</Eyebrow>
          <h1>Risk Check</h1>
          <p>{mode === 'owe'
            ? 'How much extra could a foreign payment cost me in Canadian dollars?'
            : mode === 'invoices'
            ? 'Can I pay every supplier on time, even if a customer pays late?'
            : 'See how much the same Canadian dollar amount could have lost in each currency.'}</p>
        </div>
      </WorkspaceHeader>
      <div>
        <SegmentedControl label="Currency risk" value={mode} onChange={setMode}
          options={[{ value: 'owe', label: 'I owe money' }, { value: 'hold', label: 'I hold money' }, { value: 'invoices', label: 'Check invoices' }]} />
      </div>
      {mode === 'owe' && <PaymentRiskCard form={paymentForm} />}
      {mode === 'hold' && <CurrencyRiskCard />}
      <div hidden={mode !== 'invoices'}><InvoiceCheck /></div>
    </Workspace>
  );
}
