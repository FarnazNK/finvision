import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { Card } from '@/components/primitives';
import { formatDate, formatTime } from '@/utils/format';
import { API_BASE_URL } from '@/services/apiConfig';
import { fetchAiUsage, fetchGoals, fetchObservability, fetchInfrastructure, type AiUsage, type Goals, type Observability, type Infrastructure } from '@/services/systemObservability';
import { AiUsageCard, ApiMonitoringCard, GoalsCard, InfrastructureCard, DatabaseMonitoringCard } from '@/features/system/SystemMonitoringCards';
import { fetchDataHealth, fetchPipelineStatus, pipelineProviderRows, type DataHealth, type PipelineStatus } from '@/services/marketDatasets';
import { Workspace, WorkspaceHeader, Eyebrow, TwoColumns, Action, TableScroll, Muted } from '@/components/layout/ResearchWorkspace';

const health = z.object({status:z.literal('ok')});
type Probe = {outcome: 'Responded' | 'Unavailable'; checkedAt: string; duration: number};
export function SystemHealthPage() {
  const [probe,setProbe] = useState<Probe>();
  const [busy,setBusy] = useState(false);
  const [archive,setArchive] = useState<DataHealth>();
  const [archiveError,setArchiveError] = useState(false);
  const [pipeline,setPipeline]=useState<PipelineStatus>();
  const [observability,setObservability] = useState<Observability>();
  const [goals,setGoals] = useState<Goals|null>();
  const [aiUsage,setAiUsage] = useState<AiUsage>();
  const [infrastructure,setInfrastructure] = useState<Infrastructure>();
  const busyRef = useRef(false);
  async function refresh() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setArchiveError(false); setArchive(undefined);
    const archiveRequest = fetchDataHealth(AbortSignal.timeout(10000)).then(data=>({data}),()=>({data:undefined}));
    setPipeline(undefined);
    setObservability(undefined); setInfrastructure(undefined); setAiUsage(undefined); setGoals(undefined);
    const goalsRequest = fetchGoals(AbortSignal.timeout(10000)).catch(()=>null);
    const aiUsageRequest = fetchAiUsage(AbortSignal.timeout(10000)).catch(()=>({state:'unavailable'} as const));
    const monitoringRequest = fetchObservability(AbortSignal.timeout(10000)).catch(()=>({state:'unavailable'} as const));
    const infrastructureRequest = fetchInfrastructure(AbortSignal.timeout(12000));
    const pipelineRequest=fetchPipelineStatus(AbortSignal.timeout(10000)).catch(()=>undefined);
    const start = performance.now();
    let outcome: Probe['outcome'] = 'Unavailable';
    try {
      const response = await fetch(API_BASE_URL + '/health', {cache:'no-store',signal:AbortSignal.timeout(10000)});
      if (response.ok && health.safeParse(await response.json()).success) outcome='Responded';
    } catch { /* unavailable is an explicit measured state */ }
    setProbe({outcome,checkedAt:new Date().toISOString(),duration:Math.round(performance.now()-start)});
    const {data} = await archiveRequest;
    setPipeline(await pipelineRequest);
    setArchive(data); setArchiveError(!data);
    setGoals(await goalsRequest);
    setAiUsage(await aiUsageRequest);
    setObservability(await monitoringRequest);
    setInfrastructure(await infrastructureRequest);
    setBusy(false);
    busyRef.current = false;
  }
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Workspace>
    <WorkspaceHeader><div><Eyebrow>Status</Eyebrow><h1>System Health</h1><p>Whether the site, its data and its services are working.</p></div><Action disabled={busy} onClick={()=>void refresh()}>{busy?'Checking…':'Refresh'}</Action></WorkspaceHeader>
    <GoalsCard goals={goals}/>
    <ApiMonitoringCard observability={observability} infrastructure={infrastructure}/>
    <AiUsageCard usage={aiUsage}/>
    <InfrastructureCard infrastructure={infrastructure}/>
    <TwoColumns>
      <Card title="Services" description="Which services answered">
        <TableScroll><table><thead><tr><th>Service</th><th>Status</th><th>Checked at</th><th>Time taken</th></tr></thead><tbody>
          <tr><td>FinVision API</td><td>{probe?.outcome ?? 'Not checked'}</td><td><Timestamp value={probe?.checkedAt}/></td><td>{probe ? probe.duration+' ms' : '—'}</td></tr>
          {pipeline && pipelineProviderRows(pipeline).map(([name,status])=><tr key={name}><td>{name}</td><td>{status.replace(/_/g,' ')} (setup only, not a live check)</td><td>—</td><td>—</td></tr>)}
          {!pipeline&&<tr><td>Data provider setup</td><td>Unavailable</td><td>—</td><td>—</td></tr>}
        </tbody></table></TableScroll>
        <Muted>Time is measured from your browser. A response does not mean every service behind it is healthy.</Muted>
      </Card>
      <DatabaseMonitoringCard observability={observability} archive={archive}/>
    </TwoColumns>
    <Card title="Market data updates" description="When each dataset was last updated">
      {archiveError && <p role="alert">Dataset status is not available right now.</p>}
      {!archive && !archiveError && <Muted>Loading dataset status…</Muted>}
      {archive && <>
        <Muted>{archive.archiveConfigured ? 'These are the last saved updates.' : 'Saved updates are not set up.'}</Muted>
        <TableScroll><table><thead><tr><th>Dataset</th><th>Last result</th><th>Last try</th><th>Latest data</th><th>Rows</th><th>Missing</th></tr></thead><tbody>
          {archive.series.map(row=><tr key={row.series}><td>{row.label}</td><td>{row.status.replace(/_/g,' ')}</td><td><Timestamp value={row.lastAttempt}/></td><td>{row.asOf ? formatDate(row.asOf + 'T00:00:00') : '—'}</td><td>{row.count}</td><td>{row.missing ?? '—'}</td></tr>)}
        </tbody></table></TableScroll>
      </>}
    </Card>
    <Muted>AI test results: <a href="https://github.com/FarnazNK/finvision/blob/main/ai-service/evals/results-offline.md">see the latest saved run</a>.</Muted>
  </Workspace>;
}

function Timestamp({ value }: { value?: string | null }) {
  const date = value ? new Date(value) : undefined;
  if (!date || Number.isNaN(date.getTime())) return <>{value || '—'}</>;
  return <time dateTime={value!} title={value!}>{formatDate(date)}, {formatTime(date)}</time>;
}
