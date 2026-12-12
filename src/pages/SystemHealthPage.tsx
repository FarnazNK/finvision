import { useState } from 'react';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { API_BASE_URL } from '@/services/apiConfig';
import { Workspace, WorkspaceHeader, Eyebrow, TwoColumns, Action, TableScroll, Muted, Warning } from '@/components/layout/ResearchWorkspace';

const health = z.object({status:z.literal('ok')});
type Probe = {outcome: 'Responded' | 'Unavailable'; checkedAt: string; duration: number};
export function SystemHealthPage() {
  const [probe,setProbe] = useState<Probe>();
  const [busy,setBusy] = useState(false);
  async function refresh() {
    if (busy) return;
    setBusy(true);
    const start = performance.now();
    let outcome: Probe['outcome'] = 'Unavailable';
    try {
      const response = await fetch(API_BASE_URL + '/health', {cache:'no-store',signal:AbortSignal.timeout(10000)});
      if (response.ok && health.safeParse(await response.json()).success) outcome='Responded';
    } catch { /* unavailable is an explicit measured state */ }
    setProbe({outcome,checkedAt:new Date().toISOString(),duration:Math.round(performance.now()-start)});
    setBusy(false);
  }
  return <Workspace>
    <WorkspaceHeader><div><Eyebrow>System Health</Eyebrow><h1>Operations overview</h1><p>Measured health check and documented evaluation evidence; no simulated incidents.</p></div><Action disabled={busy} onClick={()=>void refresh()}>{busy?'Checking…':'Refresh'}</Action></WorkspaceHeader>
    <Warning>Pipeline telemetry and numerical verification rates are not yet connected. Missing metrics are not zero.</Warning>
    <TwoColumns>
      <Card title="Data pipelines" description="Available observations and integration gaps">
        <TableScroll><table><thead><tr><th>Component</th><th>Status</th><th>Observed at</th><th>Duration</th></tr></thead><tbody>
          <tr><td>API health probe</td><td>{probe?.outcome ?? 'Not checked'}</td><td>{probe?.checkedAt ?? '—'}</td><td>{probe ? probe.duration+' ms' : '—'}</td></tr>
          {['Market data archive','Provider quotes','Research retrieval','Portfolio sync'].map(name=><tr key={name}><td>{name}</td><td>Not connected</td><td>—</td><td>—</td></tr>)}
        </tbody></table></TableScroll>
        <Muted>API response does not establish database, provider or pipeline health. Duration is browser round-trip time.</Muted>
      </Card>
      <Card title="Verification & evaluations" description="No current runtime counters">
        <Workspace><div><Eyebrow>Numerical verification rate</Eyebrow><h2>Unavailable</h2><Muted>No aggregate check counts supplied.</Muted></div><div><Eyebrow>Historical evaluation</Eyebrow><a href="https://github.com/FarnazNK/finvision/blob/main/ai-service/evals/results-offline.md">View recorded offline evaluation results</a></div></Workspace>
      </Card>
    </TwoColumns>
    <Card title="Agent execution history" description="Live execution trace storage not connected"><Muted>No execution history available. See <a href="https://github.com/FarnazNK/finvision/actions">GitHub Actions</a> for engineering pipeline runs.</Muted></Card>
  </Workspace>;
}
