const mean=(x:number[])=>x.reduce((s,v)=>s+v,0)/x.length;
const dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);
/** Descriptive OLS with intercept. Center/scale columns and use reorthogonalized QR. */
export function regressFactors(y:number[],factors:Record<string,number[]>){
  const names=Object.keys(factors),n=y.length,k=names.length;
  if(n<29||n>2519||k<1||k>5||n<=k+1||
     y.some(v=>!Number.isFinite(v)||Math.abs(v)>5)||
     names.some(s=>factors[s].length!==n||factors[s].some(v=>!Number.isFinite(v)||Math.abs(v)>5)))
    throw new Error('Use 29–2519 aligned bounded returns and 1–5 factors.');
  const ym=mean(y),yc=y.map(v=>v-ym),sst=dot(yc,yc);
  if(sst<1e-20)throw new Error('Portfolio returns have no measurable variation.');
  const xm=names.map(s=>mean(factors[s]));
  const columns=names.map((s,j)=>factors[s].map(v=>v-xm[j]));
  const scale=columns.map(c=>Math.sqrt(dot(c,c)));
  const q:number[][]=[],r=Array.from({length:k},()=>Array<number>(k).fill(0));
  for(let j=0;j<k;j++){
    if(scale[j]<1e-10)throw new Error('A factor is constant or has negligible variation.');
    let v=columns[j].map(x=>x/scale[j]);
    for(let pass=0;pass<2;pass++)for(let i=0;i<j;i++){
      const projection=dot(q[i],v);r[i][j]+=projection;v=v.map((x,t)=>x-projection*q[i][t]);
    }
    r[j][j]=Math.sqrt(dot(v,v));
    if(r[j][j]<1e-6)throw new Error('Factors are linearly dependent or nearly collinear.');
    q.push(v.map(x=>x/r[j][j]));
  }
  const z=q.map(c=>dot(c,yc)),b=Array<number>(k).fill(0);
  for(let i=k-1;i>=0;i--){b[i]=(z[i]-b.slice(i+1).reduce((s,v,j)=>s+v*r[i][i+1+j],0))/r[i][i];}
  const beta=b.map((v,i)=>v/scale[i]),intercept=ym-dot(beta,xm);
  const fitted=y.map((_,i)=>intercept+names.reduce((s,name,j)=>s+beta[j]*factors[name][i],0));
  const residual=y.map((v,i)=>v-fitted[i]),sse=dot(residual,residual);
  const rSquared=Math.max(0,Math.min(1,1-sse/sst));
  return {observations:n,intercept,rSquared,adjustedRSquared:1-(1-rSquared)*(n-1)/(n-k-1),
    residualStdError:Math.sqrt(sse/(n-k-1)),factors:names.map((name,i)=>({name,beta:beta[i]}))};
}
