export function quoteLink(symbol: string): string {
  const fixed: Record<string,string> = {
    NVDA:'NASDAQ-NVDA', TSLA:'NASDAQ-TSLA', GOOGL:'NASDAQ-GOOGL', 'BRK.B':'NYSE-BRK.B',
    AAPL:'NASDAQ-AAPL', MSFT:'NASDAQ-MSFT', AMZN:'NASDAQ-AMZN', SPY:'AMEX-SPY', VTI:'AMEX-VTI',
  };
  return Object.prototype.hasOwnProperty.call(fixed,symbol)
    ? 'https://www.tradingview.com/symbols/'+fixed[symbol]+'/'
    : 'https://www.tradingview.com/search/?query='+encodeURIComponent(symbol);
}

// Build HTML from fixed exchange-qualified symbols, never user-controlled HTML.
type QuoteTheme = 'light' | 'dark';
function documentFor(symbol: string, theme: QuoteTheme): string {
  const config = JSON.stringify({symbols:[{proName:symbol}],colorTheme:theme,
    locale:'en',showSymbolLogo:true,displayMode:'adaptive'});
  return '<!doctype html><html><body style="margin:0"><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div><div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">Quotes by TradingView</a></div><script src="https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js" async>'+config+'</script></div></body></html>';
}
function themes(symbol: string) {
  return {light:documentFor(symbol,'light'), dark:documentFor(symbol,'dark')};
}
const docs = {
  NVDA:themes('NASDAQ:NVDA'), TSLA:themes('NASDAQ:TSLA'), GOOGL:themes('NASDAQ:GOOGL'),
  'BRK.B':themes('NYSE:BRK.B'), AAPL:themes('NASDAQ:AAPL'), MSFT:themes('NASDAQ:MSFT'),
  AMZN:themes('NASDAQ:AMZN'), SPY:themes('AMEX:SPY'), VTI:themes('AMEX:VTI'),
  BND:themes('NASDAQ:BND'),
} as const;
export function quoteDocument(symbol: string, theme: QuoteTheme): string | undefined {
  return Object.prototype.hasOwnProperty.call(docs,symbol) ? docs[symbol as keyof typeof docs][theme] : undefined;
}
