import { z } from 'zod';
import { API_BASE_URL } from './apiConfig';
import { parseResponse } from './schemas';

const timestamp = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative();
const duration = z.number().finite().nonnegative().nullable();
export const observabilitySchema = z.discriminatedUnion('state', [
  z.object({
    state:z.literal('available'), windowStart:timestamp, windowEnd:timestamp,
    firstObservation:timestamp.nullable(), requests:count, averageMs:duration, p95Ms:duration,
    serverErrors:count, clientErrors:count, errorRatePct:z.number().min(0).max(100).nullable(),
    daily:z.array(z.object({start:timestamp,end:timestamp,requests:count,
      averageMs:duration,serverErrors:count})).length(7),
    database:z.object({telemetryRows:count,storageBytes:count.nullable(),lastTelemetryWrite:timestamp.nullable()}),
  }),
  z.object({state:z.literal('not_configured')}), z.object({state:z.literal('unavailable')}),
]);
export type Observability = z.infer<typeof observabilitySchema>;

export async function fetchObservability(signal:AbortSignal):Promise<Observability> {
  const path='/api/system/observability';
  const response=await fetch(API_BASE_URL+path,{signal,cache:'no-store'});
  if(!response.ok) throw new Error('Observability unavailable');
  return parseResponse(observabilitySchema,await response.json(),path);
}

const repo='FarnazNK/finvision';
const githubApi='https://api.github.com/repos/'+repo+'/actions/workflows/';
const runSchema=z.object({
  id:z.number().int().positive(),status:z.string(),conclusion:z.string().nullable(),
  created_at:timestamp,updated_at:timestamp,head_sha:z.string().regex(/^[a-f0-9]{40}$/),
});
const runsSchema=z.object({workflow_runs:z.array(runSchema)});
type WorkflowRun=z.infer<typeof runSchema>;
const workflows=[
  {name:'Frontend deployment',file:'pages.yml'},
  {name:'CI checks',file:'ci.yml'},
  {name:'Daily data job',file:'public-market-ingestion.yml'},
] as const;
export type RunEvidence={name:string;file:string;run:WorkflowRun|null;unavailable:boolean};
export type ProbeEvidence={successful:number;failed:number;other:number;first:string|null;latest:string|null};
const commitStatusSchema=z.object({
  sha:z.string().regex(/^[a-f0-9]{40}$/),
  statuses:z.array(z.object({context:z.string(),state:z.string(),updated_at:timestamp})),
});
export type BackendEvidence={sha:string;state:string;updatedAt:string};
export type Infrastructure={runs:RunEvidence[];probes:ProbeEvidence|null;backend:BackendEvidence|null};

export function runUrl(id:number):string {
  return 'https://github.com/'+repo+'/actions/runs/'+id;
}
export function workflowUrl(file:string):string {
  return 'https://github.com/'+repo+'/actions/workflows/'+file;
}

export function summarizeProbes(runs:WorkflowRun[],now:Date):ProbeEvidence {
  const cutoff=now.valueOf()-7*86400000;
  const unique=[...new Map(runs.map(run=>[run.id,run])).values()]
    .filter(run=>Date.parse(run.created_at)>=cutoff&&Date.parse(run.created_at)<=now.valueOf());
  const completed=unique.filter(run=>run.status==='completed'&&
    (run.conclusion==='success'||run.conclusion==='failure'));
  const timestamps=completed.map(run=>run.created_at).sort();
  return {successful:completed.filter(run=>run.conclusion==='success').length,
    failed:completed.filter(run=>run.conclusion==='failure').length,
    other:unique.length-completed.length,first:timestamps[0]??null,latest:timestamps[timestamps.length-1]??null};
}

async function githubRuns(file:string,query:string,signal:AbortSignal):Promise<WorkflowRun[]> {
  const response=await fetch(githubApi+file+'/runs?'+query,{
    signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
    headers:{Accept:'application/vnd.github+json'},
  });
  if(!response.ok) throw new Error('GitHub workflow evidence unavailable');
  return runsSchema.parse(await response.json()).workflow_runs;
}
export async function fetchInfrastructure(signal:AbortSignal,now=new Date()):Promise<Infrastructure> {
  const tasks=workflows.map(async workflow=>{
    try {
      const runs=await githubRuns(workflow.file,'branch=main&per_page=1',signal);
      return {...workflow,run:runs[0]??null,unavailable:false};
    }catch{return {...workflow,run:null,unavailable:true};}
  });
  const probe=(async()=>{
    try{
      const since=new Date(now.valueOf()-7*86400000).toISOString();
      const query='branch=main&event=schedule&per_page=100&created='+encodeURIComponent('>='+since);
      return summarizeProbes(await githubRuns('api-availability.yml',query,signal),now);
    }catch{return null;}
  })();
  const backendTask=(async():Promise<BackendEvidence|null>=>{
    try{
      const response=await fetch('https://api.github.com/repos/'+repo+'/commits/main/status',{
        signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        headers:{Accept:'application/vnd.github+json'},
      });
      if(!response.ok)return null;
      const status=commitStatusSchema.parse(await response.json());
      const vercel=status.statuses.find(item=>item.context==='Vercel');
      return vercel?{sha:status.sha,state:vercel.state,updatedAt:vercel.updated_at}:null;
    }catch{return null;}
  })();
  const [runs,probes,backend]=await Promise.all([Promise.all(tasks),probe,backendTask]);
  return {runs,probes,backend};
}
