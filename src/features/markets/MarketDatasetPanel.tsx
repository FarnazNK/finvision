import { useEffect, useMemo, useRef, useState } from 'react';
import styled, { useTheme } from 'styled-components';
import { Link } from 'react-router-dom';
import { useAppStore } from '@/app/hooks';
import { selectWatchlist } from '@/features/watchlist/watchlistSlice';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/primitives';
import { seedHoldings } from '@/services/seed';
import { simulateHistory } from '@/services/priceModel';
import { formatMoney, formatPercent } from '@/utils/format';
import { fxWindow, alignFx } from '@/services/fxResearch';
import { fetchDataset, fetchDataHealth, parseClosingPrices, type Dataset, type DataHealth } from '@/services/marketDatasets';

const options = [
  ['FXUSDCAD', 'USD/CAD'], ['FXEURCAD', 'EUR/CAD'], ['FXGBPCAD', 'GBP/CAD'],
  ['V39051', 'Canada 2-year bond yield'], ['V39053', 'Canada 5-year bond yield'],
  ['V39055', 'Canada 10-year bond yield'], ['UST2Y', 'US 2-year Treasury yield'],
  ['UST5Y', 'US 5-year Treasury yield'], ['UST10Y', 'US 10-year Treasury yield'],
  ['SEC_AAPL', 'AAPL annual total assets'],
  ['SEC_MSFT', 'MSFT annual total assets'], ['SEC_NVDA', 'NVDA annual total assets'],
];
const stocks = ['NASDAQ:AAPL', 'NASDAQ:MSFT', 'NASDAQ:NVDA', 'AMEX:SPY', 'AMEX:VTI', 'NASDAQ:BND', 'NASDAQ:VXUS', 'AMEX:GLD', 'NASDAQ:TSLA', 'NASDAQ:GOOGL', 'NYSE:BRK.B'] as const;
type StockSymbol = typeof stocks[number];
function isStockSymbol(value: string): value is StockSymbol {
  return stocks.some(stock => stock === value);
}

function officialSource(series: string): string {
  if (series.startsWith('SEC_')) return 'https://www.sec.gov/search-filings';
  if (series.startsWith('UST')) return 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve';
  if (series.startsWith('V')) return 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010013901';
  return 'https://www.bankofcanada.ca/valet/docs';
}

function HistoryChart({ rows, unit }: { rows: { date: string; value: number }[]; unit: string }) {
  return <div style={{ width: '100%', minWidth: 0 }}>
    <ResponsiveContainer width="100%" height={250}>
      <LineChart data={rows} margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="date" minTickGap={30} tick={{ fontSize: 11 }} />
        <YAxis domain={['auto', 'auto']} width={80} tick={{ fontSize: 11 }} />
        <Tooltip />
        <Line dataKey="value" name={unit} stroke="#5389dd" type="linear" isAnimationActive={false} dot={rows.length < 10} />
      </LineChart>
    </ResponsiveContainer>
  </div>;
}

export function MarketDatasetPanel() {
  const [series, setSeries] = useState('FXUSDCAD');
  const [days, setDays] = useState(90);
  const [request, setRequest] = useState(0);
  const key = series + ':' + days + ':' + request;
  const [state, setState] = useState<{ key: string; data?: Dataset; failed?: boolean }>();
  const data = state?.key === key ? state.data : undefined;
  const failed = state?.key === key && state.failed;
  useEffect(() => {
    const controller = new AbortController();
    void fetchDataset(series, days, controller.signal).then(
      value => { if (!controller.signal.aborted) setState({ key, data: value }); },
      () => { if (!controller.signal.aborted) setState({ key, failed: true }); },
    );
    return () => controller.abort();
  }, [series, days, key]);

  return <Card title="Official financial datasets" description="Real published daily exchange rates and government yields; annual company assets where configured. Not intraday prices.">
    <Panel>
      <Controls>
        <label>Dataset<select value={series} onChange={e => setSeries(e.target.value)}>
          {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Daily range<select value={days} disabled={series.startsWith('SEC_')} onChange={e => setDays(Number(e.target.value))}>
          <option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>1 year</option>
        </select></label>
        <button type="button" onClick={() => setRequest(v => v + 1)} disabled={!data && !failed}>Refresh</button>
      </Controls>
      {!data && !failed && <p role="status">Loading published data…</p>}
      {failed && <div role="alert"><p>Published dataset unavailable. No simulated observations substituted.</p><p><a href={officialSource(series)} target="_blank" rel="noreferrer">Open official data source</a></p></div>}
      {data && <>
        <h3>{data.label}</h3>
        <p>Latest: {data.observations[data.observations.length - 1].value.toLocaleString()} {data.unit} · Observation: {data.asOf} · Age: {data.ageDays} days</p>
        <p>{data.origin === 'direct_public_provider' ? 'Origin: Bank of Canada direct (API fallback)' : `Origin: ${data.origin.replace(/_/g, ' ')}`} · Retrieved: {new Date(data.fetchedAt).toLocaleString()} · Last archive attempt: {data.lastAttempt || 'Not recorded'}</p>
        {(data.freshness === 'older_than_expected' || data.origin === 'archive_fallback') && <p role="alert">Check data freshness: older observation or archived fallback after a provider failure.</p>}
        <HistoryChart rows={data.observations} unit={data.unit} />
        <details><summary>View source observations</summary><table><thead><tr><th>Date</th><th>{data.unit}</th>{data.frequency === 'annual' && <th>Filed / accession</th>}</tr></thead><tbody>
          {data.observations.map(r => <tr key={r.date}><td>{r.date}</td><td>{r.value.toLocaleString()}</td>{data.frequency === 'annual' && <td>{r.filed} / {r.accession}</td>}</tr>)}
        </tbody></table></details>
        <p>Source: <a href={data.sourceUrl} target="_blank" rel="noreferrer">{data.source}</a> · Explicit missing rows in fetch: {data.missing}. No missing dates are filled.</p>
        {data.frequency === 'annual' && <p>Annual 10-K total assets; latest available filing for each period, not a point-in-time backtest dataset.</p>}
      </>}
    </Panel>
  </Card>;
}

export function MarketDataHealth() {
  const [data, setData] = useState<DataHealth>();
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetchDataHealth(controller.signal).then(
      value => { if (!controller.signal.aborted) { setData(value); setFailed(false); } },
      () => { if (!controller.signal.aborted) { setData(undefined); setFailed(true); } },
    );
    return () => controller.abort();
  }, [request]);
  return <Card title="Public data health" description="Recorded ingestion results, not simulated service metrics.">
    <Panel>
      <button type="button" onClick={() => setRequest(v => v + 1)}>Refresh health</button>
      {failed && <p role="alert">Health data unavailable.</p>}
      {!data && !failed && <p role="status">Loading health…</p>}
      {data && <>
        <p>Archive configuration: {data.archiveConfigured ? 'Configured' : 'Not configured'}.</p>
        <p>Not recorded does not mean healthy. Last attempt is a scheduled archive result, not a live probe.</p>
        <details open><summary>Dataset status</summary><table><thead><tr><th>Dataset</th><th>Last status</th><th>Observation</th><th>Rows</th></tr></thead><tbody>
          {data.series.map(row => <tr key={row.series}><td>{row.label}</td><td>{row.status.replace(/_/g, ' ')}<br />{row.lastAttempt || '—'}</td><td>{row.asOf || '—'}</td><td>{row.count}</td></tr>)}
        </tbody></table></details>
      </>}
    </Panel>
  </Card>;
}

function widgetDocument(symbol: StockSymbol, theme: 'light' | 'dark') {
  // Build only from fixed catalog entries, never DOM or persisted user text.
  const settings = JSON.stringify({ symbol, interval: 'D', timezone: 'Etc/UTC', theme,
    style: '1', locale: 'en', allow_symbol_change: true, hide_side_toolbar: false, withdateranges: true, autosize: true }).replace(/</g, '\\u003c');
  return '<!doctype html><html><body style="margin:0"><div class="tradingview-widget-container" style="height:480px;width:100%">' +
    '<div class="tradingview-widget-container__widget" style="height:calc(100% - 32px);width:100%"></div>' +
    '<div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">Chart by TradingView</a></div>' +
    '<script src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js" async>' + settings + '</script></div></body></html>';
}

// Prebuild documents from literals. A DOM value can only select an existing
// document; it cannot contribute text to an HTML script or external URL.
const chartDocuments = {
  'NASDAQ:AAPL': {light:widgetDocument('NASDAQ:AAPL','light'),dark:widgetDocument('NASDAQ:AAPL','dark')},
  'NASDAQ:MSFT': {light:widgetDocument('NASDAQ:MSFT','light'),dark:widgetDocument('NASDAQ:MSFT','dark')},
  'NASDAQ:NVDA': {light:widgetDocument('NASDAQ:NVDA','light'),dark:widgetDocument('NASDAQ:NVDA','dark')},
  'AMEX:SPY': {light:widgetDocument('AMEX:SPY','light'),dark:widgetDocument('AMEX:SPY','dark')},
  'AMEX:VTI': {light:widgetDocument('AMEX:VTI','light'),dark:widgetDocument('AMEX:VTI','dark')},
  'NASDAQ:BND': {light:widgetDocument('NASDAQ:BND','light'),dark:widgetDocument('NASDAQ:BND','dark')},
  'NASDAQ:VXUS': {light:widgetDocument('NASDAQ:VXUS','light'),dark:widgetDocument('NASDAQ:VXUS','dark')},
  'AMEX:GLD': {light:widgetDocument('AMEX:GLD','light'),dark:widgetDocument('AMEX:GLD','dark')},
  'NASDAQ:TSLA': {light:widgetDocument('NASDAQ:TSLA','light'),dark:widgetDocument('NASDAQ:TSLA','dark')},
  'NASDAQ:GOOGL': {light:widgetDocument('NASDAQ:GOOGL','light'),dark:widgetDocument('NASDAQ:GOOGL','dark')},
  'NYSE:BRK.B': {light:widgetDocument('NYSE:BRK.B','light'),dark:widgetDocument('NYSE:BRK.B','dark')},
} as const;
const chartLinks: Record<StockSymbol, string> = {
  'NASDAQ:AAPL':'https://www.tradingview.com/symbols/NASDAQ-AAPL/',
  'NASDAQ:MSFT':'https://www.tradingview.com/symbols/NASDAQ-MSFT/',
  'NASDAQ:NVDA':'https://www.tradingview.com/symbols/NASDAQ-NVDA/',
  'AMEX:SPY':'https://www.tradingview.com/symbols/AMEX-SPY/',
  'AMEX:VTI':'https://www.tradingview.com/symbols/AMEX-VTI/',
  'NASDAQ:BND':'https://www.tradingview.com/symbols/NASDAQ-BND/',
  'NASDAQ:VXUS':'https://www.tradingview.com/symbols/NASDAQ-VXUS/',
  'AMEX:GLD':'https://www.tradingview.com/symbols/AMEX-GLD/',
  'NASDAQ:TSLA':'https://www.tradingview.com/symbols/NASDAQ-TSLA/',
  'NASDAQ:GOOGL':'https://www.tradingview.com/symbols/NASDAQ-GOOGL/',
  'NYSE:BRK.B':'https://www.tradingview.com/symbols/NYSE-BRK.B/',
};

// Provider-owned data widgets. Build only from the fixed instrument catalog,
// not user-controlled HTML or arbitrary script paths.
type DetailTheme = 'light' | 'dark';
type DetailKind = 'symbol-info' | 'financials' | 'market-overview';
function detailDocument(kind: DetailKind, symbol: StockSymbol, colorTheme: DetailTheme) {
  const settings = kind === 'market-overview' ? {
    colorTheme, locale:'en', width:'100%', height:400, showChart:false,
    showSymbolLogo:true, tabs:[{title:'US stocks and ETFs', symbols:stocks.map(s=>({s}))}],
  } : {
    symbol, colorTheme, locale:'en', width:'100%', isTransparent:false,
    ...(kind === 'financials' ? {height:500,displayMode:'regular'} : {}),
  };
  const json = JSON.stringify(settings).replace(/</g, '\\u003c');
  return '<!doctype html><html><body style="margin:0"><div class="tradingview-widget-container" style="width:100%"><div class="tradingview-widget-container__widget"></div><div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">Market data by TradingView</a></div><script src="https://s3.tradingview.com/external-embedding/embed-widget-'+kind+'.js" async>'+json+'</script></div></body></html>';
}
const detailDocuments = Object.fromEntries(stocks.map(symbol => [symbol, {
  light:{info:detailDocument('symbol-info',symbol,'light'), financials:detailDocument('financials',symbol,'light')},
  dark:{info:detailDocument('symbol-info',symbol,'dark'), financials:detailDocument('financials',symbol,'dark')},
}])) as Record<StockSymbol, Record<DetailTheme, {info:string;financials:string}>>;
const snapshotDocuments = {
  light:detailDocument('market-overview','NASDAQ:AAPL','light'),
  dark:detailDocument('market-overview','NASDAQ:AAPL','dark'),
};

// Fixed synthetic dataset only; existing provider and archive paths are unchanged.
const sampleAssets = seedHoldings.filter(h => h.assetClass !== 'cash');
const sampleHistory = simulateHistory(sampleAssets, {days:253,end:Date.UTC(2025,11,31)});
const sampleSeries = sampleAssets.map((asset,i) => {
  const rows = sampleHistory.dates.map((date,j) => ({date:new Date(date).toISOString().slice(0,10),value:sampleHistory.prices[j][i]}));
  const last = rows[rows.length-1].value, prior = rows[rows.length-2].value;
  return {asset, rows, last, prior, change:last/prior-1, low:Math.min(...rows.slice(1).map(r=>r.value)), high:Math.max(...rows.slice(1).map(r=>r.value))};
});
const ranges = [{label:'1W',days:6},{label:'1M',days:22},{label:'3M',days:64},{label:'6M',days:127},{label:'1Y',days:253}] as const;
type Range = typeof ranges[number]['days'];
const money = (n: number) => formatMoney(n,{currency:'USD'});

const fxPairs = [
  {id:'FXUSDCAD', label:'USD/CAD', unit:'CAD per USD'},
  {id:'FXEURCAD', label:'EUR/CAD', unit:'CAD per EUR'},
  {id:'FXGBPCAD', label:'GBP/CAD', unit:'CAD per GBP'},
] as const;
type FxId = typeof fxPairs[number]['id'];
type FxLoad = {request:number; data?:Dataset; failed?:boolean};
const fxNumber = (value:number) => value.toFixed(4);

export function StockExplorer() {
  const [mode, setMode] = useState<'fx'|'stocks'>('fx');
  return <ResearchStack>
    <ResearchHeader>
      <div><h2>Market data source</h2><Small>Published exchange rates or separate illustrative stock research.</Small></div>
      <RangeGroup aria-label="Market data source">
        <button type="button" aria-pressed={mode==='fx'} onClick={()=>setMode('fx')}>Published FX</button>
        <button type="button" aria-pressed={mode==='stocks'} onClick={()=>setMode('stocks')}>Stock and ETF research</button>
      </RangeGroup>
    </ResearchHeader>
    {mode==='fx' ? <PublishedFxExplorer/> : <StockResearch/>}
  </ResearchStack>;
}

function PublishedFxExplorer() {
  const theme = useTheme();
  const [symbol,setSymbol] = useState<FxId>('FXUSDCAD');
  const [days,setDays] = useState(90);
  const [compare,setCompare] = useState<FxId|''>('');
  const [request,setRequest] = useState(0);
  const [results,setResults] = useState<Partial<Record<FxId,FxLoad>>>({});
  useEffect(()=>{
    const controller = new AbortController();
    for (const pair of fxPairs) {
      void fetchDataset(pair.id,365,controller.signal).then(data=>{
        if (controller.signal.aborted) return;
        if (data.source !== 'Bank of Canada' || data.frequency !== 'daily' || data.unit !== pair.unit ||
            data.observations.some(row=>row.value<=0)) {
          setResults(old=>({...old,[pair.id]:{request,failed:true}}));
          return;
        }
        setResults(old=>({...old,[pair.id]:{request,data}}));
      },()=>{
        if (!controller.signal.aborted) setResults(old=>({...old,[pair.id]:{request,failed:true}}));
      });
    }
    return ()=>controller.abort();
  },[request]);
  const current = (id:FxId) => results[id]?.request===request ? results[id] : undefined;
  const selected = current(symbol);
  const data = selected?.data;
  const other = compare && compare!==symbol ? current(compare) : undefined;
  const pair = fxPairs.find(item=>item.id===symbol)!;
  const rows = useMemo(()=>data ? fxWindow(data.observations,days) : [],[data,days]);
  const indexed = compare!=='' && compare!==symbol;
  const aligned = useMemo(()=>indexed && other?.data ? alignFx(rows,other.data.observations) : [],[rows,indexed,other?.data]);
  const last = data?.observations[data.observations.length-1];
  const previous = data?.observations[data.observations.length-2];
  const change = last && previous ? last.value/previous.value-1 : undefined;
  const select = (id:FxId) => {setSymbol(id);if(compare===id)setCompare('');};
  function exportPublished() {
    if (!data || !rows.length || (indexed && !aligned.length)) return;
    const provenance = (series:Dataset) => [series.series,series.source,series.origin,series.fetchedAt,series.unit].join(',');
    const csvRows = indexed && other?.data ? aligned.flatMap(row=>[
      provenance(data)+','+row.date+','+row.value,
      provenance(other.data!)+','+row.date+','+row.otherValue,
    ]) : rows.map(row=>provenance(data)+','+row.date+','+row.value);
    const csv = ['series,source,origin,fetched_at,unit,date,value',...csvRows].join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='finvision-published-fx.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <ResearchStack>
    <ResearchHeader>
      <div><Small>PUBLISHED MARKET DATA</Small><h2>Research / {pair.label}</h2><Small>Bank of Canada · Daily indicative exchange rates · Not intraday quotes</Small></div>
      <Controls><button type="button" onClick={()=>setRequest(v=>v+1)}>Refresh FX</button><button type="button" disabled={!rows.length || (indexed&&!aligned.length)} onClick={exportPublished}>Export published CSV</button></Controls>
    </ResearchHeader>
    <ExplorerGrid>
      <ResearchCard aria-label="Published currency pairs">
        <CompactHeader><h2>Currency pairs</h2><Small>Latest observations</Small></CompactHeader>
        <WatchHead><span>Pair</span><span>Rate</span><span>Change</span></WatchHead>
        <InstrumentList>{fxPairs.map(item=>{
          const result=current(item.id);
          const latest=result?.data?.observations[result.data.observations.length-1];
          const prior=result?.data?.observations[result.data.observations.length-2];
          const delta=latest&&prior?latest.value/prior.value-1:undefined;
          return <li key={item.id}><InstrumentButton type="button" aria-pressed={symbol===item.id} onClick={()=>select(item.id)}>
            <div><strong>{item.label}</strong><Small>{latest?.date ?? (result?.failed?'Unavailable':'Loading')}</Small></div>
            <span>{latest?fxNumber(latest.value):'—'}</span><Change $positive={delta!==undefined&&delta>=0}>{delta!==undefined?formatPercent(delta):'—'}</Change>
          </InstrumentButton></li>;
        })}</InstrumentList>
        <SourceNote>Change is from the previous published observation, not an intraday return.</SourceNote>
      </ResearchCard>
      <ResearchCard aria-label="Published FX research">
        <CompactHeader><div><h2>Published FX explorer</h2><Small>{pair.unit}</Small></div><label>FX pair<select aria-label="FX pair" value={symbol} onChange={e=>{const found=fxPairs.find(p=>p.id===e.target.value);if(found)select(found.id);}}>{fxPairs.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label></CompactHeader>
        <Quote><div><Small>{pair.label} · Latest published rate</Small><strong data-testid="published-fx-rate">{last?fxNumber(last.value):'—'}</strong></div>{change!==undefined&&<Change $positive={change>=0}>{formatPercent(change)} · Previous observation</Change>}</Quote>
        <ChartToolbar><Small>{indexed?'Indexed to 100 on shared dates':pair.unit}</Small><RangeGroup aria-label="FX history timeframe">{[30,90,365].map(d=><button key={d} type="button" aria-pressed={days===d} onClick={()=>setDays(d)}>{d===30?'1M':d===90?'3M':'1Y'}</button>)}</RangeGroup><label>Compare<select aria-label="Compare FX pair" value={compare} onChange={e=>{const found=fxPairs.find(p=>p.id===e.target.value);setCompare(found&&found.id!==symbol?found.id:'');}}><option value="">None</option>{fxPairs.filter(p=>p.id!==symbol).map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label></ChartToolbar>
        {!selected&&<SourceNote role="status">Loading published FX data…</SourceNote>}
        {selected?.failed&&<SourceNote role="alert">Published FX unavailable. No simulated prices substituted.</SourceNote>}
        {data&&<><SourceNote>Observation: {data.asOf} · {data.ageDays} days old · {data.origin.replace(/_/g,' ')} · {rows.length} observations</SourceNote>
        {(data.freshness==='older_than_expected'||data.origin==='archive_fallback')&&<SourceNote role="alert">Selected rate is stale or served from the last good archive.</SourceNote>}
        {indexed&&!other&&<SourceNote role="status">Loading comparison…</SourceNote>}
        {indexed&&other?.failed&&<SourceNote role="alert">Comparison unavailable. No synthetic data substituted.</SourceNote>}
        {indexed&&other?.data&&!aligned.length&&<SourceNote role="alert">No shared observation dates.</SourceNote>}
        {indexed&&other?.data&&<SourceNote>Comparison observation: {other.data.asOf} · {other.data.origin.replace(/_/g,' ')} · {other.data.freshness.replace(/_/g,' ')}</SourceNote>}
        {(!indexed&&rows.length>0||indexed&&aligned.length>0)&&<ChartFrame aria-label="Published FX history chart"><ResponsiveContainer width="100%" height={270}><LineChart data={indexed?aligned:rows} margin={{top:12,right:12,left:0,bottom:4}}><CartesianGrid stroke={theme.color.border} strokeDasharray="3 4"/><XAxis dataKey="date" tick={{fontSize:10,fill:theme.color.textMuted}} tickFormatter={v=>String(v).slice(5)} minTickGap={28}/><YAxis domain={['auto','auto']} width={64} tick={{fontSize:10,fill:theme.color.textMuted}} tickFormatter={v=>Number(v).toFixed(indexed?2:4)}/><Tooltip contentStyle={{background:theme.color.surfaceSolid,color:theme.color.text}} formatter={(v:number)=>v.toFixed(indexed?2:4)}/><Line dataKey={indexed?'primary':'value'} name={pair.label} stroke={theme.color.primary} dot={rows.length<2} isAnimationActive={false}/>{indexed&&<Line dataKey="comparison" name={fxPairs.find(p=>p.id===compare)?.label} stroke={theme.color.success} dot={aligned.length<2} isAnimationActive={false}/>}</LineChart></ResponsiveContainer></ChartFrame>}
        {rows.length>0&&<Stats><div><Small>Previous observed rate</Small><strong>{previous?fxNumber(previous.value):'—'}</strong></div><div><Small>Range low</Small><strong>{fxNumber(Math.min(...rows.map(r=>r.value)))}</strong></div><div><Small>Range high</Small><strong>{fxNumber(Math.max(...rows.map(r=>r.value)))}</strong></div><div><Small>Observations</Small><strong>{rows.length}</strong></div></Stats>}
        <SourceNote><a href={data.sourceUrl} target="_blank" rel="noreferrer">Bank of Canada source</a> · Missing dates are not filled.</SourceNote></>}
      </ResearchCard>
    </ExplorerGrid>
  </ResearchStack>;
}

function StockResearch() {
  const [symbol, setSymbol] = useState<StockSymbol>(stocks[0]);
  const theme = useTheme();
  const watchlist = useAppStore(selectWatchlist);
  const add = useAppStore(s => s.watchlistItemAdded);
  const ticker = symbol.split(':')[1];
  const alreadySaved = watchlist.some(item => item.symbol === ticker);
  const [enabled, setEnabled] = useState(false);
  const colorTheme = theme.name === 'dark' ? 'dark' : 'light';
  const [range, setRange] = useState<Range>(253);
  const [compare, setCompare] = useState('');
  const [search,setSearch] = useState('');
  const sample = sampleSeries.find(s=>s.asset.symbol===ticker);
  const comparison = sampleSeries.find(s=>s.asset.symbol===compare && compare!==ticker);
  const displayed = useMemo(()=>{
    if (!sample) return [];
    const values=sample.rows.slice(-range);
    const other=comparison?.rows.slice(-range);
    return values.map((row,i)=>({date:row.date,value:row.value, primary:row.value/values[0].value*100, comparison:other ? other[i].value/other[0].value*100 : undefined}));
  },[sample,range,comparison]);
  const displayedWatchlist = watchlist.filter(item=> (item.symbol+' '+item.name).toLowerCase().includes(search.toLowerCase()));
  function exportSample() {
    if (!sample) return;
    const csv = ['source,symbol,date,close_usd',...displayed.map(r=>'synthetic,'+sample.asset.symbol+','+r.date+','+r.value.toFixed(6))].join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a'); link.href=url;link.download='finvision-synthetic-prices.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const [rows, setRows] = useState<{ date: string; value: number }[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const generation = useRef(0);
  async function load(file: File | undefined) {
    const id = ++generation.current;
    setRows([]); setFileName(''); setError('');
    if (!file) return;
    try {
      if (file.size > 524288) throw new Error('File exceeds 512 KiB');
      const parsed = parseClosingPrices(await file.text());
      if (id === generation.current) { setRows(parsed); setFileName(file.name); }
    } catch (e) {
      if (id === generation.current) setError(e instanceof Error ? e.message : 'Invalid file');
    }
  }
  return <ResearchStack>
    <ResearchHeader>
      <div><Small>MARKET OVERVIEW</Small><h2>Research / {sample?.asset.name ?? ticker}</h2><Small>Illustrative end-of-day prices · USD · 2025-12-31</Small></div>
      <Controls><button type="button" onClick={()=>setEnabled(v=>!v)}>{enabled?'Hide provider market data':'Load provider market data'}</button><button type="button" disabled={alreadySaved} onClick={()=>add({symbol:ticker,name:sample?.asset.name ?? ticker})}>{alreadySaved?'Saved to watchlist':'+ Add to watchlist'}</button><button type="button" disabled={!sample} onClick={exportSample}>Export CSV</button></Controls>
    </ResearchHeader>
    <ExplorerGrid>
      <ResearchCard aria-label="Watchlist">
        <CompactHeader><div><h2>Watchlist</h2><Small>{watchlist.length} saved instruments</Small></div><Link to="/watchlist">Edit</Link></CompactHeader>
        <SearchBox aria-label="Search saved instruments" placeholder="Search symbols" value={search} onChange={e=>setSearch(e.target.value)}/>
        <WatchHead><span>Symbol</span><span>Last</span><span>1D</span></WatchHead>
        <InstrumentList aria-label="Saved instruments">
          {displayedWatchlist.length===0 && <Small>No matching saved instruments.</Small>}
          {displayedWatchlist.map(item => {
            const supported = stocks.find(s => s.split(':')[1] === item.symbol);
            const quote = sampleSeries.find(s=>s.asset.symbol===item.symbol);
            return <li key={item.symbol}><InstrumentButton type="button" disabled={!supported} aria-pressed={symbol===supported} onClick={()=>{if(supported)setSymbol(supported);}}>
              <div><strong>{item.symbol}</strong><Small>{item.name}</Small></div><span>{quote?money(quote.last):'—'}</span><Change $positive={!!quote && quote.change>=0}>{quote?formatPercent(quote.change):'—'}</Change>
            </InstrumentButton></li>;
          })}
        </InstrumentList>
        <SourceNote>DATA SOURCE<br/>Simulated closing prices only. Dashes mean unavailable.</SourceNote>
      </ResearchCard>
      <ResearchCard aria-label="Price research">
        <CompactHeader><div><h2>Stock and ETF explorer</h2><Small>{ticker} · {sample?.asset.name ?? 'External chart supported'}</Small></div><label htmlFor="stock-explorer-symbol"><Small>Symbol</Small><select id="stock-explorer-symbol" aria-label="Symbol" value={symbol} onChange={e=>{const value=e.target.value;if(isStockSymbol(value))setSymbol(value);}}>{stocks.map(s=><option key={s} value={s}>{s.split(':')[1]}</option>)}</select></label></CompactHeader>
        <Quote><div><Small>{ticker} · Price analysis</Small><strong>{sample?money(sample.last):'Unavailable'}</strong></div>{sample&&<Change $positive={sample.change>=0}>{money(sample.last-sample.prior)} ({formatPercent(sample.change)}) · 1D</Change>}</Quote>
        <ChartToolbar><Small>Price · {comparison?'Indexed to 100':'USD'}</Small><RangeGroup aria-label="Price chart timeframe">{ranges.map(r=><button key={r.days} type="button" aria-pressed={range===r.days} onClick={()=>setRange(r.days)}>{r.label}</button>)}</RangeGroup><label><Small>Compare</Small><select aria-label="Compare instrument" value={comparison?compare:''} onChange={e=>setCompare(e.target.value)}><option value="">None</option>{sampleSeries.filter(s=>s.asset.symbol!==ticker).map(s=><option key={s.asset.symbol} value={s.asset.symbol}>{s.asset.symbol}</option>)}</select></label></ChartToolbar>
        {sample ? <ChartFrame aria-label="Simulated closing price chart"><ResponsiveContainer width="100%" height={270}><LineChart data={displayed} margin={{top:12,right:12,left:0,bottom:4}}><CartesianGrid stroke={theme.color.border} strokeDasharray="3 4"/><XAxis dataKey="date" tick={{fontSize:10,fill:theme.color.textMuted}} tickFormatter={v=>String(v).slice(5)} minTickGap={28} axisLine={false} tickLine={false}/><YAxis domain={['auto','auto']} width={50} tick={{fontSize:10,fill:theme.color.textMuted}} tickFormatter={v=>Number(v).toFixed(0)} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:theme.color.surfaceSolid,border:'1px solid '+theme.color.border,color:theme.color.text}} formatter={(v:number)=>v.toFixed(2)}/><Line dataKey={comparison?'primary':'value'} name={ticker} stroke={theme.color.primary} strokeWidth={1.6} dot={false} isAnimationActive={false}/>{comparison&&<Line dataKey="comparison" name={comparison.asset.symbol} stroke={theme.color.success} strokeWidth={1.5} dot={false} isAnimationActive={false}/>}</LineChart></ResponsiveContainer></ChartFrame> : <SourceNote>Native closing-price history is unavailable for {ticker}. Use the optional provider chart below.</SourceNote>}
        <Stats><div><Small>Prior close</Small><strong>{sample?money(sample.prior):'—'}</strong></div><div><Small>1Y close low</Small><strong>{sample?money(sample.low):'—'}</strong></div><div><Small>1Y close high</Small><strong>{sample?money(sample.high):'—'}</strong></div><div><Small>Volume</Small><strong>Unavailable</strong></div><div><Small>Market cap</Small><strong>Unavailable</strong></div></Stats>
      </ResearchCard>
    </ExplorerGrid>
    <ResearchCard aria-label="Market snapshot"><CompactHeader><h2>Market snapshot</h2><Small>Simulated · USD</Small></CompactHeader><SnapshotScroll><table><thead><tr><th>Instrument</th><th>Last close</th><th>1D change</th><th>1Y closing range</th><th>P/E</th><th>Volume</th></tr></thead><tbody>{sampleSeries.map(s=><tr key={s.asset.symbol}><td><button type="button" onClick={()=>{const found=stocks.find(x=>x.split(':')[1]===s.asset.symbol);if(found)setSymbol(found);}}><strong>{s.asset.symbol}</strong> <Small>{s.asset.name}</Small></button></td><td>{money(s.last)}</td><td><Change $positive={s.change>=0}>{formatPercent(s.change)}</Change></td><td>{money(s.low)} – {money(s.high)}</td><td>—</td><td>—</td></tr>)}</tbody></table></SnapshotScroll></ResearchCard>
    <Card title="External chart and local price files" description="Separate sources; never mixed with simulated prices."><Panel>
      <p>Provider data is separate from the illustrative research above. Loading shares your connection with TradingView. Data may be delayed; FinVision does not extract prices.</p>
      <p><a href={chartLinks[symbol]} target="_blank" rel="noreferrer">Open chart on TradingView</a></p>
      <button type="button" onClick={()=>setEnabled(v=>!v)}>{enabled?'Unload external chart':'Load external chart'}</button>
      {enabled&&<>
        <iframe title="TradingView selected instrument quote and summary" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={detailDocuments[symbol][colorTheme].info} style={{width:'100%',height:230,border:0}}/>
        <iframe title="TradingView stock chart" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={chartDocuments[symbol][colorTheme]} style={{width:'100%',height:510,border:0}}/>
        <h3>Provider market snapshot</h3>
        <iframe title="TradingView market snapshot" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={snapshotDocuments[colorTheme]} style={{width:'100%',height:440,border:0}}/>
        <h3>Provider company fundamentals</h3>
        <iframe title="TradingView company fundamentals" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={detailDocuments[symbol][colorTheme].financials} style={{width:'100%',height:540,border:0}}/>
      </>}
      <details><summary>Historical closing prices (local CSV)</summary><p>Use licensed data. Header: date,close; ISO dates, positive prices, max 5,000 unique rows and 512 KiB. No server upload.</p><label>Choose price CSV<input type="file" accept=".csv,text/csv" onChange={e=>{void load(e.target.files?.[0]);}}/></label>{error&&<p role="alert">{error}</p>}{rows.length>0&&<><p>{fileName} · {rows.length} observations · User-supplied, currency unspecified, not independently verified.</p><HistoryChart rows={rows} unit="Close (user supplied)"/></>}</details>
    </Panel></Card>
  </ResearchStack>;
}

const Panel = styled.div`
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; max-width: 100%;
  > * { min-width: 0; max-width: 100%; }
  p, label { font-size: 14px; overflow-wrap: anywhere; color: ${({ theme }) => theme.color.textMuted}; }
  label { display: grid; gap: 4px; min-width: 0; }
  select, button, input { min-width: 0; max-width: 100%; box-sizing: border-box; }
  input[type='file'] { width: 100%; }
  select { width: 100%; text-overflow: ellipsis; }
  select, button { padding: 8px; border: 1px solid ${({ theme }) => theme.color.border}; border-radius: 6px; color: ${({ theme }) => theme.color.text}; background: ${({ theme }) => theme.color.surface}; }
  details { overflow-x: auto; min-width: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { padding: 6px; text-align: left; overflow-wrap: anywhere; border-bottom: 1px solid ${({ theme }) => theme.color.border}; }
  a { text-decoration: underline; }
`;
const Controls = styled.div`display: flex; flex-wrap: wrap; gap: 12px; align-items: end; min-width: 0;
  > label { flex: 1 1 140px; min-width: 0; max-width: 100%; }
  > button { flex: 0 1 auto; max-width: 100%; white-space: normal; }
`;


const ResearchStack=styled.div`display:grid;gap:14px;min-width:0;`;
const Small=styled.span`font-size:11px;color:${({theme})=>theme.color.textMuted};overflow-wrap:anywhere;`;
const ResearchHeader=styled.div`
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;
  h2{font-size:20px;margin:4px 0;} button{min-height:40px;padding:6px 12px;background:${({theme})=>theme.color.surface};color:${({theme})=>theme.color.text};border:1px solid ${({theme})=>theme.color.border};border-radius:4px;}button:disabled{opacity:.6;}
`;
const ResearchCard=styled.section`
  min-width:0;display:flex;flex-direction:column;background:${({theme})=>theme.color.surface};border:1px solid ${({theme})=>theme.color.border};border-radius:5px;overflow:hidden;
  h2{font-size:14px;} select,input{font:inherit;font-size:12px;min-width:0;max-width:100%;color:${({theme})=>theme.color.text};background:${({theme})=>theme.color.bg};border:1px solid ${({theme})=>theme.color.border};border-radius:4px;padding:7px;min-height:36px;}
`;
const CompactHeader=styled.div`
 display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:12px 14px;border-bottom:1px solid ${({theme})=>theme.color.border};
 label{display:flex;align-items:center;gap:6px;} a{font-size:12px;min-height:40px;display:flex;align-items:center;}
`;
const ExplorerGrid=styled.div`
 display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:stretch;
 @media(min-width:1100px){grid-template-columns:minmax(205px,1fr) minmax(0,3.3fr);}
 @media(max-width:1099px){>section:first-child{order:2;}}
`;
const SearchBox=styled.input`margin:10px 12px;`;
const WatchHead=styled.div`
 display:grid;grid-template-columns:minmax(0,1fr) 64px 54px;gap:4px;padding:6px 10px;border-block:1px solid ${({theme})=>theme.color.border};font-size:10px;text-transform:uppercase;color:${({theme})=>theme.color.textMuted};span:not(:first-child){text-align:right;}
`;
const InstrumentList=styled.ul`list-style:none;margin:0;padding:0;flex:1;li{border-bottom:1px solid ${({theme})=>theme.color.border};}`;
const InstrumentButton=styled.button`
 display:grid;grid-template-columns:minmax(0,1fr) 64px 54px;gap:4px;align-items:center;text-align:left;width:100%;min-height:54px;padding:8px 10px;border:0;background:transparent;color:${({theme})=>theme.color.text};font-size:12px;font-variant-numeric:tabular-nums;div{min-width:0;}div span{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;} >span{text-align:right;} &[aria-pressed="true"]{background:${({theme})=>theme.color.surfaceAlt};box-shadow:inset 3px 0 ${({theme})=>theme.color.primary};} &:disabled{cursor:default;opacity:.7;}
`;
const Change=styled.span<{$positive:boolean}>`color:${({theme,$positive})=>$positive?theme.color.success:theme.color.danger};font-size:12px;font-variant-numeric:tabular-nums;`;
const SourceNote=styled.p`padding:12px;font-size:11px;line-height:1.6;color:${({theme})=>theme.color.textMuted};`;
const Quote=styled.div`display:flex;align-items:baseline;flex-wrap:wrap;gap:12px;padding:14px;strong{display:block;font-size:26px;letter-spacing:-.035em;font-variant-numeric:tabular-nums;}`;
const ChartToolbar=styled.div`display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 12px;border-block:1px solid ${({theme})=>theme.color.border};label{display:flex;align-items:center;gap:6px;}`;
const RangeGroup=styled.div`display:flex;gap:2px;button{border:0;background:transparent;color:${({theme})=>theme.color.textMuted};font-size:11px;min-height:40px;padding:4px 8px;border-bottom:2px solid transparent;}button[aria-pressed="true"]{color:${({theme})=>theme.color.text};border-bottom-color:${({theme})=>theme.color.primary};}`;
const ChartFrame=styled.div`min-width:0;width:100%;padding:6px 8px 0;`;
const Stats=styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(98px,1fr));gap:10px;padding:12px 14px;border-top:1px solid ${({theme})=>theme.color.border};strong{display:block;font-size:12px;font-variant-numeric:tabular-nums;}`;
const SnapshotScroll=styled.div`overflow:auto;max-width:100%;table{width:100%;min-width:640px;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid ${({theme})=>theme.color.border};}th{font-size:10px;color:${({theme})=>theme.color.textMuted};}button{border:0;padding:4px 0;color:${({theme})=>theme.color.text};background:transparent;text-align:left;}tr:last-child td{border-bottom:0;}`;
