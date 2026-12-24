import { CurrencyRiskCard } from '@/features/risk/CurrencyRiskCard';
import { Eyebrow, Workspace, WorkspaceHeader } from '@/components/layout/ResearchWorkspace';

export function RiskCheckPage() {
  return (
    <Workspace>
      <WorkspaceHeader>
        <div>
          <Eyebrow>Real Bank of Canada rates</Eyebrow>
          <h1>Risk Check</h1>
          <p>Enter your money and the most you could accept losing. See what past drops would have cost you, then ask about it.</p>
        </div>
      </WorkspaceHeader>
      <CurrencyRiskCard />
    </Workspace>
  );
}
