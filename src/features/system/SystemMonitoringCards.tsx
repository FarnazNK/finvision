import { Card } from '@/components/primitives';
import { Eyebrow, Muted, TableScroll, Workspace } from '@/components/layout/ResearchWorkspace';
import { formatDate, formatTime } from '@/utils/format';
import type { DataHealth } from '@/services/marketDatasets';
import { runUrl, workflowUrl, type Observability, type Infrastructure } from '@/services/systemObservability';
import styled from 'styled-components';

const Stats=styled.div`
  display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;margin-bottom:12px;
  strong{display:block;font-size:20px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}
`;
function ms(value:number|null):string{return value===null?'—':value.toLocaleString(undefined,{maximumFractionDigits:1})+' ms';}
function dateTime(value:string|null):string {
  if(!value)return '—';
  const date=new Date(value);
  return formatDate(date)+', '+formatTime(date);
}
function Stat({label,value}:{label:string;value:string}){
  return <div><Eyebrow>{label}</Eyebrow><strong>{value}</strong></div>;
}
export function ApiMonitoringCard({observability,infrastructure}:{observability?:Observability;infrastructure?:Infrastructure}){
  const data=observability?.state==='available'?observability:undefined;
  const probe=infrastructure?.probes;
  const checked=probe?probe.successful+probe.failed:0;
  return <Card title="API monitoring" description="Recorded requests and independent scheduled probes · rolling 7 days">
    <Workspace>
      {data?<><Stats>
        <Stat label="Recorded requests" value={data.requests.toLocaleString()}/>
        <Stat label="Average response" value={ms(data.averageMs)}/>
        <Stat label="P95 response" value={ms(data.p95Ms)}/>
        <Stat label="5xx error rate" value={data.errorRatePct===null?'—':data.errorRatePct.toFixed(2)+'%'}/>
      </Stats>
      <Muted>{data.serverErrors} server errors · {data.clientErrors} client errors. First retained observation: {dateTime(data.firstObservation)}. Handler latency excludes telemetry writes and network transfer.</Muted>
      {data.requests>0?<TableScroll><table><thead><tr><th>24-hour period ending</th><th>Requests</th><th>Mean latency</th><th>5xx</th></tr></thead><tbody>
        {data.daily.map(day=><tr key={day.start}><td>{dateTime(day.end)}</td><td>{day.requests}</td><td>{ms(day.averageMs)}</td><td>{day.serverErrors}</td></tr>)}
      </tbody></table></TableScroll>:<Muted>No requests recorded yet. Latency and error rate are not estimated.</Muted>}
      <Muted>Counts describe retained observations; failed telemetry writes, platform outages and older high-volume records may be missing.</Muted>
      </>:<Muted>{!observability?'Loading request measurements…':observability.state==='not_configured'?'Persistent API monitoring is not configured.':'Persistent request measurements unavailable.'}</Muted>}
      <div><Eyebrow>Sampled API uptime</Eyebrow>
        {probe&&checked>0?<><h2>{(100*probe.successful/checked).toFixed(2)}% successful scheduled probes</h2>
          <Muted>{probe.successful} passed / {checked} completed probes · {probe.failed} failed · {probe.other} pending or inconclusive. First: {dateTime(probe.first)} · Latest: {dateTime(probe.latest)}.</Muted>
        </>:<Muted>{!infrastructure?'Loading external probe evidence…':probe?'No completed probes recorded in this window.':'External probe evidence unavailable.'}</Muted>}
        {infrastructure?.stale&&<Muted>Last known probe evidence from {dateTime(infrastructure.fetchedAt)}; refresh failed.</Muted>}
        <Muted>Probes target the public API every two hours. Missing runs and inconclusive outcomes are not counted; runner failures may affect the result. This is sampled availability, not continuous uptime.</Muted>
        <a href={workflowUrl('api-availability.yml')}>View probe workflow</a>
      </div>
    </Workspace>
  </Card>;
}
export function InfrastructureCard({infrastructure}:{infrastructure?:Infrastructure}){
  return <Card title="Infrastructure" description="Latest main-branch workflow runs · public GitHub Actions evidence">
    {!infrastructure?<Muted>Loading workflow results…</Muted>:<TableScroll><table>
      <thead><tr><th>Workflow</th><th>Status / result</th><th>Updated</th><th>Commit</th></tr></thead>
      <tbody>{infrastructure.runs.map(item=><tr key={item.file}><td><a href={item.run?runUrl(item.run.id):workflowUrl(item.file)}>{item.name}</a></td>
        <td>{item.unavailable?'Unavailable':item.run?(item.run.conclusion??item.run.status).replace(/_/g,' '):'No runs'}</td>
        <td>{dateTime(item.run?.updated_at??null)}</td><td>{item.run?.head_sha.slice(0,7)??'—'}</td></tr>)}
      {infrastructure.backend&&<tr><td><a href={'https://github.com/FarnazNK/finvision/commit/'+infrastructure.backend.sha}>Backend · Vercel check</a></td><td>{infrastructure.backend.state}</td><td>{dateTime(infrastructure.backend.updatedAt)}</td><td>{infrastructure.backend.sha.slice(0,7)}</td></tr>}
      </tbody>
    </table></TableScroll>}
    {infrastructure&&infrastructure.runs.some(item=>!item.unavailable)&&<Muted>{infrastructure.stale?'Last known evidence (refresh failed)':'Evidence fetched'}: {dateTime(infrastructure.fetchedAt)}. Cached for up to 10 minutes.</Muted>}
    <Muted>GitHub results are independent of API health; the Vercel check reflects the current main commit, not an independent production probe. <a href="https://github.com/FarnazNK/finvision/actions">All workflow runs</a>.</Muted>
  </Card>;
}
export function DatabaseMonitoringCard({observability,archive}:{observability?:Observability;archive?:DataHealth}){
  const db=observability?.state==='available'?observability.database:undefined;
  const rows=archive?.series.filter(series=>series.status!=='not_recorded').length;
  return <Card title="Database health" description="Aggregate operational storage only">
    {db?<Stats>
      <Stat label="Request log rows" value={db.telemetryRows.toLocaleString()}/>
      <Stat label="Database size" value={db.storageBytes===null?'—':(db.storageBytes/1048576).toFixed(2)+' MiB'}/>
      <Stat label="Last telemetry write" value={dateTime(db.lastTelemetryWrite)}/>
    </Stats>:<Muted>{observability?'Database measurements unavailable.':'Loading database measurements…'}</Muted>}
    {archive?.archiveConfigured&&<Muted>Official series with a recorded ingestion attempt: {rows} of {archive.series.length}. See dataset details below.</Muted>}
    <Muted>Size is PostgreSQL database size, not Neon project quota. Last write refers only to the request log; private account rows and records are not exposed.</Muted>
  </Card>;
}
