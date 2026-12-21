jest.mock('./apiConfig',()=>({API_BASE_URL:'http://api.test'}));
import { observabilitySchema, summarizeProbes, runUrl } from './systemObservability';

const now=new Date('2026-12-20T12:00:00Z');
const run=(id:number,conclusion:string|null,created_at='2026-12-19T12:00:00Z',status='completed')=>({
  id,conclusion,created_at,updated_at:created_at,status,head_sha:'a'.repeat(40),
});
it('uses only observed completed probes in the seven-day window',()=>{
  const result=summarizeProbes([run(1,'success'),run(2,'failure'),run(3,'cancelled'),
    run(4,null,undefined,'queued'),run(5,'success','2026-12-01T12:00:00Z'),run(1,'success')],now);
  expect(result).toEqual({successful:1,failed:1,other:2,first:'2026-12-19T12:00:00Z',latest:'2026-12-19T12:00:00Z'});
});
it('does not invent successful probes for empty history',()=>{
  expect(summarizeProbes([],now)).toEqual({successful:0,failed:0,other:0,first:null,latest:null});
});
it('accepts explicit unavailability, not incomplete available metrics',()=>{
  expect(observabilitySchema.parse({state:'unavailable'})).toEqual({state:'unavailable'});
  expect(observabilitySchema.safeParse({state:'available',requests:0}).success).toBe(false);
  expect(runUrl(123)).toBe('https://github.com/FarnazNK/finvision/actions/runs/123');
});
