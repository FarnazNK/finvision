import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, Button } from '@/components/primitives';
import { Action, Workspace, WorkspaceHeader, Eyebrow, Form, Field, Select, Muted, TableScroll, Controls } from '@/components/layout/ResearchWorkspace';
import { clearAccessToken, deleteHolding, fetchAccount, fetchSavedHoldings, getAccessToken, saveHolding, updateHolding, type SavedHolding, type HoldingInput } from '@/services/authClient';
import { useInsightsStore } from '@/features/insights/insightsStore';
import { formatMoney } from '@/utils/format';

export function AccountPage() {
  const navigate=useNavigate();
  const token=getAccessToken();
  const [email,setEmail]=useState('');
  const [holdings,setHoldings]=useState<SavedHolding[]>([]);
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [error,setError]=useState('');
  const [symbol,setSymbol]=useState('');
  const [name,setName]=useState('');
  const [quantity,setQuantity]=useState('');
  const [cost,setCost]=useState('');
  const [assetClass,setAssetClass]=useState<HoldingInput['assetClass']>('equity');
  const [busy,setBusy]=useState(false);
  const [editing,setEditing]=useState<SavedHolding|null>(null);
  const [confirmingId,setConfirmingId]=useState<number|null>(null);
  useEffect(()=>{
    if(!token)return;
    const controller=new AbortController();
    Promise.all([fetchAccount(controller.signal),fetchSavedHoldings(controller.signal)]).then(([user,rows])=>{
      if(controller.signal.aborted)return;
      setEmail(user.email);setHoldings(rows);setStatus('ready');
    }).catch((e:Error)=>{if(!controller.signal.aborted){setError(e.message);setStatus('error');}});
    return ()=>controller.abort();
  },[token]);
  function logout(){
    clearAccessToken();useInsightsStore.getState().reset();navigate('/auth',{replace:true});
  }
  function resetForm(){
    setEditing(null);setSymbol('');setName('');setQuantity('');setCost('');setAssetClass('equity');
  }
  function startEdit(h:SavedHolding){
    setConfirmingId(null);setError('');setEditing(h);
    setSymbol(h.symbol);setName(h.name);setQuantity(String(h.quantity));setCost(String(h.costBasis));setAssetClass(h.assetClass);
    document.getElementById('account-symbol')?.focus();
  }
  async function remove(id:number){
    if(busy)return;
    setBusy(true);setError('');
    try{
      await deleteHolding(id,AbortSignal.timeout(15000));
      setHoldings(old=>old.filter(h=>h.id!==id));setConfirmingId(null);
      if(editing?.id===id)resetForm();
    }catch(e){setError(e instanceof Error?e.message:'Could not delete holding.');}
    finally{setBusy(false);}
  }
  async function submit(event:FormEvent){
    event.preventDefault();
    if(busy||!quantity.trim()||!cost.trim())return;
    setBusy(true);setError('');
    try{
      const input:HoldingInput={symbol,name,quantity:Number(quantity),costBasis:Number(cost),assetClass,currency:'USD'};
      const signal=AbortSignal.timeout(15000);
      if(editing){
        const row=await updateHolding(editing.id,input,signal);
        setHoldings(old=>old.map(h=>h.id===row.id?row:h));
      }else{
        const row=await saveHolding(input,signal);
        setHoldings(old=>[...old,row]);
      }
      resetForm();
    }catch(e){setError(e instanceof Error?e.message:'Could not save holding.');}
    finally{setBusy(false);}
  }
  if(!token)return <Workspace><h1>Account</h1><Card><p>Sign in to manage saved holdings.</p><Link to="/auth">Sign in</Link></Card></Workspace>;
  return <Workspace>
    <WorkspaceHeader><div><Eyebrow>Account</Eyebrow><h1>Saved holdings</h1><p>{email||'Authenticated account'} · separate from sample dashboard</p></div><Controls><Link to="/app">Sample dashboard</Link><Button onClick={logout}>Sign out</Button></Controls></WorkspaceHeader>
    <Card title="Account positions" description="Saved quantities and cost basis only. Market values require verified quotes; no simulated marks are substituted.">
      {status==='loading'&&<p role="status">Loading saved holdings…</p>}
      {error&&<p role="alert">{error}</p>}
      {status==='ready'&&(!holdings.length?<Muted>No saved holdings yet. Add a position below.</Muted>:<TableScroll $minWidth={640}><table><thead><tr><th>Symbol</th><th>Name</th><th>Quantity</th><th>Unit cost basis</th><th>Actions</th></tr></thead><tbody>{holdings.map(h=><tr key={h.id}><td>{h.symbol}</td><td>{h.name}</td><td>{h.quantity}</td><td>{formatMoney(h.costBasis,{currency:h.currency})}</td><td><Controls>
        {confirmingId===h.id?<>
          <Action size="sm" disabled={busy} onClick={()=>remove(h.id)} aria-label={`Confirm delete ${h.symbol}`}>Confirm delete</Action>
          <Action size="sm" disabled={busy} onClick={()=>setConfirmingId(null)} aria-label={`Keep ${h.symbol}`}>Keep</Action>
        </>:<>
          {/* The form is USD only, so editing another currency would relabel it. */}
          {h.currency==='USD'&&<Action size="sm" disabled={busy} onClick={()=>startEdit(h)} aria-label={`Edit ${h.symbol}`}>Edit</Action>}
          <Action size="sm" disabled={busy} onClick={()=>setConfirmingId(h.id)} aria-label={`Delete ${h.symbol}`}>Delete</Action>
        </>}
      </Controls></td></tr>)}</tbody></table></TableScroll>)}
      {status==='ready'&&<p><Link to="/research">Analyze saved holdings</Link> · Account transaction history is not available.</p>}
    </Card>
    {status==='ready'&&<Card title={editing?`Edit ${editing.symbol}`:'Add a holding'} description="USD positions only; this records a position, not a trade.">
      <form onSubmit={submit}><Form>
        <label htmlFor="account-symbol">Symbol<Field id="account-symbol" required maxLength={20} value={symbol} onChange={(e:ChangeEvent<HTMLInputElement>)=>setSymbol(e.target.value)}/></label>
        <label htmlFor="account-name">Name<Field id="account-name" required maxLength={200} value={name} onChange={(e:ChangeEvent<HTMLInputElement>)=>setName(e.target.value)}/></label>
        <label htmlFor="account-class">Asset class<Select id="account-class" value={assetClass} onChange={(e:ChangeEvent<HTMLSelectElement>)=>setAssetClass(e.target.value as HoldingInput['assetClass'])}><option value="equity">Equity</option><option value="fixed_income">Fixed income</option><option value="cash">Cash</option><option value="alternative">Alternative</option><option value="crypto">Crypto</option></Select></label>
        <label htmlFor="account-quantity">Quantity<Field id="account-quantity" required type="number" min="0.00000001" step="any" value={quantity} onChange={(e:ChangeEvent<HTMLInputElement>)=>setQuantity(e.target.value)}/></label>
        <label htmlFor="account-cost">Cost per unit (USD)<Field id="account-cost" required type="number" min="0" step="any" value={cost} onChange={(e:ChangeEvent<HTMLInputElement>)=>setCost(e.target.value)}/></label>
        <Button type="submit" disabled={busy}>{busy?'Saving…':editing?'Save changes':'Save holding'}</Button>
        {editing&&<Action type="button" disabled={busy} onClick={resetForm}>Cancel edit</Action>}
      </Form></form>
    </Card>}
  </Workspace>;
}
