import { Card } from '@/components/primitives';
import { InsightsPanel } from '@/features/insights/InsightsPanel';
import { useInsightsStore } from '@/features/insights/insightsStore';
import { sourceName } from '@/features/insights/CitedAnswer';
import { getAccessToken } from '@/services/authClient';
import { Workspace, WorkspaceHeader, Eyebrow, TwoColumns, Muted, Warning } from '@/components/layout/ResearchWorkspace';

export function ResearchPage() {
  const result = useInsightsStore(s => s.result);
  const signedIn = Boolean(getAccessToken());
  const tools = [...new Set(result?.citations.filter(c => c.kind === 'metric' || c.kind === 'figure').map(c => c.ref) ?? [])];
  return <Workspace>
    <WorkspaceHeader><div><Eyebrow>Research</Eyebrow><h1>AI Research Analyst</h1><p>{signedIn?'Saved account holdings · verified prices required':'Sample portfolio · USD'}</p></div></WorkspaceHeader>
    <TwoColumns>
      <InsightsPanel/>
      <Card title="Sources & trace" description="Evidence supplied by the assistant, not a fabricated execution trace.">
        <Workspace>
          <div><Eyebrow>Data boundary</Eyebrow><p>{signedIn?'Saved account holdings':'Synthetic demo holdings and activity'}</p><Muted>{signedIn?'Account transaction history is unavailable.':'Not connected to a brokerage account.'}</Muted></div>
          <div><Eyebrow>Calculation sources</Eyebrow>{tools.length ? <ul>{tools.map(t=><li key={t}>{sourceName(t)}</li>)}</ul>:<Muted>No response sources recorded yet.</Muted>}</div>
          <div><Eyebrow>Verification</Eyebrow><Muted>{result ? result.citations.filter(c=>c.kind==='figure').length+' figure citations returned. See the response for details.' : 'No calculation result yet.'}</Muted></div>
          <div><Eyebrow>Measured execution</Eyebrow>{result?.execution ? <><p>{result.execution.route.replace(/_/g," ")} · {result.execution.durationMs.toFixed(1)} ms server processing</p><Muted>Outcome: {result.execution.outcome}. Model: {result.model}</Muted></> : <Muted>No server execution summary returned yet.</Muted>}<Muted>Completed request summary only; excludes network latency and account loading. Full tool spans are not recorded.</Muted></div>
          <Warning>Decision support, not investment advice.</Warning>
        </Workspace>
      </Card>
    </TwoColumns>
  </Workspace>;
}
