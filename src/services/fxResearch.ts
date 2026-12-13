/** Date-aligned observed FX rates, never forward-filled. */
type Observation = {date:string;value:number};
export function fxWindow(rows:Observation[], days:number):Observation[] {
  const last=rows[rows.length-1];
  if (!last) return [];
  const cutoff=new Date(last.date+'T00:00:00Z');
  cutoff.setUTCDate(cutoff.getUTCDate()-days+1);
  return rows.filter(row=>row.date>=cutoff.toISOString().slice(0,10));
}
export function alignFx(rows:Observation[],other:Observation[]) {
  const lookup=new Map(other.map(row=>[row.date,row.value]));
  const shared=rows.flatMap(row=>{
    const value=lookup.get(row.date);
    return value===undefined?[]:[{...row,otherValue:value}];
  });
  if (!shared.length || shared[0].value<=0 || shared[0].otherValue<=0) return [];
  return shared.map(row=>({...row,primary:100*row.value/shared[0].value,comparison:100*row.otherValue/shared[0].otherValue}));
}
