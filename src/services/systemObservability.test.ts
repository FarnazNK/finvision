jest.mock('./apiConfig',()=>({API_BASE_URL:'http://api.test'}));
import { fetchInfrastructure, infrastructureSchema, observabilitySchema, runUrl } from './systemObservability';

it('fetches one cached FinVision API response, never GitHub directly',async()=>{
  const payload={runs:[],probes:null,backend:null,fetchedAt:'2026-12-20T12:00:00Z',stale:false};
  const original=global.fetch;
  const mock=jest.fn().mockResolvedValue({ok:true,json:async()=>payload});
  global.fetch=mock;
  try{
    const signal=new AbortController().signal;
    expect(await fetchInfrastructure(signal)).toEqual(payload);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledWith('http://api.test/api/system/infrastructure',{signal});
  }finally{global.fetch=original;}
});
it('returns unavailable evidence rather than fake successful probes on failure',async()=>{
  const original=global.fetch;
  global.fetch=jest.fn().mockRejectedValue(new Error('offline'));
  try{
    const result=await fetchInfrastructure(new AbortController().signal);
    expect(result.runs.every(item=>item.unavailable)).toBe(true);
    expect(result.probes).toBeNull();
  }finally{global.fetch=original;}
});
it('validates cache evidence and rejects incomplete available metrics',()=>{
  expect(infrastructureSchema.safeParse({runs:[],probes:null,backend:null}).success).toBe(false);
  expect(observabilitySchema.parse({state:'unavailable'})).toEqual({state:'unavailable'});
  expect(observabilitySchema.safeParse({state:'available',requests:0}).success).toBe(false);
  expect(runUrl(123)).toBe('https://github.com/FarnazNK/finvision/actions/runs/123');
});
