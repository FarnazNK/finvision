import { useEffect, useRef, useState } from 'react';
import styled, { useTheme } from 'styled-components';
import { Link } from 'react-router-dom';
import { useAppStore } from '@/app/hooks';
import { selectWatchlist } from '@/features/watchlist/watchlistSlice';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/primitives';
import { fetchDataset, fetchDataHealth, parseClosingPrices, type Dataset, type DataHealth } from '@/services/marketDatasets';

const options = [
  ['FXUSDCAD', 'USD/CAD'], ['FXEURCAD', 'EUR/CAD'], ['FXGBPCAD', 'GBP/CAD'],
  ['V39051', 'Canada 2-year bond yield'], ['V39053', 'Canada 5-year bond yield'],
  ['V39055', 'Canada 10-year bond yield'], ['SEC_AAPL', 'AAPL annual total assets'],
  ['SEC_MSFT', 'MSFT annual total assets'], ['SEC_NVDA', 'NVDA annual total assets'],
];
const stocks = ['NASDAQ:AAPL', 'NASDAQ:MSFT', 'NASDAQ:NVDA', 'AMEX:SPY', 'AMEX:VTI', 'NASDAQ:BND', 'NASDAQ:TSLA', 'NASDAQ:GOOGL', 'NYSE:BRK.B'] as const;
type StockSymbol = typeof stocks[number];
function isStockSymbol(value: string): value is StockSymbol {
  return stocks.some(stock => stock === value);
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
      {failed && <div role="alert"><p>Published dataset unavailable. No simulated observations substituted.</p><p><a href={series.startsWith("SEC_") ? "https://www.sec.gov/search-filings" : "https://www.bankofcanada.ca/valet/docs"} target="_blank" rel="noreferrer">Open official data source</a></p></div>}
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
  'NASDAQ:TSLA': {light:widgetDocument('NASDAQ:TSLA','light'),dark:widgetDocument('NASDAQ:TSLA','dark')},
  'NASDAQ:GOOGL': {light:widgetDocument('NASDAQ:GOOGL','light'),dark:widgetDocument('NASDAQ:GOOGL','dark')},
  'NYSE:BRK.B': {light:widgetDocument('NYSE:BRK.B','light'),dark:widgetDocument('NYSE:BRK.B','dark')},
} as const;
// A fixed, provider-hosted quote tape; no user or portfolio inputs enter its HTML.
const tickerTape = {
  light: '<!doctype html><html><body style="margin:0"><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div><div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/markets/" target="_blank" rel="noopener noreferrer">Market quotes by TradingView</a></div><script src="https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js" async>{"symbols":[{"proName":"NASDAQ:AAPL"},{"proName":"NASDAQ:MSFT"},{"proName":"NASDAQ:NVDA"},{"proName":"AMEX:SPY"},{"proName":"BITSTAMP:BTCUSD"}],"colorTheme":"light","locale":"en","showSymbolLogo":true,"displayMode":"adaptive"}</script></div></body></html>',
  dark: '<!doctype html><html><body style="margin:0"><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div><div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/markets/" target="_blank" rel="noopener noreferrer">Market quotes by TradingView</a></div><script src="https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js" async>{"symbols":[{"proName":"NASDAQ:AAPL"},{"proName":"NASDAQ:MSFT"},{"proName":"NASDAQ:NVDA"},{"proName":"AMEX:SPY"},{"proName":"BITSTAMP:BTCUSD"}],"colorTheme":"dark","locale":"en","showSymbolLogo":true,"displayMode":"adaptive"}</script></div></body></html>',
} as const;
const chartLinks: Record<StockSymbol, string> = {
  'NASDAQ:AAPL':'https://www.tradingview.com/symbols/NASDAQ-AAPL/',
  'NASDAQ:MSFT':'https://www.tradingview.com/symbols/NASDAQ-MSFT/',
  'NASDAQ:NVDA':'https://www.tradingview.com/symbols/NASDAQ-NVDA/',
  'AMEX:SPY':'https://www.tradingview.com/symbols/AMEX-SPY/',
  'AMEX:VTI':'https://www.tradingview.com/symbols/AMEX-VTI/',
  'NASDAQ:BND':'https://www.tradingview.com/symbols/NASDAQ-BND/',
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

export function StockExplorer() {
  const [symbol, setSymbol] = useState<StockSymbol>(stocks[0]);
  const theme = useTheme();
  const watchlist = useAppStore(selectWatchlist);
  const add = useAppStore(s => s.watchlistItemAdded);
  const ticker = symbol.split(':')[1];
  const alreadySaved = watchlist.some(item => item.symbol === ticker);
  const [enabled, setEnabled] = useState(false);
  const colorTheme = theme.name === 'dark' ? 'dark' : 'light';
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
  return <ExplorerGrid>
    <Card title="Watchlist" description="Saved in this browser; not live quotes" actions={<Link to="/watchlist">Edit</Link>}>
      <Panel>
        <InstrumentList aria-label="Saved instruments">
          {watchlist.length === 0 && <li>No saved instruments.</li>}
          {watchlist.map(item => {
            const supported = stocks.find(s => s.split(':')[1] === item.symbol);
            return <li key={item.symbol}>
              {supported ? <InstrumentButton type="button" aria-pressed={symbol === supported} onClick={()=>setSymbol(supported)}><strong>{item.symbol}</strong><span>{item.name}</span></InstrumentButton> : <><strong>{item.symbol}</strong><p>{item.name} · Chart selection unavailable</p></>}
            </li>;
          })}
        </InstrumentList>
        <p>Chart selection is limited to the supported symbols in the explorer. No prices are inferred from the watchlist.</p>
      </Panel>
    </Card>
    <Card title="Stock and ETF explorer" description="Provider-hosted charts and your own licensed historical prices.">
    <Panel>
      <p>TradingView data may be delayed. Loading the external chart shares your connection with TradingView; FinVision does not extract its prices.</p>
      <Controls>
        <label htmlFor="stock-explorer-symbol">Symbol<select id="stock-explorer-symbol" aria-label="Symbol" value={symbol} onChange={e => { const value = e.target.value; if (isStockSymbol(value)) setSymbol(value); }}>
          {stocks.map(s => <option key={s}>{s}</option>)}
        </select></label>
        <button type="button" onClick={() => setEnabled(v => !v)}>{enabled ? 'Unload external chart' : 'Load external chart'}</button>
        <button type="button" disabled={alreadySaved} onClick={()=>add({symbol:ticker,name:ticker})}>{alreadySaved?'Saved to watchlist':'Add to watchlist'}</button>
      </Controls>
      {enabled && <iframe title="TradingView market quote ticker" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={tickerTape[theme.name === 'dark' ? 'dark' : 'light']} style={{ width: '100%', height: 110, border: 0 }} />}
      {enabled && <iframe title="TradingView selected instrument quote and summary" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={detailDocuments[symbol][colorTheme].info} style={{width:'100%',height:230,border:0}} />}
      {enabled && <iframe title="TradingView stock chart" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={chartDocuments[symbol][theme.name === 'dark' ? 'dark' : 'light']} style={{ width: '100%', height: 510, border: 0 }} />}
      {!enabled && <ChartEmpty><strong>{ticker} · Price analysis</strong><p>Select Load external chart to view real provider quotes and charts. US equity quotes may be delayed; no fabricated prices appear here.</p></ChartEmpty>}
      <p><a href={chartLinks[symbol]} target="_blank" rel="noreferrer">Open chart on TradingView</a> if the embed is blocked.</p>
      {enabled && <>
        <h3>Market snapshot</h3>
        <iframe title="TradingView market snapshot" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={snapshotDocuments[colorTheme]} style={{width:'100%',height:440,border:0}} />
        <h3>Company fundamentals</h3>
        <p>Financial metrics are provider-reported and may not apply to ETFs. Missing values are not estimated.</p>
        <iframe title="TradingView company fundamentals" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={detailDocuments[symbol][colorTheme].financials} style={{width:'100%',height:540,border:0}} />
      </>}
      <h3>Historical closing prices (local CSV)</h3>
      <p>Use a dataset you are authorized to use. Header: date,close. ISO dates, positive prices, max 5,000 unique rows and 512 KiB. No server upload.</p>
      <label>Choose price CSV<input type="file" accept=".csv,text/csv" onChange={e => { void load(e.target.files?.[0]); }} /></label>
      {error && <p role="alert">{error}</p>}
      {rows.length > 0 && <>
        <p>{fileName} · {rows.length} observations · User-supplied, currency unspecified, not independently verified.</p>
        <HistoryChart rows={rows} unit="Close (user supplied)" />
      </>}
    </Panel>
  </Card></ExplorerGrid>;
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

const ExplorerGrid = styled.div`
  display:grid; grid-template-columns:minmax(0,1fr); gap:16px; align-items:start;
  @media(min-width:1100px){grid-template-columns:minmax(200px,1fr) minmax(0,3.3fr);}
`;
const InstrumentList = styled.ul`
  list-style:none; padding:0; margin:0;
  li {border-bottom:1px solid ${({theme})=>theme.color.border}; padding:8px 0; overflow-wrap:anywhere;}
`;
const InstrumentButton = styled.button`
  display:grid; width:100%; text-align:left; gap:4px; min-height:44px;
  span {font-size:12px; color:${({theme})=>theme.color.textMuted};}
  &[aria-pressed='true'] {border-color:${({theme})=>theme.color.primary}; background:${({theme})=>theme.color.surfaceAlt};}
`;
const ChartEmpty = styled.div`
  min-height:180px; display:grid; align-content:center; gap:10px; text-align:center; padding:18px;
  border:1px solid ${({theme})=>theme.color.border}; border-radius:4px; background:${({theme})=>theme.color.bg};
`;
