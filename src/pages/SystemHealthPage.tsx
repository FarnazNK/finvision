import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { API_BASE_URL } from '@/services/apiConfig';
import { fetchDataHealth, type DataHealth } from '@/services/marketDatasets';
import { Workspace, WorkspaceHeader, Eyebrow, TwoColumns, Action, TableScroll, Muted, Warning } from '@/components/layout/ResearchWorkspace';

const health = z.object({status:z.literal('ok')});
type Probe = {outcome: 'Responded' | 'Unavailable'; checkedAt: string; duration: number};
export function SystemHealthPage() {
  const [probe,setProbe] = useState<Probe>();
  const [busy,setBusy] = useState(false);
  const [archive,setArchive] = useState<DataHealth>();
  const [archiveError,setArchiveError] = useState(false);
  const busyRef = useRef(false);
  async function refresh() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setArchiveError(false); setArchive(undefined);
    const start = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // AbortSignal.timeout is not available in all supported browsers.
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(), 10000);
      const archiveRequest = fetchDataHealth(controller.signal).then(data=>({data}),()=>({data:undefined}));
      let outcome: Probe['outcome'] = 'Unavailable';
      try {
        const response = await fetch(API_BASE_URL + '/health', {cache:'no-store',signal:controller.signal});
        if (response.ok && health.safeParse(await response.json()).success) outcome='Responded';
      } catch { /* unavailable is an explicit measured state */ }
      setProbe({outcome,checkedAt:new Date().toISOString(),duration:Math.round(performance.now()-start)});
      const {data} = await archiveRequest;
      setArchive(data); setArchiveError(!data);
    } catch {
      setProbe({outcome:'Unavailable',checkedAt:new Date().toISOString(),duration:Math.round(performance.now()-start)});
      setArchiveError(true);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      busyRef.current = false;
      setBusy(false);
    }
  }
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Workspace>
    <WorkspaceHeader><div><Eyebrow>System Health</Eyebrow><h1>Operations overview</h1><p>Measured health check and documented evaluation evidence; no simulated incidents.</p></div><Action disabled={busy} onClick={()=>void refresh()}>{busy?'Checking…':'Refresh'}</Action></WorkspaceHeader>
    <Warning>Archive status is the last recorded ingestion attempt, not a live provider probe. Numerical verification rates and full execution traces are not connected.</Warning>
    <TwoColumns>
      <Card title="Data pipelines" description="Available observations and integration gaps">
        <TableScroll><table><thead><tr><th>Component</th><th>Status</th><th>Observed at</th><th>Duration</th></tr></thead><tbody>
          <tr><td>API health probe</td><td>{probe?.outcome ?? 'Not checked'}</td><td>{probe?.checkedAt ?? '—'}</td><td>{probe ? probe.duration+' ms' : '—'}</td></tr>
          {['Provider quotes','Research retrieval','Portfolio sync'].map(name=><tr key={name}><td>{name}</td><td>Not connected</td><td>—</td><td>—</td></tr>)}
        </tbody></table></TableScroll>
        <Muted>API response does not establish database, provider or pipeline health. Duration is browser round-trip time.</Muted>
      </Card>
      <Card title="Verification & evaluations" description="No current runtime counters">
        <Workspace><div><Eyebrow>Numerical verification rate</Eyebrow><h2>Unavailable</h2><Muted>No aggregate check counts supplied.</Muted></div><div><Eyebrow>Historical evaluation</Eyebrow><a href="https://github.com/FarnazNK/finvision/blob/main/ai-service/evals/results-offline.md">View recorded offline evaluation results</a></div></Workspace>
      </Card>
    </TwoColumns>
    <Card title="Public market data ingestion" description="Recorded archive status from the existing market data service">
      {archiveError && <p role="alert">Public data health unavailable. No substitute status is shown.</p>}
      {!archive && !archiveError && <Muted>Loading recorded ingestion status…</Muted>}
      {archive && <>
        <Muted>Archive: {archive.archiveConfigured ? 'Configured' : 'Not configured'}. Last recorded status is not a guarantee of current data freshness.</Muted>
        <TableScroll><table><thead><tr><th>Dataset</th><th>Last status</th><th>Last attempt</th><th>Observation</th><th>Rows</th><th>Missing</th></tr></thead><tbody>
          {archive.series.map(row=><tr key={row.series}><td>{row.label}</td><td>{row.status.replace(/_/g,' ')}</td><td>{row.lastAttempt ?? '—'}</td><td>{row.asOf ?? '—'}</td><td>{row.count}</td><td>{row.missing ?? '—'}</td></tr>)}
        </tbody></table></TableScroll>
      </>}
    </Card>
    <Card title="Agent execution history" description="Live execution trace storage not connected"><Muted>No execution history available. See <a href="https://github.com/FarnazNK/finvision/actions">GitHub Actions</a> for engineering pipeline runs.</Muted></Card>
  </Workspace>;
}
