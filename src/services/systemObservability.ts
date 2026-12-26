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

export const aiUsageSchema=z.discriminatedUnion('state',[
  z.object({state:z.literal('available'),dailyLimit:count,paused:z.boolean().optional(),
    daily:z.array(z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),calls:count,promptTokens:count,completionTokens:count})).length(7)}),
  z.object({state:z.literal('not_configured')}),z.object({state:z.literal('unavailable')}),
]);
export type AiUsage=z.infer<typeof aiUsageSchema>;

export async function fetchAiUsage(signal:AbortSignal):Promise<AiUsage> {
  const path='/api/system/ai-usage';
  const response=await fetch(API_BASE_URL+path,{signal,cache:'no-store'});
  if(!response.ok)throw new Error('AI usage unavailable');
  return parseResponse(aiUsageSchema,await response.json(),path);
}

export const goalsSchema=z.object({goals:z.array(z.object({key:z.string(),name:z.string(),target:z.string(),
  now:z.string().nullable(),status:z.enum(['met','missed','no_data'])})).min(1)});
export type Goals=z.infer<typeof goalsSchema>;

export async function fetchGoals(signal:AbortSignal):Promise<Goals> {
  const path='/api/system/slo';
  const response=await fetch(API_BASE_URL+path,{signal,cache:'no-store'});
  if(!response.ok)throw new Error('Goals unavailable');
  return parseResponse(goalsSchema,await response.json(),path);
}

const repo='FarnazNK/finvision';
const runSchema=z.object({
  id:z.number().int().positive(),status:z.string(),conclusion:z.string().nullable(),
  created_at:timestamp,updated_at:timestamp,head_sha:z.string().regex(/^[a-f0-9]{40}$/),
});
const runEvidenceSchema=z.object({
  name:z.string(),file:z.enum(['pages.yml','ci.yml','public-market-ingestion.yml']),
  run:runSchema.nullable(),unavailable:z.boolean(),
});
const probeEvidenceSchema=z.object({
  successful:count,failed:count,other:count,first:timestamp.nullable(),latest:timestamp.nullable(),
});
const backendEvidenceSchema=z.object({sha:z.string().regex(/^[a-f0-9]{40}$/),state:z.string(),updatedAt:timestamp});
export const infrastructureSchema=z.object({
  runs:z.array(runEvidenceSchema),probes:probeEvidenceSchema.nullable(),
  backend:backendEvidenceSchema.nullable(),fetchedAt:timestamp,stale:z.boolean(),
});
export type Infrastructure=z.infer<typeof infrastructureSchema>;

export function runUrl(id:number):string {
  return 'https://github.com/'+repo+'/actions/runs/'+id;
}
export function workflowUrl(file:string):string {
  return 'https://github.com/'+repo+'/actions/workflows/'+file;
}

export async function fetchInfrastructure(signal:AbortSignal):Promise<Infrastructure> {
  const path='/api/system/infrastructure';
  try {
    const response=await fetch(API_BASE_URL+path,{signal});
    if(!response.ok)throw new Error('Infrastructure unavailable');
    return parseResponse(infrastructureSchema,await response.json(),path);
  }catch{
    return {runs:[
      {name:'Frontend deployment',file:'pages.yml',run:null,unavailable:true},
      {name:'CI checks',file:'ci.yml',run:null,unavailable:true},
      {name:'Daily data job',file:'public-market-ingestion.yml',run:null,unavailable:true},
    ],probes:null,backend:null,fetchedAt:new Date().toISOString(),stale:false};
  }
}
