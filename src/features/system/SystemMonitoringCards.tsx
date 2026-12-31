import { Card } from '@/components/primitives';
import { Eyebrow, Muted, TableScroll, Workspace } from '@/components/layout/ResearchWorkspace';
import { formatDate, formatTime } from '@/utils/format';
import type { DataHealth } from '@/services/marketDatasets';
import { runUrl, workflowUrl, type AiUsage, type Goals, type Observability, type Infrastructure } from '@/services/systemObservability';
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
  return <Card title="Speed and errors" description="How the site's server did in the last 7 days">
    <Workspace>
      {data?<><Stats>
        <Stat label="Requests" value={data.requests.toLocaleString()}/>
        <Stat label="Average response" value={ms(data.averageMs)}/>
        <Stat label="95% answered within" value={ms(data.p95Ms)}/>
        <Stat label="Server error rate" value={data.errorRatePct===null?'—':data.errorRatePct.toFixed(2)+'%'}/>
      </Stats>
      <Muted>{data.serverErrors} server errors and {data.clientErrors} rejected requests since {dateTime(data.firstObservation)}. Times do not include the trip over the internet or starting a server, which adds a few seconds after a quiet spell.</Muted>
      {data.requests>0?<TableScroll><table><thead><tr><th>24 hours ending</th><th>Requests</th><th>Average time</th><th>Server errors</th></tr></thead><tbody>
        {data.daily.map(day=><tr key={day.start}><td>{dateTime(day.end)}</td><td>{day.requests}</td><td>{ms(day.averageMs)}</td><td>{day.serverErrors}</td></tr>)}
      </tbody></table></TableScroll>:<Muted>No requests recorded yet.</Muted>}
      <Muted>Some requests may be missing, for example during an outage.</Muted>
      </>:<Muted>{!observability?'Loading…':observability.state==='not_configured'?'Request counts are not set up.':'Request counts are not available right now.'}</Muted>}
      <div><Eyebrow>Automatic checks</Eyebrow>
        {probe&&checked>0?<><h2>{(100*probe.successful/checked).toFixed(2)}% of checks passed</h2>
          <Muted>{probe.successful} of {checked} checks passed, {probe.failed} failed and {probe.other} did not finish. Latest: {dateTime(probe.latest)}.</Muted>
        </>:<Muted>{!infrastructure?'Loading checks…':probe?'No finished checks in the last 7 days.':'Checks are not available right now.'}</Muted>}
        {infrastructure?.stale&&<Muted>Could not refresh. Showing checks from {dateTime(infrastructure.fetchedAt)}.</Muted>}
        <Muted>GitHub checks the server about every two hours, so a short outage between checks can be missed.</Muted>
        <a href={workflowUrl('api-availability.yml')}>See all checks</a>
      </div>
    </Workspace>
  </Card>;
}
const GOAL_STATUS={met:'Met',missed:'Missed',no_data:'Not enough data'} as const;
export function GoalsCard({goals}:{goals?:Goals|null}){
  return <Card title="Goals" description="What working well means, over the last 7 days">
    {goals?<TableScroll tabIndex={0} role="region" aria-label="Service goals"><table><thead><tr><th>Goal</th><th>Target</th><th>Now</th><th>Result</th></tr></thead><tbody>
      {goals.goals.map(goal=><tr key={goal.key}><td>{goal.name}</td><td>{goal.target}</td><td>{goal.now??'—'}</td><td><strong>{GOAL_STATUS[goal.status]}</strong></td></tr>)}
    </tbody></table></TableScroll>:<Muted>{goals===null?'Goals are not available right now.':'Loading goals…'}</Muted>}
    <Muted>The speed goal does not include the time to start a server after a quiet spell. Checked every hour. A missed goal alerts the site owner. <a href="https://github.com/FarnazNK/finvision/blob/main/docs/on-call.md" target="_blank" rel="noopener noreferrer">How alerts work</a></Muted>
  </Card>;
}
export function AiUsageCard({usage}:{usage?:AiUsage}){
  const today=usage?.state==='available'?usage.daily[0]:undefined;
  return <Card title="AI use" description="How much the AI has been used in the last 7 days">
    {usage?.state==='available'&&today?<><Stats>
      <Stat label="AI calls today" value={today.calls.toLocaleString()+' of '+usage.dailyLimit.toLocaleString()}/>
      <Stat label="Tokens today" value={(today.promptTokens+today.completionTokens).toLocaleString()}/>
    </Stats>
    <TableScroll tabIndex={0} role="region" aria-label="AI use by day"><table><thead><tr><th>Day (UTC)</th><th>AI calls</th><th>Tokens in</th><th>Tokens out</th></tr></thead><tbody>
      {usage.daily.map(day=><tr key={day.date}><td>{day.date}</td><td>{day.calls.toLocaleString()}</td><td>{day.promptTokens.toLocaleString()}</td><td>{day.completionTokens.toLocaleString()}</td></tr>)}
    </tbody></table></TableScroll>
    {usage.paused&&<p role="status">The AI is paused after repeated errors. FinVision is answering without it.</p>}
    <Muted>After {usage.dailyLimit.toLocaleString()} AI calls in a day, FinVision answers without AI until midnight UTC. Only these totals are saved, never questions or amounts.</Muted>
    </>:<Muted>{usage?'AI use is not available right now.':'Loading AI use…'}</Muted>}
  </Card>;
}
export function InfrastructureCard({infrastructure}:{infrastructure?:Infrastructure}){
  return <Card title="Latest releases and jobs" description="The most recent automatic jobs on GitHub">
    {!infrastructure?<Muted>Loading jobs…</Muted>:<TableScroll><table>
      <thead><tr><th>Job</th><th>Result</th><th>Updated</th><th>Commit</th></tr></thead>
      <tbody>{infrastructure.runs.map(item=><tr key={item.file}><td><a href={item.run?runUrl(item.run.id):workflowUrl(item.file)}>{item.name}</a></td>
        <td>{item.unavailable?'Unavailable':item.run?(item.run.conclusion??item.run.status).replace(/_/g,' '):'No runs'}</td>
        <td>{dateTime(item.run?.updated_at??null)}</td><td>{item.run?.head_sha.slice(0,7)??'—'}</td></tr>)}
      {infrastructure.backend&&<tr><td><a href={'https://github.com/FarnazNK/finvision/commit/'+infrastructure.backend.sha}>Server deployment</a></td><td>{infrastructure.backend.state}</td><td>{dateTime(infrastructure.backend.updatedAt)}</td><td>{infrastructure.backend.sha.slice(0,7)}</td></tr>}
      </tbody>
    </table></TableScroll>}
    {infrastructure&&infrastructure.runs.some(item=>!item.unavailable)&&<Muted>{infrastructure.stale?'Could not refresh. Last checked':'Checked'}: {dateTime(infrastructure.fetchedAt)}. Updated every 10 minutes.</Muted>}
    <Muted><a href="https://github.com/FarnazNK/finvision/actions">See all jobs</a></Muted>
  </Card>;
}
export function DatabaseMonitoringCard({observability,archive}:{observability?:Observability;archive?:DataHealth}){
  const db=observability?.state==='available'?observability.database:undefined;
  const rows=archive?.series.filter(series=>series.status!=='not_recorded').length;
  return <Card title="Database" description="Storage totals only">
    {db?<Stats>
      <Stat label="Saved requests" value={db.telemetryRows.toLocaleString()}/>
      <Stat label="Database size" value={db.storageBytes===null?'—':(db.storageBytes/1048576).toFixed(2)+' MiB'}/>
      <Stat label="Last saved" value={dateTime(db.lastTelemetryWrite)}/>
    </Stats>:<Muted>{observability?'Database totals are not available right now.':'Loading…'}</Muted>}
    {archive?.archiveConfigured&&<Muted>{rows} of {archive.series.length} datasets have been updated at least once. Details are below.</Muted>}
    <Muted>No private account information is shown.</Muted>
  </Card>;
}
